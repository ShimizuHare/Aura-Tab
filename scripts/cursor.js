/**
 * Custom Cursor Overlay with Curved-Path Tip-Rotation Physics
 * Uses extracted high-res Light/Dark cursor sprites with exact hotspot alignment.
 */

const AuraCursor = (() => {
  const HOTSPOTS = {
    pointer: [6 / 96, 9 / 96],
    link:    [22 / 96, 9 / 96],
    beam:    [47 / 96, 47 / 96],
    move:    [47 / 96, 47 / 96],
    horz:    [47 / 96, 47 / 96],
    vert:    [47 / 96, 47 / 96],
    dgn1:    [47 / 96, 47 / 96],
    dgn2:    [47 / 96, 47 / 96],
  };

  let stateRef = null;
  let cursorEl = null;
  let imgEl = null;
  let currentType = 'pointer';
  let currentTheme = 'light';
  let visible = false;
  let pressed = false;

  // Physics state
  let posX = -200;
  let posY = -200;
  let prevX = null;
  let prevY = null;
  let prevMoveAngle = null;
  let targetAngle = 0;
  let angle = 0;
  let angularVel = 0;
  let rafId = null;
  let idleTimer = null;

  function resolveTheme() {
    const pref = stateRef?.cursorTheme || 'auto';
    if (pref === 'light' || pref === 'dark') return pref;
    const htmlTheme = document.documentElement.getAttribute('data-theme');
    if (htmlTheme === 'dark') return 'dark';
    if (htmlTheme === 'light') return 'light';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function getSpriteUrl(theme, type) {
    const path = `assets/cursors/${theme}/${type}.png`;
    return typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL(path)
      : path;
  }

  function updateSprite(force = false) {
    if (!cursorEl || !imgEl) return;
    const theme = resolveTheme();
    const size = stateRef?.cursorSize || 32;

    if (force || theme !== currentTheme || imgEl.dataset.type !== currentType) {
      currentTheme = theme;
      imgEl.dataset.type = currentType;
      imgEl.src = getSpriteUrl(theme, currentType);
    }

    const [hx, hy] = HOTSPOTS[currentType] || HOTSPOTS.pointer;
    cursorEl.style.width = `${size}px`;
    cursorEl.style.height = `${size}px`;
    cursorEl.style.marginLeft = `${-(hx * size)}px`;
    cursorEl.style.marginTop = `${-(hy * size)}px`;
    cursorEl.style.transformOrigin = `${hx * 100}% ${hy * 100}%`;
  }

  function detectCursorType(target) {
    if (!target || !(target instanceof Element)) return 'pointer';

    const resizeEl = target.closest('[data-resize]');
    if (resizeEl) {
      const dir = resizeEl.getAttribute('data-resize');
      if (dir === 'n' || dir === 's') return 'vert';
      if (dir === 'e' || dir === 'w') return 'horz';
      if (dir === 'nw' || dir === 'se') return 'dgn1';
      if (dir === 'ne' || dir === 'sw') return 'dgn2';
    }

    if (target.closest('.chromeos-window__titlebar') && !target.closest('#settingsCloseBtn')) {
      return 'move';
    }

    if (target.closest('input[type="text"], input[type="search"], input[type="number"], textarea, [contenteditable="true"]')) {
      return 'beam';
    }

    if (target.closest('a, button, [role="button"], [role="tab"], [role="option"], md-switch, input[type="range"], #accentWheel, select, label[for]')) {
      return 'link';
    }

    return 'pointer';
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function wake() {
    if (visible && cursorEl && rafId === null) rafId = requestAnimationFrame(stepPhysics);
  }

  function stepPhysics() {
    rafId = null;
    if (!cursorEl || !visible) return;

    const motion = stateRef?.a11yReduceMotion ? 1 - (stateRef.a11yReduceMotionLevel ?? 50) / 100 : 1;
    const physicsOn = motion > 0 && stateRef?.cursorPhysics !== false;
    if (physicsOn && currentType === 'pointer') {
      // Damped spring toward targetAngle, while targetAngle decays toward 0
      const stiffness = 0.18;
      const damping = 0.72;
      const force = (targetAngle - angle) * stiffness;
      angularVel = (angularVel + force) * damping;
      angle += angularVel;
      targetAngle *= 0.86;
      if (Math.abs(angle) < 0.05 && Math.abs(angularVel) < 0.05 && Math.abs(targetAngle) < 0.05) {
        angle = 0;
        angularVel = 0;
        targetAngle = 0;
      }
    } else {
      angle += (0 - angle) * 0.25;
      if (Math.abs(angle) < 0.05) angle = 0;
      angularVel = 0;
      targetAngle = 0;
    }

    const scale = pressed ? 0.88 : 1;
    cursorEl.style.transform = `translate3d(${posX}px, ${posY}px, 0) rotate(${(angle * motion).toFixed(2)}deg) scale(${scale})`;
    if (angle !== 0 || angularVel !== 0 || targetAngle !== 0) wake();
  }

  function init(state) {
    stateRef = state;
    cursorEl = document.getElementById('auraCursor');
    imgEl = document.getElementById('auraCursorImg');
    if (!cursorEl || !imgEl) return;

    document.documentElement.classList.add('has-custom-cursor');
    updateSprite(true);

    window.addEventListener('pointermove', (e) => {
      posX = e.clientX;
      posY = e.clientY;

      if (!visible) {
        visible = true;
        cursorEl.hidden = false;
      }

      const nextType = detectCursorType(e.target);
      if (nextType !== currentType) {
        currentType = nextType;
        updateSprite();
      }

      if (stateRef?.cursorPhysics !== false && currentType === 'pointer' && prevX !== null) {
        const dx = posX - prevX;
        const dy = posY - prevY;
        const dist = Math.hypot(dx, dy);
        if (dist > 2.2) {
          const moveAngle = Math.atan2(dy, dx);
          if (prevMoveAngle !== null) {
            const dTheta = normalizeAngle(moveAngle - prevMoveAngle);
            // Curvature impulse: turning along a curve rotates the pointer around its tip
            const impulse = Math.max(-18, Math.min(18, dTheta * Math.min(dist, 24) * 1.35));
            targetAngle = Math.max(-34, Math.min(34, targetAngle + impulse));
          }
          prevMoveAngle = moveAngle;
        }
      }

      wake();
      prevX = posX;
      prevY = posY;

      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        prevMoveAngle = null;
        targetAngle = 0;
        wake();
      }, 90);
    }, { passive: true });

    window.addEventListener('pointerdown', () => { pressed = true; wake(); }, { passive: true });
    window.addEventListener('pointerup', () => { pressed = false; wake(); }, { passive: true });

    document.addEventListener('mouseleave', () => {
      visible = false;
      cancelAnimationFrame(rafId);
      rafId = null;
      clearTimeout(idleTimer);
      pressed = false;
      cursorEl.hidden = true;
      prevX = null;
      prevY = null;
      prevMoveAngle = null;
    });

    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { updateSprite(true); wake(); });
    }

    cancelAnimationFrame(rafId);
    rafId = null;
  }

  function refresh(state) {
    stateRef = state;
    updateSprite(true);
    wake();
  }

  return { init, refresh };
})();
