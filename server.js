// Zero-dependency server: serves the app and a /api/news endpoint built from public RSS feeds.
// Run: node server.js   then open http://<this-machine-ip>:8080 on the phone (same Wi-Fi).
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 8080;
const ROOT = __dirname;
const CACHE_MS = 10 * 60 * 1000;

const FEEDS = [
  { topic: "World", source: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { topic: "Tech", source: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  { topic: "Science", source: "NPR Science", url: "https://feeds.npr.org/1007/rss.xml" },
  { topic: "Health", source: "NPR Health", url: "https://feeds.npr.org/1128/rss.xml" },
  { topic: "Business", source: "NPR Business", url: "https://feeds.npr.org/1006/rss.xml" },
  { topic: "Culture", source: "NPR Arts", url: "https://feeds.npr.org/1008/rss.xml" }
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

const decode = (s) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
   .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
   .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
   .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : "";
};

function parseRss(xml, feed) {
  const items = [];
  const re = /<item[\s>][\s\S]*?<\/item>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[0];
    const title = tag(b, "title");
    const link = tag(b, "link");
    if (!title || !link) continue;
    const summary = tag(b, "description");
    const published = Date.parse(tag(b, "pubDate")) || 0;
    items.push({
      id: Buffer.from(link).toString("base64url").slice(0, 24),
      topic: feed.topic,
      source: feed.source,
      title,
      link,
      body: summary || title,
      minutes: Math.max(2, Math.min(9, Math.round(summary.length / 180) + 2)),
      published
    });
  }
  return items.slice(0, 12);
}

let cache = { at: 0, items: [] };

async function loadNews() {
  if (Date.now() - cache.at < CACHE_MS && cache.items.length) return cache.items;
  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const res = await fetch(feed.url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`${feed.source}: HTTP ${res.status}`);
      return parseRss(await res.text(), feed);
    })
  );
  const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  results.forEach((r, i) => { if (r.status === "rejected") console.warn(FEEDS[i].source, r.reason.message); });
  items.sort((a, b) => b.published - a.published);
  if (items.length) cache = { at: Date.now(), items };
  return cache.items;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");

  if (url.pathname === "/api/news") {
    try {
      const items = await loadNews();
      res.writeHead(200, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
      return res.end(JSON.stringify({ items, updated: new Date(cache.at).toISOString() }));
    } catch (err) {
      res.writeHead(502, { "Content-Type": MIME[".json"] });
      return res.end(JSON.stringify({ items: [], error: err.message }));
    }
  }

  const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end("Not found");
  }
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
    "Cache-Control": "no-cache"
  });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Digest running: http://localhost:${PORT}  (phone: http://<your-mac-ip>:${PORT})`);
});
