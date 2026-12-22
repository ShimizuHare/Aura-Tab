// Sticky Notes by Sakuraba_Haruhi; adapted for the Aura Tab panel stack.
globalThis.AuraNotes = (() => {
  const key = 'aura_tab_sticky_notes_v1';

  function bind({ win, attach, resetWindowExit, exitWindow, setVisible, closeLauncher, restore }) {
    const $ = id => document.getElementById(id);
    const text = $('notesTextarea'), pin = $('notesPinBtn'), status = $('notesStatus');
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'launcher-tile launcher-tile--builtin';
    const iconWrap = document.createElement('div');
    iconWrap.className = 'launcher-tile__icon';
    tile.id = 'notesTile';
    const ic = document.createElement('md-icon');
    ic.textContent = 'sticky_note_2';
    iconWrap.appendChild(ic);
    const label = document.createElement('span');
    label.className = 'launcher-tile__name';
    label.textContent = AuraI18n.t('notesWindowTitle', '便笺');
    tile.append(iconWrap, label);
    let state = read();
    let unsaved = false;

    function read() {
      try {
        const data = JSON.parse(localStorage.getItem(key));
        if (data && typeof data.text === 'string') return data;
      } catch { /* Storage may be disabled. Report a failed write in the window. */ }
      return { text: '', open: false, pinned: false };
    }

    // Only change the fields owned by this action. Moving an older tab's window
    // must never overwrite text edited in another tab.
    function save(change) {
      const next = { ...read(), ...change };
      try {
        localStorage.setItem(key, JSON.stringify(next));
        status.hidden = true;
        unsaved = false;
        Object.assign(state, change);
        return true;
      } catch {
        status.hidden = false;
        status.textContent = AuraI18n.t('notesSaveError');
        if ('text' in change) unsaved = true;
        return false;
      }
    }

    function localize() {
      label.textContent = AuraI18n.t('notesWindowTitle', '便笺');
      pin.title = AuraI18n.t(state.pinned ? 'notesUnpinTitle' : 'notesPinTitle');
      pin.setAttribute('aria-label', pin.title);
      if (!status.hidden) status.textContent = AuraI18n.t('notesSaveError');
    }

    function fit() {
      if (win.hidden) return;
      for (const [prop, size, limit] of [['left','width',innerWidth], ['top','height',innerHeight]]) {
        if (state[prop]) {
          const pos = parseFloat(state[prop]);
          const extent = size === 'width' ? win.offsetWidth : win.offsetHeight;
          if (Number.isFinite(pos)) win.style[prop] = Math.max(8, Math.min(pos, limit - extent - 8)) + 'px';
        }
      }
    }

    function render() {
      if (text.value !== state.text) text.value = state.text;
      text.readOnly = Boolean(state.pinned);
      text.tabIndex = state.pinned ? -1 : 0;
      win.classList.toggle('is-pinned', Boolean(state.pinned));
      pin.classList.toggle('is-pinned', Boolean(state.pinned));
      pin.setAttribute('aria-pressed', String(Boolean(state.pinned)));
      localize();
      setVisible(!state.pinned);
    }

    function open(initial = false) {
      if (!unsaved) state = read();
      for (const prop of ['width','height']) {
        if (/^\d+(?:\.\d+)?px$/.test(state[prop])) win.style[prop] = state[prop];
      }
      resetWindowExit(win);
      win.hidden = false;
      fit();
      render();
      if (!initial) {
        if (!unsaved) save({ open: true });
        (state.pinned ? pin : text).focus({ preventScroll: true });
      }
    }

    const controls = attach({
      win, titleBar: $('notesTitleBar'), body: $('notesWindowBody'),
      resizeHandles: win.querySelectorAll('[data-resize]'),
      closeBtnSelector: '#notesCloseBtn', backBtnSelector: '#notesPinBtn',
      isVisible: () => !win.hidden && !state.pinned, minW: 220, minH: 180,
      onFinish() {
        if (!unsaved) {
          const { left, top, width, height } = win.style;
          save({ left, top, width, height });
        }
      },
    });

    function close(event) {
      if (win.hidden || win.inert || state.pinned) return;
      controls.cancelGesture();
      if (unsaved && !save({ text: text.value })) return;
      save({ open: false });
      exitWindow(win);
      setVisible(false);
      restore(event);
    }

    function activate() {
      if (!state.pinned && !win.hidden && !win.inert) setVisible(true);
    }
    win.addEventListener('pointerdown', activate, true);
    win.addEventListener('focusin', activate);
    $('notesCloseBtn').addEventListener('click', close);
    pin.addEventListener('click', () => {
      if (unsaved && !save({ text: text.value })) return;
      if (!save({ open: true, pinned: !state.pinned })) return;
      render();
      if (!state.pinned) text.focus({ preventScroll: true });
    });
    tile.addEventListener('click', () => { closeLauncher(); open(); });
    text.addEventListener('input', () => {
      if (!text.readOnly) {
        state.text = text.value;
        save({ text: text.value, open: true });
      }
    });
    window.addEventListener('resize', fit);
    let composing = false;
    text.addEventListener('compositionstart', () => { composing = true; });
    text.addEventListener('compositionend', () => { composing = false; });
    window.addEventListener('storage', event => {
      if (event.key !== key || unsaved || composing) return;
      const latest = read();
      // Do not close or move a window in use on a different new tab.
      if (latest.text !== text.value) {
        const { selectionStart, selectionEnd, selectionDirection } = text;
        state.text = text.value = latest.text;
        if (document.activeElement === text) text.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      }
    });
    if (state.open || state.pinned) open(true);

    function filter(query) {
      tile.hidden = !!query && !['notes', '便笺', '便签', '便箋', '便利貼', '付箋', 'メモ',
        label.textContent.toLowerCase()].some(name => name.includes(query));
      return !tile.hidden;
    }
    return { tile, filter, localize, close };
  }

  return { bind };
})();
