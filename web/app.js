import { presets, isGuided } from './presets.js';
import { setupLanguage, t } from './language.js';
import { startTour, refreshTour } from './tour.js';
import { setupTasks } from './tasks.js';
import { bindCanvas } from './input.js';
import { cropBounds, prepareBlend, wholePhotoBlend } from './pixels.js';

const $ = (id) => document.getElementById(id);
const icons = {
  tasks: 'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  brush: 'M10 13L20 3a1.5 1.5 0 0 1 2 2L12 16M4 16q3-6 8 0 1 6-10 5 2-2 2-5Z',
  eraser: 'M3 12 13 2l9 9-10 10H8l-5-5q-2-2 0-4ZM8 8l9 9M11 21h11',
  undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12',
  redo: 'm15 4 6 6-6 6m6-6H10a6 6 0 0 0 0 12',
  folder: 'M2 7V5q0-1 2-1h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2zM2 10h20',
  download: 'M12 2v13M7 10l5 5 5-5M3 16v4q0 1 2 1h14q2 0 2-1v-4',
  spark: 'M10 4q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 1v6m-3-3h6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  arrow: 'M3 12h18m-6-6 6 6-6 6',
};
for (const el of [
  ...document.querySelectorAll('[data-icon]'),
  ...$('jobTemplate').content.querySelectorAll('[data-icon]'),
]) {
  el.innerHTML =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[el.dataset.icon] +
    '"/></svg>';
}
const local = location.hostname === '127.0.0.1';
const headers = { 'X-Inpaint': '1' };
if (local) headers.authorization = 'Bearer ' + location.hash.slice(1);
else if (sessionStorage.getItem('inpaint-session'))
  headers.authorization = 'Bearer ' + sessionStorage.getItem('inpaint-session');

if (!local && location.protocol === 'http:') {
  let key = localStorage.getItem('inpaint-library');
  if (!key) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
    localStorage.setItem('inpaint-library', key);
  }
  headers['X-Inpaint-Library'] = key;
}

