(() => {
  // ---------- Sample content (swap for a real news source later) ----------
  // Sample stories, used only if the live feed is unavailable (e.g. opened without server.js).
  let ARTICLES = [
    { id: "a1", topic: "Tech", source: "The Wire", minutes: 4, title: "Chipmakers race to ship smaller, cooler processors",
      body: "Several chip companies announced plans to move to tighter manufacturing nodes next year, promising better battery life and less heat in laptops and phones. Analysts say the real test will be yield: how many working chips come off the line." },
    { id: "a2", topic: "Science", source: "Field Notes", minutes: 6, title: "A new battery chemistry avoids lithium entirely",
      body: "Researchers report a prototype that stores energy in abundant materials and retains most of its capacity after thousands of cycles. It is still far from the market, but the team is working with a manufacturer on scale-up." },
    { id: "a3", topic: "Business", source: "Daily Ledger", minutes: 3, title: "Remote work settles into a hybrid pattern",
      body: "Surveys across large employers show most staff now split their week between office and home. Managers say the biggest shift is in how meetings are planned, with more written updates replacing status calls." },
    { id: "a4", topic: "Health", source: "Clinic Weekly", minutes: 5, title: "Walking after meals linked to steadier blood sugar",
      body: "A small trial found that a ten-minute walk after eating lowered post-meal glucose spikes more than sitting. Researchers caution that larger studies are needed before turning this into formal guidance." },
    { id: "a5", topic: "World", source: "Global Desk", minutes: 7, title: "Shipping lanes adapt to new port capacity",
      body: "Carriers are rerouting some container traffic as several major ports expand their berths. The shift could shorten delivery times for certain regions while pressuring smaller harbors." },
    { id: "a6", topic: "Culture", source: "Frame Rate", minutes: 3, title: "Independent cinemas find a second life with late shows",
      body: "Local theaters are programming midnight screenings and retrospective series to draw audiences back. Operators say the format suits small crowds who want a shared experience." },
    { id: "a7", topic: "Tech", source: "Byte Size", minutes: 5, title: "Open-source tools quietly power most new apps",
      body: "A survey of developers suggests the majority of new projects depend on open-source libraries for core functions. Maintainers say funding has not kept pace with the load." },
    { id: "a8", topic: "Science", source: "Orbit", minutes: 4, title: "Telescope spots a faint ring around a distant dwarf planet",
      body: "Astronomers used occultation data to detect a thin ring system, a surprise for a body of its size. Follow-up observations are planned for next season." }
  ];
  const TOPICS = ["Tech", "Science", "Business", "Health", "World", "Culture"];

  // ---------- Persistent state ----------
  const KEY = "digest.v1";
  const state = Object.assign(
    { topics: ["Tech", "Science"], saved: [], read: [], weights: {}, sourceWeights: {} },
    JSON.parse(localStorage.getItem(KEY) || "{}")
  );
  const persist = () => localStorage.setItem(KEY, JSON.stringify(state));

  // ---------- Helpers ----------
  const $ = (s) => document.querySelector(s);
  const screen = $("#screen");
  const title = $("#screen-title");
  const sheet = $("#sheet");
  const sheetBody = $("#sheet-body");
  const toastEl = $("#toast");
  let currentTab = "feed";
  let toastTimer;

  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-visible"), 1600);
  }

  function haptic() { if (navigator.vibrate) navigator.vibrate(8); }

  // Smooth swap: uses View Transitions when available, otherwise a simple fade.
  function swapScreen(html) {
    const apply = () => { screen.innerHTML = html; screen.scrollTop = 0; };
    if (document.startViewTransition) document.startViewTransition(apply);
    else { screen.style.opacity = 0; setTimeout(() => { apply(); screen.style.opacity = 1; }, 120); }
  }

  // ---------- Ranking: topics you chose, boosted by what you read/save ----------
  function score(a) {
    const topicBoost = state.topics.includes(a.topic) ? 10 : -100;
    const affinity = (state.weights[a.topic] || 0) * 2;
    const sourceAffinity = (state.sourceWeights[a.source] || 0) * 3;
    const seen = state.read.includes(a.id) ? -15 : 0;
    return topicBoost + affinity + sourceAffinity + seen;
  }
  function rankedFeed() {
    return ARTICLES.filter((a) => state.topics.includes(a.topic))
      .sort((a, b) => score(b) - score(a));
  }

  // Learn from behavior: reading/saving raises both the topic and the specific source.
  function bump(a, amount) {
    state.weights[a.topic] = (state.weights[a.topic] || 0) + amount;
    state.sourceWeights[a.source] = (state.sourceWeights[a.source] || 0) + amount;
    persist();
  }

  // ---------- Views ----------
  function card(a, i) {
    const saved = state.saved.includes(a.id);
    return `
      <button class="card" data-open="${a.id}" style="--delay:${Math.min(i * 40, 300)}ms">
        <div class="meta"><span class="pill">${esc(a.topic)}</span><span>${esc(a.source)}</span><span>· ${a.minutes} min</span>${saved ? "<span>· ★</span>" : ""}</div>
        <h2>${esc(a.title)}</h2>
        <p>${esc(a.body.slice(0, 110))}…</p>
      </button>`;
  }

  function renderFeed() {
    title.textContent = "For You";
    const items = rankedFeed();
    if (!items.length) {
      return `<div class="empty"><b>No topics picked</b>Choose a few in Topics to fill your feed.</div>`;
    }
    return items.map(card).join("");
  }

  function renderTopics() {
    title.textContent = "Topics";
    return `
      <p class="section-label">Follow</p>
      <div class="chips">${TOPICS.map((t) =>
        `<button class="chip ${state.topics.includes(t) ? "is-on" : ""}" data-topic="${t}">${t}</button>`).join("")}
      </div>
      <p class="section-label">Tip</p>
      <div class="card"><p>Reading and saving articles teaches Digest what you like. Topics you follow rise to the top.</p></div>`;
  }

  function renderSaved() {
    title.textContent = "Saved";
    const items = ARTICLES.filter((a) => state.saved.includes(a.id));
    if (!items.length) return `<div class="empty"><b>Nothing saved yet</b>Tap ★ on any story to keep it here.</div>`;
    return items.map(card).join("");
  }

  function renderTab(tab, animate = true) {
    currentTab = tab;
    document.querySelectorAll(".tab").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.tab === tab);
      b.setAttribute("aria-selected", b.dataset.tab === tab);
    });
    const html = tab === "feed" ? renderFeed() : tab === "topics" ? renderTopics() : renderSaved();
    if (animate) swapScreen(html); else { screen.innerHTML = html; }
  }

  // ---------- Article sheet ----------
  function openArticle(id) {
    const a = ARTICLES.find((x) => x.id === id);
    if (!a) return;
    if (!state.read.includes(a.id)) { state.read.push(a.id); bump(a, 1); }
    const saved = state.saved.includes(a.id);
    sheetBody.innerHTML = `
      <div class="meta"><span class="pill">${esc(a.topic)}</span><span>${esc(a.source)}</span><span>· ${a.minutes} min read</span></div>
      <h2>${esc(a.title)}</h2>
      <p>${esc(a.body)}</p>
      <div class="action-row">
        <button class="btn ${saved ? "is-on" : ""}" data-save="${a.id}">${saved ? "★ Saved" : "☆ Save"}</button>
        <button class="btn primary" data-close>Done</button>
      </div>`;
    sheet.classList.add("is-open");
    sheet.setAttribute("aria-hidden", "false");
    sheetBody.scrollTop = 0;
    haptic();
  }

  function closeSheet() {
    sheet.classList.remove("is-open");
    sheet.setAttribute("aria-hidden", "true");
    renderTab(currentTab, false);
  }

  // Drag the grab handle down to dismiss (native-sheet feel).
  (function enableSheetDrag() {
    const panel = sheet.querySelector(".sheet-panel");
    let startY = null, dy = 0;
    panel.addEventListener("touchstart", (e) => {
      if (sheetBody.scrollTop > 0 && !e.target.classList.contains("sheet-grab")) return;
      startY = e.touches[0].clientY; dy = 0;
    }, { passive: true });
    panel.addEventListener("touchmove", (e) => {
      if (startY === null) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      sheet.classList.add("is-dragging");
      panel.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    panel.addEventListener("touchend", () => {
      if (startY === null) return;
      sheet.classList.remove("is-dragging");
      panel.style.transform = "";
      if (dy > 120) closeSheet();
      startY = null;
    });
  })();

  // ---------- Events ----------
  document.addEventListener("click", (e) => {
    const openBtn = e.target.closest("[data-open]");
    if (openBtn) return openArticle(openBtn.dataset.open);

    const saveBtn = e.target.closest("[data-save]");
    if (saveBtn) {
      const id = saveBtn.dataset.save;
      const a = ARTICLES.find((x) => x.id === id);
      if (state.saved.includes(id)) {
        state.saved = state.saved.filter((x) => x !== id);
        toast("Removed from Saved");
      } else {
        state.saved.push(id);
        bump(a, 2);
        toast("Saved");
      }
      persist(); haptic();
      return openArticle(id); // re-render sheet with new state
    }

    if (e.target.closest("[data-close]")) return closeSheet();

    const topicBtn = e.target.closest("[data-topic]");
    if (topicBtn) {
      const t = topicBtn.dataset.topic;
      state.topics = state.topics.includes(t)
        ? state.topics.filter((x) => x !== t)
        : [...state.topics, t];
      persist(); haptic();
      topicBtn.classList.toggle("is-on");
      return;
    }

    const tab = e.target.closest(".tab");
    if (tab && tab.dataset.tab !== currentTab) renderTab(tab.dataset.tab);
  });

  $("#refresh-btn").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    btn.classList.add("spinning");
    loadLive().finally(() => {
      btn.classList.remove("spinning");
      renderTab(currentTab, false);
    });
  });

  // Keep the screen fresh if topics change in another tab.
  window.addEventListener("storage", (e) => { if (e.key === KEY) location.reload(); });

  // Service worker: caches the app shell so it opens instantly and works offline.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Load live headlines from server.js; keep the samples if that fails.
  async function loadLive() {
    try {
      const res = await fetch("/api/news", { cache: "no-store" });
      const data = await res.json();
      if (data.items && data.items.length) {
        ARTICLES = data.items;
        if (currentTab === "feed") renderTab("feed", true);
        toast(`${ARTICLES.length} live stories`);
      }
    } catch (_) { /* offline or no server: samples stay */ }
  }

  renderTab("feed", false);
  loadLive();
})();
