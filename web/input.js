// Keep one drawing pointer. A pen takes priority over a resting hand, and a
// second finger turns a tentative finger stroke into a navigation gesture.
export function bindCanvas(canvas, { finger, pressure, begin, draw, finish, hover, startGesture }) {
  const contacts = new Map();
  let drawing = false,
    moveView;
  let last, pendingTip;
  let variablePressure = false;

  function position(e, bounds = canvas.getBoundingClientRect()) {
    return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
  }

  function sample(e) {
    const bounds = canvas.getBoundingClientRect();
    const pen = e.pointerType === 'pen';
    const batch = pen && e.type === 'pointermove' && e.getCoalescedEvents?.();
    const points = [];
    for (const event of batch?.length ? batch : [e]) {
      const point = position(event, bounds);
      // Non-pressure pens normally report a constant 0.5. Keep their
      // full slider size, and never use the zero force from lifting the tip.
      const force = event.pressure;
      // Some devices send a zero-pressure contact before the first reading.
      // Carry its position forward to avoid a full-width blot at the start.
      if (pen && pressure.checked && e.type === 'pointerdown' && !force) {
        pendingTip = point;
        continue;
      }
      if (force > 0 && force !== 0.5) variablePressure = true;
      point.factor =
        pen && pressure.checked && variablePressure && force > 0
          ? 0.2 + 0.8 * Math.sqrt(force)
          : (last?.factor ?? 1);
      if (pendingTip) {
        last = { ...pendingTip, factor: point.factor };
        points.push(last);
        pendingTip = null;
      }
      if (last && last.x === point.x && last.y === point.y && last.factor === point.factor)
        continue;
      points.push(point);
      last = point;
    }
    if (points.length) draw(points);
  }

  function stop(cancelled) {
    if (drawing) finish(cancelled);
    drawing = false;
    last = pendingTip = null;
    variablePressure = false;
  }

  function gesture() {
    const [a, b] = contacts.values();
    if (!b) return { ...a, span: 1 };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  canvas.oncontextmenu = (e) => {
    if (contacts.size || e.pointerType === 'pen' || e.pointerType === 'touch') e.preventDefault();
  };
  canvas.onpointerdown = (e) => {
    const type = e.pointerType;
    const active = contacts.values().next().value;
    if (e.button > 1 || (active && active.type !== 'touch')) return;
    if (active && type !== 'pen' && (type !== 'touch' || contacts.size >= 2)) return;
    canvas.setPointerCapture(e.pointerId);
    if (active) {
      stop(true);
      if (type === 'pen') contacts.clear();
    }
    contacts.set(e.pointerId, { type, ...position(e) });
    drawing =
      contacts.size === 1 && e.button === 0 && (type !== 'touch' || finger.checked) && begin();
    if (drawing) sample(e);
    else {
      hover(null);
      moveView = startGesture(gesture());
    }
  };

  canvas.onpointermove = (e) => {
    if (!contacts.has(e.pointerId)) {
      if (!contacts.size && e.pointerType !== 'touch' && !e.buttons) hover(position(e));
      return;
    }
    if (drawing) {
      sample(e);
      return;
    }
    contacts.set(e.pointerId, { type: e.pointerType, ...position(e) });
    moveView(gesture());
  };

  function release(e) {
    if (!contacts.delete(e.pointerId)) return;
    if (drawing && e.type === 'pointerup') sample(e);
    stop(e.type !== 'pointerup');
    if (contacts.size) moveView = startGesture(gesture());
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.onpointerleave = (e) => {
    if (!contacts.size && e.pointerType !== 'touch') hover(null);
  };
  window.addEventListener('blur', () => {
    contacts.clear();
    stop(true);
    hover(null);
  });
}