// Keep one connection per browser profile. Another tab takes over the lock
// if the current one closes. A reload or Back navigation can reconnect.
if (local && location.hash) {
  let session;
  function attach() {
    session = new AbortController();
    const { signal } = session;
    async function watch() {
      for (let attempt = 0; attempt < 3 && !signal.aborted; attempt++) {
        try {
          const response = await fetch('/session', { headers, signal });
          if (response.status !== 200) return;
          await response.text();
        } catch {
          if (signal.aborted) return;
        }
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
    if (navigator.locks)
      navigator.locks.request('inpaint-session', { signal }, watch).catch(() => {
        if (!signal.aborted) watch();
      });
    else watch();
  }
  addEventListener('pagehide', () => session.abort());
  addEventListener('pageshow', (e) => {
    if (e.persisted) attach();
  });
  attach();
}

const screen = $('screen'),
  stage = $('stage'),
  ctx = screen.getContext('2d');
const base = canvas(1, 1),
  mask = canvas(1, 1);
const maskCtx = mask.getContext('2d', { willReadFrequently: true });
let ready = false,
  loaded = false,
  erase = false,
  stroke = null,
  space = false,
  pointer = null;
let latest = null;
let edits = [],
  future = [],
  result = null,
  showBefore = false,
  job = null,
  filename = '',
  saved = false;
let zoom = 1,
  scale = 1,
  ox = 0,
  oy = 0,
  cx = 0,
  cy = 0,
  hasMask = false;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
let errorText = '',
  pairError = '',
  progressText = 'Connecting';
function message(text = '') {
  errorText = text;
  $('error').textContent = t(text);
  $('error').hidden = !text;
}
async function request(path, options = {}) {
  const res = await fetch(path, { ...options, headers: { ...headers, ...options.headers } });
  if (local) $('devices').hidden = res.headers.get('X-Inpaint-Sharing') !== 'enabled';
  if (res.status === 401 && !$('pairing').open) {
    $('pairInput').value = '';
    $('pairing').showModal();
  }
  if (!res.ok) throw Error(await res.text());
  return res;
}
const provider = $('provider');
const providerInfo = {
  openai: {
    source: 'OpenAI',
    connected: 'ChatGPT connected',
    desktop: 'ChatGPT · Desktop',
    check: 'Check ChatGPT sign-in through Codex',
    privacy:
      'The crop or whole photo, mask, prompt and references go to OpenAI when you generate. This uses your ChatGPT allowance.',
  },
  google: {
    source: 'Google',
    connected: 'Google connected',
    desktop: 'Google · Desktop',
    models: 'Google · Models available',
    note: 'Antigravity listed models but could not confirm sign-in.',
    check: 'Check Google sign-in through Antigravity',
    privacy:
      'The crop or whole photo, mask, prompt and references go to Google through Antigravity when you generate. Google usage limits apply.',
  },
  grok: {
    source: 'Grok',
    connected: 'Grok connected',
    models: 'Grok · Imagine 2.0',
    note: 'Model available. Editing access and quota are checked when you generate.',
    check: 'Check Grok Imagine through ProGrok',
    privacy:
      'ProGrok sends the crop or whole photo, mask, prompt and references to xAI. Usage limits and charges may apply.',
  },
};
const savedProvider = sessionStorage.getItem('inpaint-provider');
if (Object.hasOwn(providerInfo, savedProvider)) provider.value = savedProvider;
let connection = 0,
  desktopHelper = false,
  modelsOnly = false;
async function connect() {
  const current = ++connection;
  ready = modelsOnly = false;
  $('account').disabled = true;
  updateAccount();
  controls();
  try {
    const response = await request('/ready?provider=' + provider.value);
    if (current !== connection) return;
    desktopHelper = response.headers.get('X-Inpaint-Helper') === 'desktop';
    modelsOnly = response.headers.get('X-Inpaint-Check') === 'models';
    ready = true;
    message();
  } catch (e) {
    if (current !== connection) return;
    message(e.message);
  }
  $('account').disabled = false;
  updateAccount();
  controls();
}
function updateAccount() {
  const account = $('account');
  const info = providerInfo[provider.value];
  account.className = account.disabled ? 'plain' : ready ? 'good' : 'bad';
  const connected = modelsOnly ? info.models : desktopHelper ? info.desktop : info.connected;
  account.lastElementChild.textContent = t(
    account.disabled ? 'Checking sign-in…' : ready ? connected : 'Reconnect',
  );
  account.title = t(info.check);
  const note = modelsOnly && provider.value !== 'grok' ? t(info.note) + ' ' : '';
  $('privacy').textContent = note + t(info.privacy);
}
provider.onchange = () => {
  sessionStorage.setItem('inpaint-provider', provider.value);
  connect();
};
$('account').onclick = connect;
const providerDialog = $('providerSettings');
const settingsUrl = (action) => '/provider/' + provider.value + '/' + action;
let changingPath = false;
function settingsBusy(busy) {
  changingPath = busy;
  for (const id of ['browseProvider', 'testProvider', 'resetProvider', 'closeProvider'])
    $(id).disabled = busy;
}
function connectionStatus(text, failed = false) {
  $('providerStatus').textContent = t(text);
  $('providerStatus').classList.toggle('failed', failed);
}
async function showSettings(action) {
  if (changingPath) return;
  settingsBusy(true);
  try {
    if (action === 'browse' || action === 'reset') {
      connectionStatus(action === 'browse' ? 'Choose a program on this computer…' : 'Loading…');
      const result = await request(settingsUrl(action), { method: 'POST' });
      action = result.status === 204 ? '' : 'test';
    }
    if (action === 'test') {
      connectionStatus('Checking sign-in…');
      await connect();
    }
    if (local && provider.value !== 'grok') {
      const { manual, detected, executable } = await (
        await request(settingsUrl('settings'))
      ).json();
      $('providerMode').textContent = t(manual ? 'Custom path' : 'Automatic detection');
      $('providerPath').textContent = manual || detected || t('No program detected');
      $('providerAdvice').textContent = t(
        'Choose a trusted {n} file. Inpaint remembers it on this computer and tests it right away.',
        executable,
      );
      $('resetProvider').hidden = !manual;
    }
    connectionStatus(
      ready
        ? modelsOnly
          ? providerInfo[provider.value].note
          : 'Connected'
        : errorText || 'Reconnect',
      !ready,
    );
  } catch (e) {
    if (local) $('resetProvider').hidden = false;
    connectionStatus(e.message, true);
  } finally {
    settingsBusy(false);
  }
}
$('settingsButton').onclick = () => {
  $('providerName').textContent = provider.selectedOptions[0].textContent;
  const grok = provider.value === 'grok';
  $('localProvider').hidden = !local || grok;
  $('remoteProvider').hidden = local || grok;
  $('grokProvider').hidden = !grok;
  $('providerPath').textContent = '';
  $('providerMode').textContent = '';
  connectionStatus('Loading…');
  providerDialog.showModal();
  showSettings();
};
providerDialog.oncancel = (event) => {
  if (changingPath) event.preventDefault();
};
$('browseProvider').onclick = () => showSettings('browse');
$('resetProvider').onclick = () => showSettings('reset');
$('testProvider').onclick = () => showSettings('test');
$('closeProvider').onclick = () => providerDialog.close();

$('devices').onclick = async () => {
  try {
    const { code, tail, lan } = await (await request('/devices', { method: 'POST' })).json();
    $('tailLink').textContent = $('tailLink').href = tail;
    $('lanDetails').hidden = lan.length === 0;
    $('lanLinks').replaceChildren(
      ...lan.map((address) => {
        const a = document.createElement('a');
        a.href = a.textContent = address;
        a.target = '_blank';
        a.rel = 'noreferrer';
        return a;
      }),
    );
    $('pairCode').textContent = code;
    $('sharing').showModal();
  } catch (e) {
    message(e.message);
  }
};
$('pairForm').onsubmit = async (e) => {
  e.preventDefault();
  $('pairButton').disabled = true;
  try {
    const res = await request('/pair', {
      method: 'POST',
      headers: { 'X-Inpaint-Code': $('pairInput').value },
    });
    const token = await res.text();
    sessionStorage.setItem('inpaint-session', token);
    headers.authorization = 'Bearer ' + token;
    $('pairInput').value = '';
    $('pairError').textContent = pairError = '';
    $('pairing').close();
    tasks.refresh();
    await connect();
    firstVisit();
  } catch (e) {
    $('pairError').textContent = t((pairError = e.message));
  } finally {
    $('pairButton').disabled = false;
  }
};
let references = [];
let importing = false;
function defaultPreset(role) {
  return document.documentElement.lang === 'zh-CN' ? presets[role].zh : presets[role].en;
}

function referenceInput({ number, role, image, overrides }) {
  return { number, role, image, instruction: overrides.get(role) ?? defaultPreset(role) };
}

const guided = () => references.some((ref) => isGuided(referenceInput(ref)));

function editPreset(ref, update) {
  const dialog = $('presetEditor');
  const text = $('presetText');
  const original = defaultPreset(ref.role);
  $('presetTitle').textContent =
    t('Reference {n}', ref.number) + ' · ' + t(presets[ref.role].label);
  text.value = ref.overrides.get(ref.role) ?? original;
  text.oninput = () => {
    $('presetDone').disabled = !text.value.trim();
    $('presetReset').disabled = text.value === original;
  };
  text.oninput();
  $('presetReset').onclick = () => {
    text.value = original;
    text.oninput();
  };
  $('presetCancel').onclick = () => dialog.close();
  $('presetDone').onclick = () => {
    const value = text.value.trim();
    if (value === original) ref.overrides.delete(ref.role);
    else ref.overrides.set(ref.role, value);
    update();
    dialog.close();
  };
  dialog.onclose = () => {
    if (dialog.open) return; // A new reference can open before the close event runs.
    text.value = '';
    text.oninput =
      $('presetReset').onclick =
      $('presetCancel').onclick =
      $('presetDone').onclick =
        null;
    dialog.onclose = null;
  };
  dialog.showModal();
}

function referenceHints() {
  const hasRole = guided();
  let hint = 'Optional · Add or drop up to 3 photos here.';
  if (references.length) hint = 'Choose a role or mention Reference {n} in the prompt.';
  if (hasRole) hint = 'The prompt is optional with a role selected.';
  if (references.some((r) => r.role === 'face'))
    hint = 'Paint over the face. Leave hair outside the mask to keep it.';
  if (references.some((r) => r.role === 'body'))
    hint = 'Paint the original outline and leave room inside the mask for the new shape.';
  if (references.some((r) => r.role === 'makeup'))
    hint =
      'Paint only where you want makeup, like the eyelids or lips. Use Face to change identity.';
  if (references.some((r) => r.role === 'contacts'))
    hint = 'Zoom in and paint just the irises. Keep the whites of the eyes outside the mask.';
  $('referenceHint').textContent = t(hint, references[0]?.number);
  $('prompt').placeholder = t(
    hasRole
      ? 'Optional details, such as “keep the original lighting”…'
      : references.length
        ? 'Use the jacket from Reference {n}…'
        : 'Remove the object and fill in the background…',
    references[0]?.number,
  );
  controls();
}

function displayReferences() {
  $('referenceList').replaceChildren(
    ...references.map((ref) => {
      const row = $('referenceRow').content.firstElementChild.cloneNode(true);
      const img = row.querySelector('img');
      img.src = 'data:image/png;base64,' + ref.image;
      img.alt = ref.name;
      const label = row.querySelector('label');
      const select = row.querySelector('select');
      label.textContent = t('Reference {n}', ref.number);
      select.id = label.htmlFor = 'role' + ref.number;
      for (const [key, preset] of Object.entries(presets))
        select.add(new Option(t(preset.label), key));
      select.value = ref.role;
      const edit = row.querySelector('.preset');
      edit.setAttribute('aria-label', t('Edit preset for Reference {n}', ref.number));
      function update() {
        ref.role = select.value;
        const changed = ref.overrides.has(ref.role);
        edit.classList.toggle('custom', changed);
        edit.textContent = t(changed ? 'Edited' : 'Edit preset');
      }
      update();
      const refresh = () => {
        update();
        referenceHints();
      };
      select.onchange = refresh;
      edit.onclick = () => editPreset(ref, refresh);
      const remove = row.querySelector('.removeReference');
      remove.setAttribute('aria-label', t('Remove reference {n}', ref.number));
      remove.onclick = () => {
        references = references.filter((r) => r !== ref);
        displayReferences();
      };
      return row;
    }),
  );
  referenceHints();
}

async function readPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw Error('Choose a JPEG, PNG or WebP photo.');
  const photo = await createImageBitmap(file);
  if (photo.width * photo.height > 64e6 || Math.max(photo.width, photo.height) > 16384) {
    photo.close();
    throw Error('This photo is too large for the editor. Try a smaller copy.');
  }
  return photo;
}

async function addReferences(files) {
  if (!files.length || importing || job) return;
  if (files.length + references.length > 3) return message('Attach up to three reference photos.');
  importing = true;
  controls();
  try {
    const next = references.slice();
    for (const file of files) {
      const photo = await readPhoto(file);
      try {
        const ratio = Math.min(1, 1024 / Math.max(photo.width, photo.height));
        const out = canvas(
          Math.max(1, Math.round(photo.width * ratio)),
          Math.max(1, Math.round(photo.height * ratio)),
        );
        const g = out.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(photo, 0, 0, out.width, out.height);
        const number = [1, 2, 3].find((n) => !next.some((r) => r.number === n));
        const image = out.toDataURL('image/png').split(',')[1];
        if (!image) throw Error('Could not prepare that reference.');
        next.push({ number, role: 'general', image, name: file.name, overrides: new Map() });
      } finally {
        photo.close();
      }
    }
    references = next.sort((a, b) => a.number - b.number);
    message();
    displayReferences();
  } catch (e) {
    message(e.message);
  } finally {
    importing = false;
    controls();
  }
}
$('addReference').onclick = () => $('referenceFile').click();
$('referenceFile').onchange = (e) => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  addReferences(files);
};

