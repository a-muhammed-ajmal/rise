const CACHE_NAME = "rise-v7";
const OFFLINE_URL = "/offline";
const STATIC_SHELL = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/badge-96.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // Cache each item individually so one failure doesn't abort install
      Promise.allSettled(STATIC_SHELL.map((url) => cache.add(url))),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      ),
  );
  self.clients.claim();
});

// SKIP_WAITING message from sw-update-toast
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key)))),
    );
  }
});

// A push that cannot be read still has to show something: Chrome shows its own
// "updated in the background" message for a push without a notification.
function readReminder(event) {
  try {
    const data = event.data.json();
    if (typeof data.title === "string" && data.title) return data;
  } catch {
    // Fall through to the generic text.
  }
  return { title: "RISE reminder", body: "You have a reminder waiting in RISE." };
}

self.addEventListener("push", (event) => {
  const reminder = readReminder(event);
  const options = {
    body: typeof reminder.body === "string" ? reminder.body : "",
    icon: "/icon-192.png",
    // Android draws the badge as a silhouette, so it is white on transparent.
    badge: "/badge-96.png",
    // Sound and vibration come from the phone's own setting for RISE.
    silent: false,
    data: { url: typeof reminder.url === "string" ? reminder.url : "/" },
  };
  if (typeof reminder.tag === "string" && reminder.tag) {
    options.tag = reminder.tag;
    // Without this, replacing a notification with the same tag makes no sound.
    options.renotify = true;
  }
  if (typeof reminder.timestamp === "number") {
    options.timestamp = reminder.timestamp;
  }
  event.waitUntil(
    self.registration.showNotification(reminder.title, options),
  );
});

// Show the page the reminder is about, in the RISE window that is already open
// when there is one.
async function openReminder(path) {
  const target = new URL(path, self.location.origin);
  const url =
    target.origin === self.location.origin ? target.href : self.location.origin;
  // Only windows this worker controls: no other can be sent to a page, and a tap
  // allows one focus or one new window, not a second try.
  const windows = await self.clients.matchAll({ type: "window" });
  const open = windows.find((client) => client.focused) ?? windows[0];
  if (!open) {
    await self.clients.openWindow(url);
    return;
  }
  await open.focus();
  await open.navigate(url);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openReminder(event.notification.data?.url ?? "/"));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and cross-origin
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // API calls: network-only (stale data is worse than offline)
  if (url.pathname.startsWith("/api/")) return;

  // Next.js static chunks: cache-first (content-hashed, immutable)
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      }),
    );
    return;
  }

  // Authenticated documents and RSC responses are network-only. Caching them
  // can expose personal data after logout on a shared device.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .catch(() => caches.match(OFFLINE_URL)),
    );
    return;
  }

  // Only the explicit static shell and immutable Next chunks are cacheable.
  if (STATIC_SHELL.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
  }
});
