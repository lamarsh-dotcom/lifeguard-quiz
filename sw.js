const CACHE_NAME = "lifeguard-quiz-v4";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=20260618-part-resume",
  "./app.js?v=20260618-part-resume",
  "./questions.js?v=20260618-part-resume",
  "./manifest.webmanifest?v=20260618-part-resume",
  "./icon.svg?v=20260618-part-resume"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