let edgeTool = null,
  edgeStroke = null;
function edgeTarget() {
  return layerMode ? activeLayer() : latest;
}
function canRefine() {
  const target = edgeTarget();
  return (
    !!target &&
    !job &&
    !importing &&
    !showBefore &&
    (!layerMode || (target.visible && target.opacity > 0))
  );
}
function edgeControls() {
  const target = edgeTarget();
  $('refine').hidden = !(target?.depth ?? target?.blend?.depth);
  if ($('refine').hidden) {
    edgeTool = null;
    return;
  }
  const enabled = canRefine();
  for (const id of ['keepEdge', 'eraseEdge']) {
    $(id).classList.toggle('selected', edgeTool === id);
    $(id).setAttribute('aria-pressed', String(edgeTool === id));
    $(id).disabled = !enabled;
  }
  $('edgeUndo').hidden = $('edgeRedo').hidden = layerMode;
  $('edgeUndo').disabled = !enabled || !target.strokes.length;
  $('edgeRedo').disabled = !enabled || !target.redo?.length;
  $('edgeOptions').hidden = !edgeTool;
  $('edgePx').textContent = $('edgeSize').value + ' px';
  $('edgeHint').textContent = t(
    showBefore
      ? 'Switch back to the edited view to paint.'
      : !enabled && layerMode
        ? 'Show the selected layer and raise opacity to paint.'
        : edgeTool === 'eraseEdge'
          ? 'Brush over a correction to restore the regular feather.'
          : edgeTool
            ? $('penOptions').hidden
              ? 'Paint over ghost outlines inside the mask. Hold Space to pan.'
              : 'Paint over ghost outlines inside the mask.'
            : 'Original showing through? Brush with Keep edit to remove feather locally.',
  );
}
for (const id of ['keepEdge', 'eraseEdge']) {
  $(id).onclick = () => {
    edgeTool = edgeTool === id ? null : id;
    controls();
    render();
  };
}
$('edgeSize').oninput = () => {
  $('edgePx').textContent = $('edgeSize').value + ' px';
  render();
};
function stepEdge(from, to) {
  if (edgeStroke || !from.length) return;
  to.push(from.pop());
  paintBlend();
}
$('edgeUndo').onclick = () => stepEdge(latest.strokes, latest.redo);
$('edgeRedo').onclick = () => stepEdge(latest.redo, latest.strokes);

function addEdgePoints(samples) {
  const { box } = edgeTarget();
  const { radius, points } = edgeStroke;
  const start = points.length;
  for (const sample of samples) {
    const x = (sample.x - ox) / scale - box.x,
      y = (sample.y - oy) / scale - box.y,
      r = radius * sample.factor;
    const [prevX, prevY, prevR] = points.at(-1) ?? [x, y, r];
    if (points.length && Math.hypot(prevX - x, prevY - y, prevR - r) < r * 0.04) continue;
    points.push([x, y, r]);
  }
  if (points.length > start) paintEdgeRegion(points, Math.max(0, start - 1));
}
// Composite the affected region once per batch, or restore it on cancellation.
function paintEdgeRegion(points, start) {
  const target = edgeTarget();
  const { box, strokes } = target;
  let left = box.w,
    top = box.h,
    right = 0,
    bottom = 0;
  for (let i = start; i < points.length; i++) {
    const [x, y, r] = points[i];
    left = Math.min(left, x - r);
    top = Math.min(top, y - r);
    right = Math.max(right, x + r);
    bottom = Math.max(bottom, y + r);
  }
  const u = Math.max(0, Math.floor(left));
  const v = Math.max(0, Math.floor(top));
  const w = Math.min(box.w, Math.ceil(right)) - u;
  const h = Math.min(box.h, Math.ceil(bottom)) - v;
  if (w <= 0 || h <= 0) return;
  const pending = edgeStroke ? [...strokes, edgeStroke] : strokes;
  const region = { x: box.x + u, y: box.y + v, w, h };
  if (layerMode) {
    recompose(
      layers.map((layer) => (layer === target ? { ...target, strokes: pending } : layer)),
      region,
    );
  } else {
    const crop = base.getContext('2d').getImageData(region.x, region.y, w, h);
    const { feather, inset, match } = blendSettings();
    target.blend.composite(crop.data, feather, inset, match, 1, pending, { x: u, y: v, w, h });
    result.getContext('2d').putImageData(crop, region.x, region.y);
  }
}
function finishEdge(cancelled) {
  const path = edgeStroke;
  edgeStroke = null;
  if (cancelled) return paintEdgeRegion(path.points, 0);
  if (layerMode) {
    const layer = activeLayer();
    updateLayer(layer, { strokes: [...layer.strokes, path] });
  } else {
    saved = false;
    latest.strokes.push(path);
    latest.redo = [];
  }
}

