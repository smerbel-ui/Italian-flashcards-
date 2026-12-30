// Keeps a full copy of the app on the phone so that it works offline.
// VERSION and FILES are filled in by tools/build.mjs. Don't edit them by hand.
const VERSION = "fffff9a304";
const FILES = [
  "./",
  "index.html",
  "app.js",
  "styles.css",
  "manifest.webmanifest",
  "fonts/literata-italic.woff2",
  "fonts/literata.woff2",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "episodes/index.json",
  "episodes/01.json",
  "episodes/02.json",
  "episodes/03.json",
  "episodes/04.json",
  "episodes/05.json",
  "episodes/06.json",
  "episodes/07.json",
  "episodes/08.json",
  "episodes/09.json",
  "episodes/10.json",
  "episodes/11.json",
  "episodes/12.json",
  "episodes/13.json",
  "episodes/14.json",
  "episodes/15.json",
  "episodes/16.json",
  "episodes/17.json",
  "episodes/18.json",
  "episodes/19.json",
  "episodes/20.json",
  "episodes/21.json",
  "episodes/22.json",
  "episodes/23.json",
  "episodes/24.json",
  "episodes/25.json",
  "episodes/26.json",
  "episodes/27.json",
  "episodes/28.json",
  "episodes/29.json",
  "episodes/30.json"
];
const PREFIX = "piano-piano-";
const CACHE = PREFIX + VERSION;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  // Only remove this app's own old copies: other sites can share this web address.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
