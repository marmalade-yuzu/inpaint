import { t } from './language.js';

const $ = (id) => document.getElementById(id);
const dialog = $('tour'),
  card = $('tourCard'),
  spot = $('spotlight');
const sidebar = document.querySelector('aside');

// The tour never cycles modes or triggers an edit. Only include controls
// already on screen, including controls waiting for a photo or sign-in.
function visibleSteps() {
  const steps = [];
  function add(selector, en, zh, description, translation) {
    const targets = [...document.querySelectorAll(selector)].filter(
      (el) => el.getClientRects().length,
    );
    if (targets.length) steps.push({ targets, en, zh, description, translation });
  }
  if (!$('painting').hidden) {
    add(
      '#open',
      'Open a photo',
      '打开照片',
      'Choose a JPEG, PNG or WebP here. You can also drop a photo onto the canvas.',
      '点击这里选择 JPEG、PNG 或 WebP 照片。也可以把照片拖到画布上。',
    );
    add(
      '#painting .tools, #size',
      'Paint the area to change',
      '涂出要修改的区域',
      'Paint in red to limit the edit. Use Eraser to remove marks. Leave the mask empty to edit the whole photo.',
      '只想改局部，就用画笔涂出红色区域。涂多了可以用橡皮擦。留空则编辑整张照片。',
    );
    add(
      '#addReference',
      'Add a reference if you like',
      '按需添加参考图',
      'Add up to three photos. Pick a role like Makeup or Outfit for each one. Use Edit preset to read or change its instructions.',
      '最多添加 3 张参考图。每张可选择一种用途，比如妆容或服装。点“编辑预设”可以查看和修改提示词。',
    );
    add(
      '#prompt',
      'Describe the change',
      '写下你的要求',
      'Try “Remove the bag and fill in the grass.” You can leave this blank if you chose a reference role.',
      '试试“去掉草地上的包，补全草地”。选好参考图用途后，可以不填描述。',
    );
    add(
      '.providerRow, #generate',
      'Choose a service and generate',
      '选择服务商并生成',
      'Choose your provider. Open settings beside it to test the connection. Generating sends the crop or whole photo, mask, prompt and references and uses your quota.',
      '选择服务商，在旁边的设置里测试连接。生成时会发送裁剪区域或整张照片、蒙版、描述和参考图，并消耗你的额度。',
    );
    add(
      '#layersMode',
      'Edit one area at a time',
      '分区域修改',
      'Keep a result as a layer before painting another area. Open Layers to hide or adjust earlier edits.',
      '先把修改保留为图层，再涂下一个区域。打开“图层”可以隐藏或调整之前的修改。',
    );
  } else {
    add(
      '#views',
      'Compare the result',
      '对比效果',
      'Switch between the two views to check what changed. This won’t affect the saved image.',
      '切换两种画面，查看修改效果。切换预览不会影响保存的图片。',
    );
    add(
      '#opacity',
      'Adjust a layer',
      '调整图层',
      'Use the eye to hide a layer. Lower Opacity to show more of the layers underneath.',
      '点眼睛图标隐藏图层。调低不透明度可以看到更多下层内容。',
    );
    add(
      '#feather, #inset',
      'Soften a hard edge',
      '柔化接缝',
      'Increase Feather to soften the edge. Inset brings back a little of the original around the border.',
      '调大羽化，让边缘过渡柔和。调大边缘内缩，可以在边缘露出更多原图。',
    );
    add(
      '#keepEdge, #eraseEdge',
      'Remove a ghost outline',
      '消除重影',
      'If the old outline shows through, brush over it with Keep edit. Erase removes that correction.',
      '如果原来的轮廓露出来，用“保留生成效果”涂掉重影。“擦除”可以撤掉局部调整。',
    );
    add(
      '#apply',
      'Keep this change',
      '保留这次修改',
      'Keep the result as a layer to edit another area. You can still adjust this layer later.',
      '把结果保留为图层，再去修改其他地方。之后还可以单独调整这一层。',
    );
    add(
      '#editMode',
      'Return to the brush',
      '回到画笔',
      'Choose Edit to paint a new area. Your visible layers become the starting point.',
      '点“编辑”继续涂抹。下次修改会使用所有可见图层合成的画面。',
    );
  }
  add(
    '#save',
    'Save your photo',
    '保存照片',
    'Save PNG downloads the visible result as one image. Save before closing the tab. Replay Quick tour after an edit for blending tips.',
    '“保存 PNG”会把当前结果保存为一张图片。关闭标签页前记得保存。生成后再打开引导，可以学习调整边缘。',
  );
  return steps;
}