function controls() {
  const busy = !!job,
    locked = busy || !!result || layerMode;
  const current = layerMode ? activeLayer() : null;
  const depth = layerMode ? current?.depth : latest?.blend.depth;
  document.querySelector('aside').classList.toggle('layerMode', layerMode);
  $('modes').hidden = !loaded;
  $('layersMode').disabled = !!result || busy || importing;
  $('layersMode').title = t(result ? 'Keep or discard this preview first' : 'Manage kept edits');
  $('editMode').disabled = importing;
  $('layerCount').textContent = layers.length;
  $('layers').hidden = $('layersTip').hidden = !layerMode;
  for (const id of ['editMode', 'layersMode']) {
    const on = (id === 'layersMode') === layerMode;
    $(id).classList.toggle('selected', on);
    $(id).setAttribute('aria-pressed', String(on));
  }
  $('tourButton').disabled = $('open').disabled = $('choose').disabled = busy || importing;
  $('addReference').disabled = busy || importing || references.length >= 3;
  for (const el of $('referenceList').querySelectorAll('select,button'))
    el.disabled = busy || importing;
  $('save').disabled = busy || importing || !(result || originalPhoto);
  const recovered = !!result && latest.recovered;
  document.querySelector('aside').classList.toggle('recovering', recovered);
  const whole = loaded && !hasMask;
  const fullLayer = layerMode ? current?.whole : latest?.blend.whole;
  $('maskRow').hidden = layerMode && (!current || !!fullLayer);
  $('maskTitle').textContent = t(
    fullLayer && result ? 'Whole photo' : result || layerMode ? 'Blend edges' : 'Mask',
  );
  $('painting').hidden = !!result || layerMode;
  $('blending').hidden = $('autoBlend').hidden = !!fullLayer || !(result || current);
  $('apply').hidden = !result;
  $('views').hidden = !(result || (layerMode && layers.length));
  $('before').textContent = t(layerMode ? 'Original' : 'Before');
  $('after').textContent = t(layerMode ? 'Composite' : 'After');
  $('undo').hidden = $('redo').hidden = !!result;
  $('recover').hidden = !loaded || !!result;
  $('recover').disabled = busy || importing;
  $('feather').disabled = $('inset').disabled = $('autoBlend').disabled = busy || !depth;
  $('generate').disabled =
    layerMode ||
    recovered ||
    !ready ||
    busy ||
    importing ||
    !loaded ||
    !!stroke ||
    (!guided() && !$('prompt').value.trim());
  $('action').textContent = t(
    whole
      ? result
        ? 'Edit whole photo again'
        : 'Edit whole photo'
      : result
        ? 'Generate again'
        : 'Generate edit',
  );
  $('tip').classList.toggle('whole', whole);
  $('scopeHint').textContent = t(
    !loaded
      ? 'Paint an area or leave the mask empty to edit the whole photo.'
      : whole
        ? 'No mask. The whole photo can change. Paint to limit the edit.'
        : 'Only the painted area will change.',
  );
  $('undo').disabled = locked || !edits.length;
  $('redo').disabled = locked || !future.length;
  $('clear').disabled = busy || (!result && !edits.length);
  $('clear').textContent = t(result ? 'Discard' : 'Clear');
  $('apply').disabled = $('match').disabled = busy;
  if (!result) latest = null;
  $('loading').hidden = !busy;
  $('background').hidden = !job?.id || job.finishing;
  $('cancel').hidden = !job?.id || job.finishing;
  $('cancel').disabled = !!job?.cancelling;
  $('before').classList.toggle('selected', showBefore);
  $('after').classList.toggle('selected', !showBefore);
  for (const id of ['size', 'brush', 'eraser']) $(id).disabled = locked;
  provider.disabled = busy;
  $('settingsButton').disabled = busy || importing || $('account').disabled;
  $('prompt').disabled = busy;
  edgeControls();
  const slider = $(result || layerMode ? 'edgeSize' : 'size');
  if (slider.nextElementSibling !== $('penOptions')) slider.after($('penOptions'));
  $('touchHint').textContent = t(
    $('finger').checked
      ? 'Use two fingers to pan and zoom.'
      : 'Draw with Apple Pencil. Drag with a finger to pan or pinch to zoom.',
  );
  screen.style.cursor = space || (locked && !(edgeTool && canRefine())) ? 'grab' : 'crosshair';
}
function render() {
  if (!loaded) return;
  const w = stage.clientWidth,
    h = stage.clientHeight,
    dpr = devicePixelRatio;
  if (screen.width !== Math.round(w * dpr) || screen.height !== Math.round(h * dpr)) {
    screen.width = Math.round(w * dpr);
    screen.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  scale = zoom * Math.min((w - 30) / base.width, (h - 30) / base.height);
  const W = base.width * scale,
    H = base.height * scale;
  const clamp = (v, limit) => Math.min(Math.max(0, limit), Math.max(-Math.max(0, limit), v));
  cx = clamp(cx, (W - w) / 2 + 20);
  cy = clamp(cy, (H - h) / 2 + 20);
  ox = (w - W) / 2 + cx;
  oy = (h - H) / 2 + cy;
  ctx.imageSmoothingEnabled = scale < 3;
  const display = showBefore ? (layerMode ? originalPhoto : base) : result || base;
  ctx.drawImage(display, ox, oy, W, H);
  if (!result && !layerMode) {
    ctx.globalAlpha = 0.54;
    ctx.drawImage(mask, ox, oy, W, H);
    ctx.globalAlpha = 1;
  }
  const refining = edgeTool && canRefine();
  if (pointer && !space && !job && (refining || (!result && !layerMode))) {
    const radius =
      pointer.radius != null
        ? pointer.radius * scale
        : (Number($(refining ? 'edgeSize' : 'size').value) * scale) / 2;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, radius, 0, Math.PI * 2);
    if (refining) {
      ctx.moveTo(pointer.x + radius * 0.55, pointer.y);
      ctx.arc(pointer.x, pointer.y, radius * 0.55, 0, Math.PI * 2);
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#17171799';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = (refining ? edgeTool === 'eraseEdge' : erase) ? '#fff' : '#ff9379';
    ctx.stroke();
  }
  const label = zoom === 1 ? t('Fit') : Math.round(scale * 100) + '%';
  if ($('fit').textContent !== label) $('fit').textContent = label;
}
new ResizeObserver(render).observe(stage);
// Anchor the image to the initial midpoint. Fingers report their moves
// separately, so clamping an intermediate frame must not shift the anchor.
function startGesture(from) {
  const startZoom = zoom;
  const x = cx + stage.clientWidth / 2 - from.x;
  const y = cy + stage.clientHeight / 2 - from.y;
  return (to) => {
    if (stroke || edgeStroke) return;
    zoom = Math.max(1, Math.min(50, (startZoom * to.span) / from.span));
    cx = zoom === 1 ? 0 : (x * zoom) / startZoom + to.x - stage.clientWidth / 2;
    cy = zoom === 1 ? 0 : (y * zoom) / startZoom + to.y - stage.clientHeight / 2;
    render();
  };
}
function magnify(f, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
  startGesture({ x, y, span: 1 })({ x, y, span: f });
}
$('plus').onclick = () => magnify(1.35);
$('minus').onclick = () => magnify(1 / 1.35);
$('fit').onclick = () => magnify(1 / zoom);
screen.onwheel = (e) => {
  e.preventDefault();
  magnify(Math.exp(-e.deltaY * (e.ctrlKey ? 0.02 : 0.002)), e.offsetX, e.offsetY);
};
function tool(b) {
  if (job || result || layerMode) return;
  erase = b;
  for (const id of ['brush', 'eraser']) {
    const on = erase === (id === 'eraser');
    $(id).classList.toggle('selected', on);
    $(id).setAttribute('aria-pressed', String(on));
  }
  render();
}
$('brush').onclick = () => tool(false);
$('eraser').onclick = () => tool(true);
$('size').oninput = () => {
  $('px').textContent = $('size').value + ' px';
  render();
};

function paint(s, i) {
  const [x, y, r] = s.points[i];
  const [ax, ay, ar] = s.points[i - 1] ?? s.points[i];
  maskCtx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
  maskCtx.fillStyle = maskCtx.strokeStyle = '#ff4337';
  maskCtx.beginPath();
  if (i && ar === r) {
    maskCtx.lineWidth = r * 2;
    maskCtx.lineCap = 'round';
    maskCtx.moveTo(ax, ay);
    maskCtx.lineTo(x, y);
    maskCtx.stroke();
    return;
  }
  // Join the two round tips along their common tangents, including fast
  // changes in pressure where one disk contains the other.
  const distance = Math.hypot(x - ax, y - ay);
  if (distance <= Math.abs(ar - r)) {
    if (ar > r) return;
    maskCtx.arc(x, y, r, 0, Math.PI * 2);
  } else {
    const angle = Math.atan2(y - ay, x - ax);
    const spread = Math.acos((ar - r) / distance);
    maskCtx.arc(ax, ay, ar, angle + spread, angle - spread);
    maskCtx.arc(x, y, r, angle - spread, angle + spread);
  }
  maskCtx.fill();
}
// An eraser can remove the last selected pixel without removing the brush
// stroke from history. Scan only the area the brush could have reached.
function selectedPixels() {
  let left = mask.width,
    top = mask.height,
    right = 0,
    bottom = 0;
  for (const { points, erase } of edits) {
    if (erase) continue;
    for (const [x, y, r] of points) {
      left = Math.min(left, Math.floor(x - r));
      top = Math.min(top, Math.floor(y - r));
      right = Math.max(right, Math.ceil(x + r));
      bottom = Math.max(bottom, Math.ceil(y + r));
    }
  }
  left = Math.max(left, 0);
  const width = Math.min(right, mask.width) - left;
  if (width <= 0) return false;
  bottom = Math.min(bottom, mask.height);
  for (let y = Math.max(top, 0); y < bottom; y += 128) {
    const { data } = maskCtx.getImageData(left, y, width, Math.min(128, bottom - y));
    for (let i = 3; i < data.length; i += 4) if (data[i] >= 128) return true;
  }
  return false;
}
function replay() {
  maskCtx.clearRect(0, 0, mask.width, mask.height);
  for (const s of edits) for (let i = 0; i < s.points.length; i++) paint(s, i);
  hasMask = selectedPixels();
  render();
  controls();
}
const toolbars = document.querySelectorAll('header, aside, footer, #views');
const finger = $('finger'),
  pressure = $('pressure');
$('penOptions').hidden = !navigator.maxTouchPoints && !matchMedia('(any-pointer: coarse)').matches;
for (const input of [finger, pressure]) {
  const key = 'inpaint-' + input.id;
  input.checked = localStorage.getItem(key) !== 'false';
  input.onchange = () => {
    localStorage.setItem(key, String(input.checked));
    controls();
  };
}
document.addEventListener(
  'pointerdown',
  function detectPen(e) {
    if (e.pointerType !== 'pen' || e.target.closest('#penOptions')) return;
    document.removeEventListener('pointerdown', detectPen, true);
    $('penOptions').hidden = false;
    if (localStorage.getItem('inpaint-finger') === null) {
      finger.checked = false;
      finger.onchange();
    }
  },
  true,
);

bindCanvas(screen, {
  finger,
  pressure,
  begin() {
    if (space || job || importing) return false;
    if (edgeTool && canRefine()) {
      edgeStroke = {
        points: [],
        radius: Number($('edgeSize').value) / 2,
        erase: edgeTool === 'eraseEdge',
      };
    } else if (!result && !layerMode) {
      stroke = { points: [], radius: Number($('size').value) / 2, erase };
    } else return false;
    // A second contact must not switch layers or tools under an active stroke.
    for (const bar of toolbars) bar.inert = true;
    $('generate').disabled = true;
    return true;
  },
  draw(samples) {
    if (edgeStroke) addEdgePoints(samples);
    else
      for (const { x, y, factor } of samples) {
        stroke.points.push([
          (x - ox) / scale,
          (y - oy) / scale,
          Math.min(stroke.radius, Math.max(1, stroke.radius * factor)),
        ]);
        paint(stroke, stroke.points.length - 1);
      }
    pointer = { ...samples.at(-1), radius: (stroke ?? edgeStroke).points.at(-1)[2] };
    render();
  },
  finish(cancelled) {
    for (const bar of toolbars) bar.inert = false;
    pointer = null;
    if (edgeStroke) finishEdge(cancelled);
    else {
      const path = stroke;
      stroke = null;
      if (cancelled) return replay();
      edits.push(path);
      if (!hasMask || path.erase) hasMask = selectedPixels();
      future = [];
    }
    render();
    controls();
  },
  hover(point) {
    if (!point && !pointer) return;
    pointer = point;
    render();
  },
  startGesture,
});
$('undo').onclick = () => {
  future.push(edits.pop());
  replay();
};
$('redo').onclick = () => {
  edits.push(future.pop());
  replay();
};
$('clear').onclick = () => {
  if (result) {
    result = null;
    showBefore = false;
  } else {
    edits = [];
    future = [];
  }
  message();
  replay();
};
$('before').onclick = () => {
  showBefore = true;
  controls();
  render();
};
$('after').onclick = () => {
  showBefore = false;
  controls();
  render();
};
// Stack snapshots share their cropped painters and thumbnails. The only
// full-size backup is the original photo, created on the first Keep.
let originalPhoto = null;
let layers = [],
  historyBack = [],
  historyForward = [];
let selected = null,
  nextLayer = 1,
  layerMode = false,
  savedStack = layers;

function thumbnail(source, box) {
  const { x, y, w, h } = box;
  const side = Math.min(w, h);
  const thumb = canvas(88, 88);
  thumb
    .getContext('2d')
    .drawImage(source, x + (w - side) / 2, y + (h - side) / 2, side, side, 0, 0, 88, 88);
  return thumb.toDataURL();
}
function resetLayers() {
  originalPhoto = null;
  layers = [];
  historyBack = [];
  historyForward = [];
  selected = null;
  nextLayer = 1;
  savedStack = layers;
  layerMode = false;
  $('layerList').replaceChildren();
  $('layerName').value = $('layerPrompt').textContent = '';
  $('originalThumb').src = thumbnail(base, { x: 0, y: 0, w: base.width, h: base.height });
}
function activeLayer() {
  return layers.find((layer) => layer.id === selected);
}
// During slider drags, redraw just the edited region. Other layers may
// overlap it, but must not be applied twice outside the region.
function recompose(stack, region = { x: 0, y: 0, w: base.width, h: base.height }) {
  const g = base.getContext('2d');
  const { x: left, y: top, w: width, h: height } = region;
  g.clearRect(left, top, width, height);
  g.drawImage(originalPhoto, left, top, width, height, left, top, width, height);
  for (const layer of stack) {
    if (!layer.visible || !layer.opacity) continue;
    const { x, y, w, h } = layer.box;
    const u = Math.max(0, left - x),
      v = Math.max(0, top - y);
    const dw = Math.min(w, left + width - x) - u,
      dh = Math.min(h, top + height - y) - v;
    if (dw <= 0 || dh <= 0) continue;
    const crop = g.getImageData(x + u, y + v, dw, dh);
    layer.composite(
      crop.data,
      layer.feather,
      layer.inset,
      layer.match,
      layer.opacity / 100,
      layer.strokes,
      { x: u, y: v, w: dw, h: dh },
    );
    g.putImageData(crop, x + u, y + v);
  }
}
function setStack(state) {
  layers = state.layers;
  selected = state.selected;
  showBefore = false;
  recompose(layers);
  refreshLayers();
  controls();
  render();
}
function changeStack(next, id = selected) {
  historyBack.push({ layers, selected });
  if (historyBack.length > 50) historyBack.shift();
  historyForward = [];
  setStack({ layers: next, selected: id });
}
function stepHistory(from, to) {
  if (!from.length || result || job || importing || stroke || edgeStroke) return;
  to.push({ layers, selected });
  setStack(from.pop());
}
$('historyUndo').onclick = () => stepHistory(historyBack, historyForward);
$('historyRedo').onclick = () => stepHistory(historyForward, historyBack);

function layerLabel(layer) {
  return (
    layer.name ||
    layer.roles
      .map(({ number, role }) => t('Reference {n}', number) + ' · ' + t(role))
      .join(', ') ||
    t(layer.source) + ' ' + layer.id
  );
}
function keepLayer() {
  if (!originalPhoto) {
    originalPhoto = canvas(base.width, base.height);
    originalPhoto.getContext('2d').drawImage(base, 0, 0);
  }
  const { blend, box, recommended, prompt, source } = latest;
  const id = nextLayer++;
  const layer = {
    id,
    name: prompt.slice(0, 80),
    roles: latest.roles,
    prompt,
    source,
    box,
    recommended,
    whole: !!blend.whole,
    depth: blend.depth,
    composite: blend.composite,
    strokes: latest.strokes,
    thumb: thumbnail(result, box),
    visible: true,
    opacity: 100,
    ...blendSettings(),
  };
  result = null;
  edits = [];
  future = [];
  $('prompt').value = '';
  changeStack([...layers, layer], layer.id);
  if (saved) savedStack = layers;
  tool(false);
  replay();
}
$('apply').onclick = keepLayer;

function selectMode(mode) {
  edgeTool = null;
  layerMode = mode;
  showBefore = false;
  if (mode) refreshLayers();
  controls();
  render();
}
$('layersMode').onclick = () => selectMode(true);
$('editMode').onclick = () => selectMode(false);

function refreshLayers() {
  const current = activeLayer();
  $('layersEmpty').hidden = !!layers.length;
  $('layerSettings').hidden = !current;
  $('historyUndo').disabled = !historyBack.length;
  $('historyRedo').disabled = !historyForward.length;
  if (!layerMode) return;
  $('layerList').replaceChildren(
    ...layers.toReversed().map((layer) => {
      const row = $('layerRow').content.firstElementChild.cloneNode(true);
      row.classList.toggle('active', layer === current);
      row.classList.toggle('muted', !layer.visible);
      const eye = row.querySelector('.visibility');
      eye.title = t(layer.visible ? 'Hide {n}' : 'Show {n}', layerLabel(layer));
      eye.setAttribute('aria-label', eye.title);
      eye.onclick = () => updateLayer(layer, { visible: !layer.visible });
      const button = row.querySelector('.selectLayer');
      button.setAttribute('aria-pressed', String(layer === current));
      button.title = layerLabel(layer);
      button.onclick = () => {
        selected = layer.id;
        refreshLayers();
        controls();
      };
      row.querySelector('img').src = layer.thumb;
      row.querySelector('strong').textContent = layerLabel(layer);
      row.querySelector('small').textContent =
        t(layer.source) + ' · ' + (layer.visible ? layer.opacity + '%' : t('Hidden'));
      return row;
    }),
  );
  if (!current) return;
  $('layerName').value = layerLabel(current);
  $('layerPrompt').textContent = current.prompt;
  $('layerPrompt').hidden = !current.prompt || layerLabel(current) === current.prompt;
  $('layerUp').disabled = current === layers.at(-1);
  $('layerDown').disabled = current === layers[0];
  $('opacity').value = current.opacity;
  $('opacityValue').textContent = current.opacity + '%';
  setBlendLimits(current.depth);
  $('feather').value = current.feather;
  $('inset').value = current.inset;
  $('match').checked = current.match;
  blendLabels();
  $('blendHelp').textContent = t(
    current.visible
      ? 'These adjustments affect only the selected layer.'
      : 'Show this layer to see your adjustments.',
  );
}

function updateLayer(layer, changes, previewOnly = false) {
  const next = layers.map((item) => (item === layer ? { ...item, ...changes } : item));
  if (!previewOnly) return changeStack(next, layer.id);
  showBefore = false;
  recompose(next, layer.box);
  controls();
  render();
}
function moveLayer(direction) {
  const next = layers.slice();
  const i = layers.indexOf(activeLayer());
  next.splice(i + direction, 0, ...next.splice(i, 1));
  changeStack(next);
}
$('layerUp').onclick = () => moveLayer(1);
$('layerDown').onclick = () => moveLayer(-1);
$('layerDelete').onclick = () => {
  const index = layers.indexOf(activeLayer());
  const next = layers.filter((layer) => layer.id !== selected);
  changeStack(next, (next[index] ?? next.at(-1))?.id ?? null);
};
$('layerName').onchange = (e) => {
  const layer = activeLayer();
  if (!layer) return;
  const name = e.target.value.trim() || layerLabel(layer);
  e.target.value = name;
  if (name !== layerLabel(layer)) updateLayer(layer, { name });
};
function adjustLayer(e) {
  const opacity = Number($('opacity').value);
  $('opacityValue').textContent = opacity + '%';
  blendLabels();
  updateLayer(activeLayer(), { ...blendSettings(), opacity }, e?.type === 'input');
}
$('opacity').oninput = $('opacity').onchange = adjustLayer;
$('prompt').oninput = controls;
function unsaved() {
  return result ? !saved : layers !== savedStack;
}
window.onbeforeunload = (e) => {
  if (unsaved() || (job && !job.id)) {
    e.preventDefault();
    e.returnValue = true;
  }
};
function setPhoto(photo, fileName, input) {
  const { width: w, height: h } = photo;
  if (loaded || input) {
    references = (input?.references ?? []).map((ref) => {
      const { role, instruction } = ref;
      const overrides = new Map();
      if (instruction && ![presets[role].en, presets[role].zh].includes(instruction))
        overrides.set(role, instruction);
      return { ...ref, name: t('Reference {n}', ref.number), overrides };
    });
    displayReferences();
  }
  for (const c of [base, mask]) {
    c.width = w;
    c.height = h;
  }
  base.getContext('2d').drawImage(photo, 0, 0);
  filename = fileName;
  $('empty').hidden = true;
  screen.hidden = $('zoom').hidden = false;
  stage.classList.add('loaded');
  $('filename').textContent = filename + '  ·  ' + w + ' × ' + h;
  $('size').max = Math.max(100, Math.round(Math.max(w, h) * 0.6));
  $('size').value = Math.max(3, Math.round(Math.max(w, h) / 22));
  $('size').oninput();
  $('edgeSize').value = Math.max(20, Math.round(Math.max(w, h) / 20));
  loaded = true;
  zoom = 1;
  cx = cy = 0;
  edits = input?.strokes ?? [];
  future = [];
  resetLayers();
  saved = showBefore = false;
  result = null;
  $('prompt').value = input?.prompt ?? '';
  message();
  tool(false);
  replay();
}
async function openPhoto(file) {
  if (!file || job || importing || stroke || edgeStroke) return;
  if (unsaved() && !confirm(t('Open another photo and discard unsaved edits?'))) return;
  importing = true;
  controls();
  try {
    const photo = await readPhoto(file);
    try {
      setPhoto(photo, file.name);
    } finally {
      photo.close();
    }
  } catch (e) {
    message(e.message);
  } finally {
    importing = false;
    controls();
  }
}
$('choose').onclick = $('open').onclick = () => $('file').click();
$('file').onchange = (e) => {
  openPhoto(e.target.files[0]);
  e.target.value = '';
};
function clearDrop() {
  stage.classList.remove('over');
  $('references').classList.remove('over');
}
window.ondragover = (e) => {
  e.preventDefault();
  if (document.querySelector('dialog[open]')) return;
  const toReference = $('references').contains(e.target);
  stage.classList.toggle('over', !toReference);
  $('references').classList.toggle('over', toReference);
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) clearDrop();
};
window.ondrop = (e) => {
  e.preventDefault();
  clearDrop();
  if (document.querySelector('dialog[open]')) return;
  if ($('references').contains(e.target)) addReferences(Array.from(e.dataTransfer.files));
  else openPhoto(e.dataTransfer.files[0]);
};

