// Cloudflare Pages Function: GET /api/news
// Reads sources.json, fetches every enabled RSS feed in parallel, caches each feed at the edge,
// and returns one merged, newest-first list. Adding a source = adding a line to sources.json.

import sources from "../../sources.json";

const FEED_TTL = 300;      // seconds each feed is cached at the edge (5 min = near-live)
const MAX_ITEMS = 120;

const decode = (s) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
   .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
   .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
   .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : "";
};

async function hashId(text) {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 9).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function parseFeed(xml, feed) {
  const out = [];
  const re = /<item[\s>][\s\S]*?<\/item>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[0];
    const title = tag(b, "title");
    const link = tag(b, "link");
    if (!title || !link) continue;
    const summary = tag(b, "description");
    out.push({
      id: await hashId(link),
      topic: feed.topic,
      source: feed.source,
      sourceId: feed.id,
      title,
      link,
      body: summary || title,
      minutes: Math.max(2, Math.min(9, Math.round(summary.length / 180) + 2)),
      published: Date.parse(tag(b, "pubDate")) || 0
    });
  }
  return out.slice(0, 20);
}

// Fetch one feed, using the edge cache so many visitors don't re-fetch the same source.
async function getFeed(feed, cache) {
  const key = new Request(`https://feed-cache.local/${feed.id}`);
  const hit = await cache.match(key);
  if (hit) return hit.json();

  const res = await fetch(feed.url, { headers: { "User-Agent": "digest-reader/1.0" } });
  if (!res.ok) throw new Error(`${feed.source}: HTTP ${res.status}`);
  const items = await parseFeed(await res.text(), feed);
  await cache.put(key, new Response(JSON.stringify(items), {
    headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${FEED_TTL}` }
  }));
  return items;
}

export async function onRequestGet({ request }) {
  const cache = caches.default;
  const enabled = sources.sources.filter((s) => s.enabled);

  const results = await Promise.allSettled(enabled.map((f) => getFeed(f, cache)));
  const failed = results
    .map((r, i) => (r.status === "rejected" ? enabled[i].source : null))
    .filter(Boolean);

  const items = results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort((a, b) => b.published - a.published)
    .slice(0, MAX_ITEMS);

  return new Response(JSON.stringify({
    items,
    updated: new Date().toISOString(),
    failed
  }), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=60`,
      "Access-Control-Allow-Origin": new URL(request.url).origin
    }
  });
}