let steps, index, previousScroll;

// The launcher can choose a different loopback port each time. A host-only
// preference keeps the tour from repeating across restarts on the same PC.
const seen = 'inpaint_tour_seen=1';
export function startTour(firstVisit = false) {
  if (dialog.open || (firstVisit && document.cookie.split(/;\s*/).includes(seen))) return;
  previousScroll = [window.scrollY, sidebar.scrollTop];
  steps = visibleSteps();
  index = 0;
  dialog.showModal();
  refreshTour();
  $('tourNext').focus({ preventScroll: true });
}

export function refreshTour() {
  const step = steps[index];
  const chinese = document.documentElement.lang === 'zh-CN';
  $('tourTitle').textContent = chinese ? step.zh : step.en;
  $('tourText').textContent = chinese ? step.translation : step.description;
  $('tourCount').textContent = index + 1 + ' / ' + steps.length;
  $('tourSteps').replaceChildren(
    ...steps.map((_, i) => {
      const dot = document.createElement('i');
      if (i === index) dot.className = 'current';
      return dot;
    }),
  );
  $('tourBack').hidden = index === 0;
  $('tourNext').textContent = t(index === steps.length - 1 ? 'Finish' : 'Next');
  card.scrollTop = 0;
  position();
}

function position() {
  if (!dialog.open) return;
  const { targets } = steps[index];
  const width = dialog.clientWidth,
    height = dialog.clientHeight;
  const margin = 12,
    gap = 18;
  targets[0].scrollIntoView({ block: 'center', behavior: 'instant' });
  const bounds = targets.map((el) => el.getBoundingClientRect());
  const left = Math.min(...bounds.map((r) => r.left)) - 5;
  const right = Math.max(...bounds.map((r) => r.right)) + 5;
  let top = Math.min(...bounds.map((r) => r.top)) - 5;
  let bottom = Math.max(...bounds.map((r) => r.bottom)) + 5;
  const w = card.offsetWidth;
  const side = left >= w + margin + gap && sidebar.contains(targets[0]);
  // On a narrow screen leave space below the control for the explanation.
  if (
    !side &&
    bottom + gap + card.scrollHeight > height - margin &&
    top < card.scrollHeight + margin + gap
  ) {
    const before = window.scrollY;
    window.scrollBy({ top: top - margin, behavior: 'instant' });
    top -= window.scrollY - before;
    bottom -= window.scrollY - before;
  }
  const above = !side && top > height - bottom;
  const room = side ? height - margin : above ? top - gap : height - bottom - gap;
  card.style.maxHeight = Math.max(90, room - margin) + 'px';
  const h = card.offsetHeight;
  const clamp = (v, max) => Math.max(margin, Math.min(v, max - margin));
  const x = side ? left - gap - w : clamp((left + right - w) / 2, width - w);
  const y = side ? clamp((top + bottom - h) / 2, height - h) : above ? top - gap - h : bottom + gap;
  Object.assign(spot.style, {
    left: left + 'px',
    top: top + 'px',
    width: right - left + 'px',
    height: bottom - top + 'px',
  });
  Object.assign(card.style, { left: x + 'px', top: y + 'px' });
}

function move(delta) {
  if (index + delta < 0) return;
  if (index + delta === steps.length) return finishTour();
  index += delta;
  refreshTour();
}
$('tourNext').onclick = () => move(1);
$('tourBack').onclick = () => move(-1);
$('tourSkip').onclick = finishTour;
dialog.oncancel = (event) => {
  event.preventDefault();
  finishTour();
};
dialog.onkeydown = (e) => {
  if (e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    move(e.key === 'ArrowRight' ? 1 : -1);
  }
};
function finishTour() {
  document.cookie = seen + '; Path=/; Max-Age=31536000; SameSite=Strict';
  dialog.close();
  sidebar.scrollTop = previousScroll[1];
  window.scrollTo({ top: previousScroll[0], behavior: 'instant' });
}
window.addEventListener('resize', position);