function crop(c, { x, y, w, h }, whole = false) {
  const k = Math.min(1, 2048 / Math.max(w, h));
  const out = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const g = out.getContext('2d');
  if (c === mask) {
    g.fillStyle = whole ? 'white' : 'black';
    g.fillRect(0, 0, out.width, out.height);
    if (whole) return out.toDataURL('image/png').split(',')[1];
  }
  g.drawImage(c, x, y, w, h, 0, 0, out.width, out.height);
  if (c === mask) {
    const data = g.getImageData(0, 0, out.width, out.height);
    for (let i = 0; i < data.data.length; i += 4) {
      data.data[i] = data.data[i + 1] = data.data[i + 2] = data.data[i] >= 128 ? 255 : 0;
    }
    g.putImageData(data, 0, 0);
  }
  return out.toDataURL('image/png').split(',')[1];
}
function blendSettings() {
  return {
    feather: Number($('feather').value),
    inset: Number($('inset').value),
    match: $('match').checked,
  };
}
function blendLabels() {
  const feather = Number($('feather').value),
    inset = Number($('inset').value);
  $('featherPx').textContent = feather + ' px';
  $('insetPx').textContent = inset + ' px';
}
function paintBlend(e) {
  if (layerMode) return adjustLayer(e);
  if (!latest || !result) return;
  const { box, blend } = latest;
  blendLabels();
  const { feather, inset, match } = blendSettings();
  const pixels = blend.paint(feather, inset, match, latest.strokes);
  result.getContext('2d').putImageData(new ImageData(pixels, box.w, box.h), box.x, box.y);
  showBefore = saved = false;
  controls();
  render();
}
function autoBlend() {
  const target = layerMode ? activeLayer() : latest;
  if (!target) return;
  $('feather').value = target.recommended;
  $('inset').value = 0;
  $('match').checked = true;
  paintBlend();
}
$('autoBlend').onclick = autoBlend;
$('match').onchange = paintBlend;
$('feather').oninput = $('inset').oninput = paintBlend;

