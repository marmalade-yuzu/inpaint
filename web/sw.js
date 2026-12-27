// A push must always display a notification, even when the editor server
// is offline. WebKit may supply the proposed notification directly.
self.addEventListener('push', (event) => {
  let notice = event.notification;
  try {
    notice ??= event.data?.json()?.notification;
  } catch {
    // Use the generic message for a missing or malformed payload.
  }
  const chinese = /^zh\b/i.test(notice?.lang || self.navigator.language);
  const fallback = chinese ? '打开「任务」查看最新状态。' : 'Open Tasks to check your edits.';
  event.waitUntil(
    self.registration.showNotification('Inpaint', {
      lang: chinese ? 'zh-CN' : 'en',
      body: typeof notice?.body === 'string' && notice.body.trim() ? notice.body : fallback,
    }),
  );
});

async function openTasks() {
  // The tab that enabled push may not be controlled until its next load.
  // Never navigate an existing canvas away from unsaved edits.
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    const url = new URL(client.url);
    if (url.origin !== self.location.origin || url.pathname !== '/') continue;
    try {
      await client.focus();
      client.postMessage({ type: 'open-tasks' });
      return;
    } catch {
      // The window may have closed after matchAll().
    }
  }
  await self.clients.openWindow('/#tasks');
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openTasks());
});
