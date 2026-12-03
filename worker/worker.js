// Caching proxy for the status page's GitHub API reads, so visitors on one network (Purdue) don't share GitHub's
// 60-requests-an-hour anonymous limit. Only reads for this repo are forwarded
const ALLOWED_PREFIX = "/repos/boilerexams-revamp/boilerexams-status/";
const CACHE_SECONDS = 60;

const cors = (request) => ({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") || "*",
  "Access-Control-Max-Age": "86400",
});

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(request) });
    }
    const url = new URL(request.url);
    if ((request.method !== "GET" && request.method !== "HEAD") || !url.pathname.startsWith(ALLOWED_PREFIX)) {
      return new Response("Not found", { status: 404, headers: cors(request) });
    }

    const cacheKey = new Request(url.toString(), { method: "GET" });
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) {
      return cached;
    }

    const headers = {
      Accept: request.headers.get("Accept") || "application/vnd.github+json",
      "User-Agent": "boilerexams-status-proxy",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    }
    const upstream = await fetch("https://api.github.com" + url.pathname + url.search, { headers });

    const response = new Response(upstream.body, upstream);
    for (const [k, v] of Object.entries(cors(request))) {
      response.headers.set(k, v);
    }
    // GitHub's own caching headers would keep it private to one browser
    response.headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}`);
    response.headers.delete("Set-Cookie");
    if (upstream.ok) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }
    return response;
  },
};