$('feather').onchange = $('inset').onchange = (e) => {
  if (layerMode) adjustLayer(e);
};
function setBlendLimits(depth) {
  $('feather').max = Math.max(1, Math.min(192, Math.floor(depth)));
  $('inset').max = Math.min(128, Math.floor(depth * 0.75));
}
function preview(out, box, selection, recovered = false) {
  const { x, y, w, h } = box;
  const patch = out.getContext('2d').getImageData(x, y, w, h).data;
  const blend = selection
    ? prepareBlend(base.getContext('2d').getImageData(x, y, w, h).data, patch, selection, w)
    : wholePhotoBlend(patch, w);
  const portrait = recovered || references.some((r) => r.role === 'face');
  const recommended = Math.min(
    portrait ? 96 : 12,
    Math.round(blend.depth * (portrait ? 0.32 : 0.035)),
  );
  const prompt = recovered ? '' : $('prompt').value.trim();
  const roles =
    recovered || prompt
      ? []
      : references.map(({ number, role }) => ({
          number,
          role: presets[role].label,
        }));
  const source = recovered ? 'Saved PNG' : providerInfo[provider.value].source;
  edgeTool = null;
  latest = { blend, box, recovered, recommended, prompt, roles, source, strokes: [], redo: [] };
  result = out;
  setBlendLimits(blend.depth);
  previewHint();
  autoBlend();
}

