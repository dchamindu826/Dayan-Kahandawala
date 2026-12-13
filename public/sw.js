/*
 * Service worker for the installable POS and Class apps.
 * - App pages: network first, fall back to the last copy saved on this device.
 * - Built assets (/_next/static, icons, logo): cache first.
 * Data (issues, returns, attendance, fees) is saved to IndexedDB by the app
 * and pushed to /api/sync when the connection is back (Phase 3/4).
 */
const VERSION = "v3";
const PAGES = `pages-${VERSION}`;
const ASSETS = `assets-${VERSION}`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(ASSETS).then((c) => c.addAll(["/logo.png", "/icon-192.png", "/offline.html"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.endsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// The app asks us to keep a copy of its screens (fetched with the user's cookie),
// plus every script and style those screens need, so they start with no internet.
const STATIC_RE = /\/_next\/static\/[^"'\\\s)]+/g;
async function precache(urls, assets) {
  const pages = await caches.open(PAGES);
  const stat = await caches.open(ASSETS);
  const files = new Set(assets || []);
  for (const u of urls) {
    try {
      const res = await fetch(u, { credentials: "same-origin" });
      if (!res.ok || res.redirected) continue;
      const html = await res.clone().text();
      (html.match(STATIC_RE) || []).forEach((f) => files.add(f));
      await pages.put(u, res);
    } catch {}
  }
  await Promise.all(
    [...files].map(async (f) => {
      if (await stat.match(f)) return;
      try {
        const r = await fetch(f);
        if (r.ok) await stat.put(f, r);
      } catch {}
    }),
  );
}
self.addEventListener("message", (e) => {
  if (e.data?.type === "precache" && Array.isArray(e.data.urls)) e.waitUntil(precache(e.data.urls, e.data.assets));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const photo = url.pathname.startsWith("/api/media/") && url.pathname !== "/api/media/upload";
  if (url.pathname.startsWith("/api/") && !photo) return;

  // Built files and photos never change at the same address: cache first
  if (photo || url.pathname.startsWith("/_next/static/") || /\.(png|svg|ico|woff2?)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Only full page loads are kept. In-app (RSC) requests are left alone: when they fail
  // offline, Next.js falls back to a full page load, which is answered from here.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Never keep the login page or redirects as the offline copy
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches
            .match(req, { ignoreVary: true })
            .then((hit) => hit || caches.match(url.pathname, { ignoreVary: true, ignoreSearch: true }))
            .then((hit) => hit || caches.match("/offline.html")),
        ),
    );
  }
});
