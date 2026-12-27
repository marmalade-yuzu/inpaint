import { t } from './language.js';

const $ = (id) => document.getElementById(id);

function decodeKey(value) {
  const text = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

// Only the authenticated HTTPS editor has a stable Web Push origin.
// Keep the local desktop and unsupported-browser paths in the task panel.
export function setupPush(request, showTasks) {
  if (location.protocol !== 'https:' || !window.isSecureContext) return null;
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  const install = ios && !standalone;
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!ios && !supported) return null;

  const toggle = $('taskNotify'),
    test = $('testPush');
  let manager,
    key,
    device,
    busy = false,
    feedback = '',
    retry = false;
  const denied = () => supported && Notification.permission === 'denied';
  function render() {
    $('notifyLabel').textContent = t('Push task alerts to this device');
    toggle.checked = !!device;
    toggle.disabled = busy || !manager || denied() || retry;
    test.hidden = !device && !retry;
    test.disabled = busy;
    test.textContent = t(retry ? 'Retry' : 'Send test notification');
    let hint = 'Get alerts for this Tailscale account even with the page closed.';
    if (install)
      hint =
        'In Safari, tap Share → Add to Home Screen. Open Inpaint from its icon, then enable alerts in Tasks.';
    else if (!supported) hint = 'Web Push needs iOS or iPadOS 16.4 or later.';
    else if (denied()) hint = 'Allow notifications for Inpaint in Settings, then reopen the app.';
    else if (busy) hint = 'Connecting…';
    else if (feedback) hint = feedback;
    $('notifyHelp').textContent = t(hint);
  }

  const post = (path, body, method = 'POST') =>
    request('/push/' + path, {
      method,
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const save = (subscription) =>
    post('subscription', {
      subscription: subscription.toJSON(),
      language: document.documentElement.lang,
    });

  async function prepare() {
    busy = true;
    feedback = '';
    render();
    try {
      // Finish registration and key retrieval BEFORE the tap. Safari needs
      // subscribe() to run directly inside the user's gesture handler.
      const signal = AbortSignal.timeout(12000);
      const [registration, settings] = await Promise.race([
        Promise.all([
          navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready),
          request('/push/key', { signal }).then((r) => r.json()),
        ]),
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
      ]);
      key = decodeKey(settings.publicKey);
      manager = registration.pushManager;
      device = await manager.getSubscription();
      if (device) {
        const bound = device.options?.applicationServerKey;
        const previous = new Uint8Array(bound);
        const changed =
          bound &&
          (previous.length !== key.length || !key.every((byte, i) => byte === previous[i]));
        if (changed || denied() || localStorage.getItem('inpaint-push-muted')) {
          await disable();
        } else {
          await save(device);
        }
      }
      retry = false;
    } catch {
      retry = true;
      feedback = 'Could not connect to the notification service.';
    } finally {
      busy = false;
      render();
    }
  }

  async function disable() {
    const { endpoint } = device;
    localStorage.setItem('inpaint-push-muted', '1');
    await device.unsubscribe();
    device = null;
    await post('subscription', { endpoint }, 'DELETE');
  }

  async function change() {
    const enable = toggle.checked;
    busy = true;
    feedback = '';
    render();
    try {
      if (enable) {
        const sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        try {
          await save(sub);
        } catch (e) {
          await sub.unsubscribe();
          throw e;
        }
        localStorage.removeItem('inpaint-push-muted');
        device = sub;
      } else {
        await disable();
      }
    } catch {
      feedback = 'Could not update push notifications. Please try again.';
    } finally {
      busy = false;
      render();
    }
  }

  test.onclick = async () => {
    if (retry) return prepare();
    busy = true;
    render();
    try {
      await post('test', { endpoint: device.endpoint });
      feedback = 'Test sent. Check Notification Center on this device.';
    } catch {
      feedback = 'Test failed. Check the connection or turn alerts off and on again.';
    } finally {
      busy = false;
      render();
    }
  };
  if (supported && !install) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'open-tasks') showTasks();
    });
    prepare();
  }
  return {
    render,
    change,
    language() {
      if (device && !busy && !retry) prepare();
    },
  };
}