function previewHint() {
  const { recovered } = latest;
  $('blendHelp').textContent = t(
    recovered
      ? 'Blending the differences between the two photos locally. No images are uploaded.'
      : 'Feather softens the edge. Inset brings back the original along the border. Both stay inside the mask.',
  );
}

function merge(patch, box, whole) {
  try {
    const { x, y, w, h } = box;
    const out = canvas(base.width, base.height);
    const g = out.getContext('2d', { willReadFrequently: true });
    g.drawImage(base, 0, 0);
    g.drawImage(patch, x, y, w, h);
    preview(out, box, whole ? null : maskCtx.getImageData(x, y, w, h).data);
  } finally {
    patch.close();
  }
}

// A PNG from an older Inpaint session has no saved brush strokes. Infer
// the editable pixels from an exact comparison against the same original.
function differenceMask(edited) {
  const a = base.getContext('2d'),
    b = edited.getContext('2d');
  const { width, height } = base;
  let x0 = width,
    x1 = -1,
    y0 = height,
    y1 = -1,
    count = 0;
  const changed = new Uint8Array(width * height);
  for (let row = 0; row < height; row += 128) {
    const rows = Math.min(height - row, 128);
    const left = new Uint32Array(a.getImageData(0, row, width, rows).data.buffer);
    const right = new Uint32Array(b.getImageData(0, row, width, rows).data.buffer);
    for (let i = 0; i < left.length; i++) {
      if (left[i] === right[i]) continue;
      const x = i % width,
        y = row + Math.floor(i / width);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      count++;
      changed[row * width + i] = 255;
    }
  }
  if (!count)
    throw Error('No differences found. Open the original first, then select the saved edit.');
  if (count > width * height * 0.9)
    throw Error(
      'Nearly every pixel differs. Use the same original and the unmodified Inpaint PNG.',
    );
  const x = Math.max(0, x0 - 1),
    y = Math.max(0, y0 - 1);
  const w = Math.min(width, x1 + 2) - x,
    h = Math.min(height, y1 + 2) - y;
  const selection = new Uint8Array(w * h * 4);
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) selection[(v * w + u) * 4 + 3] = changed[(y + v) * width + x + u];
  return { box: { x, y, w, h }, selection };
}
$('recover').onclick = () => $('previous').click();
$('previous').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || job || importing || result || !loaded) return;
  importing = true;
  controls();
  let photo;
  try {
    if (file.type !== 'image/png') throw Error('Select the PNG exported by Inpaint.');
    photo = await readPhoto(file);
    if (photo.width !== base.width || photo.height !== base.height)
      throw Error('The edited PNG must have the same dimensions as the original.');
    const out = canvas(base.width, base.height);
    out.getContext('2d', { willReadFrequently: true }).drawImage(photo, 0, 0);
    const { box, selection } = differenceMask(out);
    preview(out, box, selection, true);
    message();
  } catch (err) {
    message(err.message);
  } finally {
    photo?.close();
    importing = false;
    controls();
  }
};
function progress(text) {
  $('progress').textContent = t((progressText = text));
}

