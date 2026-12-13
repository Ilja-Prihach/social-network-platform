/* Dedicated Web Push worker: no fetch interception or offline message cache. */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const locales = new Set(['ru', 'en', 'fr', 'es', 'it', 'he']);
const tagPrefix = 'social-push-';
let generation = 0;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function resolveDetails(id, navigate = false) {
  if (!uuid.test(id)) return null;
  const meResponse = await fetch('/api/v1/auth/me', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!meResponse.ok) return null;
  const me = await meResponse.json();
  if (!me || typeof me.userId !== 'string') return null;
  const response = await fetch(`/api/v1/push/deliveries/${id}${navigate ? '?purpose=navigate' : ''}`, {
    credentials: 'same-origin', cache: 'no-store', headers: { 'X-Expected-Viewer': me.userId }, signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const details = await response.json();
  if (!details || !uuid.test(details.conversationId) || !locales.has(details.locale) ||
    typeof details.title !== 'string' || typeof details.body !== 'string' || details.title.length > 200 || details.body.length > 1000) return null;
  return details;
}

async function receivePush(event) {
  const current = generation;
  let id;
  try { const payload = event.data?.json(); if (payload?.version === 1 && uuid.test(payload.deliveryId)) id = payload.deliveryId; } catch { /* Safe generic fallback. */ }
  const cache = await caches.open('social-push-seen-v1');
  const marker = id ? new URL(`/__push_seen/${id}`, self.location.origin).href : null;
  if (marker && await cache.match(marker)) return;
  let details = null;
  try { if (id) details = await resolveDetails(id); } catch { /* No private fallback data. */ }
  if (current !== generation) details = null;
  await self.registration.showNotification(details?.title ?? self.location.host, {
    body: details?.body ?? '', tag: tagPrefix + (id ?? 'generic'), renotify: false,
    data: { deliveryId: id ?? null, locale: details?.locale ?? 'en' },
  });
  if (marker) {
    await cache.put(marker, new Response(''));
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - 100)).map(key => cache.delete(key)));
  }
}
self.addEventListener('push', event => event.waitUntil(receivePush(event)));

let knownActor;
async function syncSession() {
  let actor = null;
  try {
    const response = await fetch('/api/v1/auth/me', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (response.ok) actor = (await response.json())?.userId ?? null;
  } catch { /* Fail closed for displayed private cards. */ }
  if (actor === knownActor) return;
  knownActor = actor;
  generation++;
  for (const notification of await self.registration.getNotifications()) {
    if (notification.tag?.startsWith(tagPrefix)) notification.close();
  }
}
self.addEventListener('message', event => {
  if (event.data?.type !== 'push:session') return;
  try { if (new URL(event.source.url).origin !== self.location.origin) return; } catch { return; }
  event.waitUntil(syncSession().finally(() => event.ports?.[0]?.postMessage({ ok: true })));
});

async function openNotification(notification) {
  notification.close();
  const current = generation, id = notification.data?.deliveryId;
  let details = null;
  try { if (typeof id === 'string') details = await resolveDetails(id, true); } catch { /* Open messenger home. */ }
  if (current !== generation) details = null;
  const locale = details?.locale ?? (locales.has(notification.data?.locale) ? notification.data.locale : 'en');
  const target = new URL(`/${locale}/messenger`, self.location.origin);
  if (details) target.searchParams.set('conversationId', details.conversationId);
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    const url = new URL(client.url);
    if (url.origin === self.location.origin && /^\/(ru|en|fr|es|it|he)\/messenger\/?$/.test(url.pathname)) {
      const navigated = await client.navigate(target.href);
      if (navigated) return navigated.focus();
    }
  }
  return self.clients.openWindow(target.href);
}
self.addEventListener('notificationclick', event => event.waitUntil(openNotification(event.notification)));
