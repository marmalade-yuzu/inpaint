import { t } from './language.js';
import { setupPush } from './push.js';

const $ = (id) => document.getElementById(id);
const labels = {
  queued: 'Queued',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};
const pending = (task) => task.status === 'queued' || task.status === 'running';
const unread = (task) => !task.seen && ['completed', 'failed'].includes(task.status);
const providers = { openai: 'OpenAI', google: 'Google', grok: 'Grok' };

export function setupTasks({ request, local, open, update, canOpen }) {
  const dialog = $('jobsDialog'),
    list = $('jobList'),
    notify = $('taskNotify');
  const push = setupPush(request, show);
  const browserAlerts = !push && !local && window.isSecureContext && 'Notification' in window;
  // The local launcher can choose a different port on every restart.
  const muted = 'inpaint_task_alerts=off';
  const preference = 'inpaint-browser-alerts';
  let tasks = [],
    timer,
    noticeTimer,
    revision = 0,
    loading = false,
    error = '';
  const announced = new Set();
  let noticeText = '';

  function options() {
    if (push) return push.render();
    $('notifyLabel').textContent = t(
      local ? 'Desktop alerts for new tasks' : 'Browser alerts for new tasks',
    );
    const denied = browserAlerts && Notification.permission === 'denied';
    notify.disabled = !local && (!browserAlerts || denied);
    const enabled = localStorage.getItem(preference);
    notify.checked = local
      ? !document.cookie.split(/;\s*/).includes(muted)
      : browserAlerts && Notification.permission === 'granted' && enabled === 'true';
    $('notifyHelp').textContent = t(
      local
        ? 'Alerts appear on this computer, even with this tab closed. System settings may block them.'
        : denied
          ? 'Allow notifications in your browser settings to enable alerts.'
          : browserAlerts
            ? 'Keep this tab open for browser alerts.'
            : location.protocol === 'http:'
              ? 'For Web Push, open the Tailscale HTTPS link from Devices.'
              : 'Only in-page alerts are available here.',
    );
  }
  notify.onchange = async () => {
    if (push) return push.change();
    if (browserAlerts && notify.checked && Notification.permission !== 'granted') {
      try {
        notify.checked = (await Notification.requestPermission()) === 'granted';
      } catch {
        notify.checked = false;
      }
    }
    if (local)
      document.cookie =
        muted + '; Path=/; SameSite=Strict; Max-Age=' + (notify.checked ? 0 : 31536000);
    else localStorage.setItem(preference, String(notify.checked));
    options();
  };

  function notice(text) {
    noticeText = text;
    $('jobNotice').textContent = t(text);
    $('jobNotice').hidden = dialog.open;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      $('jobNotice').hidden = true;
    }, 6500);
  }

  function announce(task, wasPending) {
    if (!unread(task) || announced.has(task.id)) return;
    announced.add(task.id);
    const text =
      task.status === 'completed' ? 'Edit complete · View tasks' : 'Edit failed · View tasks';
    notice(text);
    if (wasPending && browserAlerts && notify.checked && document.hidden) {
      try {
        const alert = new Notification('Inpaint', { body: t(text), tag: task.id });
        alert.onclick = () => {
          window.focus();
          $('jobsButton').click();
          alert.close();
        };
      } catch {
        // Leave the in-page alert visible if the browser blocks delivery.
      }
    }
  }

  function showError(text = '') {
    error = text;
    $('jobError').textContent = t(text);
    $('jobError').hidden = !text;
  }
  function draw() {
    $('closeJobs').disabled = loading;
    list.setAttribute('aria-busy', String(loading));
    const count = tasks.filter((job) => pending(job) || unread(job)).length;
    $('jobCount').textContent = count;
    $('jobCount').hidden = !count;
    $('jobCount').classList.toggle('new', tasks.some(unread));
    document.title = count ? '(' + count + ') Inpaint' : 'Inpaint';
    if (!dialog.open) return;
    $('noJobs').hidden = tasks.length !== 0 || !!error;
    list.replaceChildren(
      ...tasks.map((task) => {
        const row = $('jobTemplate').content.firstElementChild.cloneNode(true);
        row.dataset.status = task.status;
        row.classList.toggle('unread', unread(task));
        const title = row.querySelector('strong');
        title.textContent = task.prompt || task.filename;
        title.title = title.textContent;
        const date = new Date(task.created).toLocaleString(document.documentElement.lang, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        const subtitle = row.querySelector('small');
        subtitle.textContent = [providers[task.provider], date, task.prompt && task.filename]
          .filter(Boolean)
          .join(' · ');
        subtitle.title = subtitle.textContent;
        const detail = task.status === 'running' ? task.progress : task.error;
        row.querySelector('.jobState').textContent =
          t(labels[task.status]) + (detail ? ' · ' + t(detail) : '');
        const openButton = row.querySelector('.openJob');
        openButton.hidden = pending(task);
        openButton.disabled = loading || !canOpen();
        openButton.textContent = t(task.status === 'completed' ? 'Open result' : 'Open input');
        openButton.onclick = () =>
          act(async () => {
            if (await open(task)) {
              seen(task.id);
              dialog.close();
            }
          });
        const stop = row.querySelector('.cancelJob');
        stop.hidden = !pending(task);
        stop.disabled = loading;
        stop.onclick = () => act(() => cancel(task.id));
        const del = row.querySelector('.deleteJob');
        del.hidden = pending(task);
        del.disabled = loading;
        del.onclick = () => {
          if (confirm(t('Delete this task, its input and its result from the server?')))
            act(() => request('/jobs/' + task.id, { method: 'DELETE' }));
        };
        return row;
      }),
    );
  }

  async function act(action) {
    loading = true;
    showError();
    draw();
    try {
      await action();
      refresh();
    } catch (e) {
      showError(e.message);
    } finally {
      loading = false;
      draw();
    }
  }

  // Refresh on return as browser background timers can be suspended. Only
  // the latest request may update the UI, including when a submission races it.
  async function refresh() {
    clearTimeout(timer);
    const current = ++revision;
    try {
      const next = await (await request('/jobs', { signal: AbortSignal.timeout(12000) })).json();
      if (current !== revision) return;
      const before = tasks;
      const changed = JSON.stringify(before) !== JSON.stringify(next);
      tasks = next;
      if (error || changed) {
        showError();
        draw();
      }
      if (changed) {
        for (const task of tasks.slice().reverse())
          announce(
            task,
            before.some((old) => old.id === task.id && pending(old)),
          );
      }
      update(tasks);
    } catch (e) {
      if (current !== revision) return;
      showError(e.message);
      update(null);
    }
    if (!$('pairing').open)
      timer = setTimeout(refresh, tasks.some(pending) || error ? 1100 : dialog.open ? 3000 : 15000);
  }
  async function cancel(id) {
    await request('/jobs/' + id + '/cancel', { method: 'POST' });
  }
  function seen(id) {
    request('/jobs/' + id + '/seen', { method: 'POST' })
      .then(refresh)
      .catch(() => {});
  }
  function show() {
    $('jobNotice').hidden = true;
    if (!dialog.open) dialog.showModal();
    options();
    draw();
    refresh();
  }
  $('jobsButton').onclick = $('jobNotice').onclick = show;
  // A notification can launch a new window or navigate an existing app.
  function openFromPush() {
    if (location.protocol !== 'https:' || location.hash !== '#tasks') return;
    history.replaceState(null, '', '/');
    show();
  }
  addEventListener('hashchange', openFromPush);
  openFromPush();
  $('closeJobs').onclick = () => dialog.close();
  dialog.oncancel = (e) => {
    if (loading) e.preventDefault();
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('pairing').open) refresh();
  });
  addEventListener('pageshow', (event) => {
    if (event.persisted) refresh();
  });

  return {
    refresh,
    cancel,
    seen,
    draw,
    notice,
    submitted(task) {
      if (!tasks.some((item) => item.id === task.id)) tasks.unshift(task);
      draw();
      refresh();
    },
    language() {
      push?.language();
      options();
      $('jobNotice').textContent = t(noticeText);
      showError(error);
      draw();
    },
  };
}