function releaseEditor() {
  job = null;
  controls();
  render();
  tasks.draw();
}

const asset = async (path) => (await request(path, { signal: AbortSignal.timeout(120000) })).blob();
async function openTask(task) {
  if (job || importing || stroke || edgeStroke) return false;
  if (
    (unsaved() || edits.length || $('prompt').value || references.length) &&
    !confirm(t('Open this task and replace the current photo and edits?'))
  )
    return false;
  const path = '/jobs/' + task.id;
  importing = true;
  controls();
  try {
    const [input, photo, edited] = await Promise.all([
      request(path + '/input', { signal: AbortSignal.timeout(120000) }).then((response) =>
        response.json(),
      ),
      asset(path + '/base'),
      task.status === 'completed' ? asset(path + '/result') : null,
    ]);
    const original = await readPhoto(photo);
    try {
      const patch = edited && (await createImageBitmap(edited));
      if (provider.value !== input.provider) {
        provider.value = input.provider;
        provider.onchange();
      }
      setPhoto(original, input.filename, input);
      if (patch) merge(patch, input.box, input.whole);
    } finally {
      original.close();
    }
    return true;
  } finally {
    importing = false;
    controls();
  }
}

async function followTask(list) {
  if (!job?.id || job.finishing) return;
  if (!list) return progress('Reconnecting…');
  const current = list.find((task) => task.id === job.id);
  if (current?.status === 'queued') return progress('Queued');
  if (current?.status === 'running') return progress(current.progress || 'Running');
  job.finishing = true;
  controls();
  try {
    if (!current) message('Task not found.');
    else if (current.status === 'failed') message(current.error);
    else if (current.status === 'completed') {
      progress('Loading…');
      const patch = await createImageBitmap(await asset('/jobs/' + job.id + '/result'));
      merge(patch, job.box, job.whole);
      if (!document.hidden) tasks.seen(job.id);
    }
  } catch (e) {
    message(e.message);
  } finally {
    releaseEditor();
  }
}

const tasks = setupTasks({
  request,
  local,
  open: openTask,
  update: followTask,
  canOpen: () => !job && !importing,
});

$('generate').onclick = async () => {
  const whole = !hasMask;
  const box = whole
    ? { x: 0, y: 0, w: mask.width, h: mask.height }
    : cropBounds(maskCtx.getImageData(0, 0, mask.width, mask.height).data, mask.width, mask.height);
  if (!box) return message('Paint over the part you want to change first.');
  message();
  job = { box, whole };
  progress('Submitting… Keep this tab open.');
  controls();
  render();
  try {
    // Preserve the full-resolution composite and pressure-sensitive strokes
    // on the Inpaint server. Only the normal crop is sent to the provider.
    const input = {
      provider: provider.value,
      photo: crop(base, box),
      mask: crop(mask, box, whole),
      references: references.map(referenceInput),
      prompt: $('prompt').value,
      strokes: edits,
      filename,
      box,
      whole,
      notify: local && $('taskNotify').checked,
      language: document.documentElement.lang,
    };
    const photo = await new Promise((resolve) => base.toBlob(resolve, 'image/png'));
    if (!photo) throw Error('Could not export this photo.');
    const form = new FormData();
    form.set('edit', JSON.stringify(input));
    form.set('base', photo, 'base.png');
    const task = await (await request('/jobs', { method: 'POST', body: form })).json();
    job.id = task.id;
    progress(task.status === 'queued' ? 'Queued' : 'Running');
    controls();
    tasks.submitted(task);
  } catch (e) {
    message(
      e instanceof TypeError
        ? 'Submission unconfirmed. Check Tasks before trying again.'
        : e.message,
    );
    releaseEditor();
    tasks.refresh();
  }
};
$('background').onclick = () => {
  releaseEditor();
  tasks.notice('Running in background · View tasks');
};
$('cancel').onclick = async () => {
  const target = job;
  target.cancelling = true;
  controls();
  try {
    await tasks.cancel(target.id);
    tasks.refresh();
  } catch (e) {
    target.cancelling = false;
    controls();
    message(e.message);
  }
};
$('save').onclick = () => {
  const exporting = result || base;
  const stack = layers;
  exporting.toBlob((blob) => {
    if (!blob) return message('Could not export this photo.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename.replace(/\.[^.]+$/, '') + '-inpaint.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    if (exporting === result) saved = true;
    else if (exporting === base && layers === stack) savedStack = stack;
  }, 'image/png');
};
window.onkeydown = (e) => {
  if (stroke || edgeStroke || document.querySelector('dialog[open]')) return;
  if (e.target.tagName === 'SELECT' || e.target.id === 'layerName') return;
  if (e.target.tagName === 'TEXTAREA') {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') $('generate').click();
    return;
  }
  if (e.metaKey || e.ctrlKey) {
    const key = e.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      e.preventDefault();
      const redo = key === 'y' || e.shiftKey;
      if (result) {
        $(redo ? 'edgeRedo' : 'edgeUndo').click();
      } else if (layerMode || (!edits.length && !future.length)) {
        $(redo ? 'historyRedo' : 'historyUndo').click();
      } else $(redo ? 'redo' : 'undo').click();
    }
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    space = true;
    controls();
    render();
  }
  if (edgeTool && (e.key === '[' || e.key === ']')) {
    const slider = $('edgeSize');
    slider.value =
      Number(slider.value) + (e.key === ']' ? 1 : -1) * Math.ceil(Number(slider.value) * 0.1);
    slider.oninput();
    return;
  }
  if (layerMode || result) return;
  if (e.key === 'b' || e.key === 'e') tool(e.key === 'e');
  if (e.key === '[' || e.key === ']') {
    $('size').value =
      Number($('size').value) + (e.key === ']' ? 1 : -1) * Math.ceil(Number($('size').value) * 0.1);
    $('size').oninput();
  }
};
window.onkeyup = (e) => {
  if (e.code === 'Space') {
    space = false;
    controls();
    render();
  }
};
window.onblur = () => {
  space = false;
  controls();
};
$('tourButton').onclick = () => startTour();
setupLanguage(() => {
  tasks.language();
  message(errorText);
  $('pairError').textContent = t(pairError);
  $('progress').textContent = t(progressText);
  updateAccount();
  displayReferences();
  if (layerMode) refreshLayers();
  if (latest) previewHint();
  if ($('tour').open) refreshTour();
  render();
});
function firstVisit() {
  if (!loaded && !importing && !document.querySelector('dialog[open]')) startTour(true);
}
// A LAN session may need pairing before the first tour.
const checking = connect();
if (local || location.protocol === 'https:' || headers.authorization) tasks.refresh();
if (local || location.protocol === 'https:') firstVisit();
else checking.then(firstVisit);
