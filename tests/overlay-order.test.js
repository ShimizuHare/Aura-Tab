const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const app = read('scripts/app.js');
const shelf = read('scripts/info-shelf.js');
const css = read('styles/main.css');
const html = read('newtab.html');

// Check the actual root rules. This does not simulate browser layout or hit testing.
function layer(selector) {
  const rule = css.split('}').find(block => block.split('{')[0].trim().endsWith(selector) && /z-index:/.test(block));
  assert.ok(rule, selector);
  return Number(rule.match(/z-index:\s*(\d+)/)[1]);
}

function order(p, ...ids) {
  const levels = ids.map(id => Number(p.get(id).style.zIndex));
  assert.ok(levels[0] > layer('.launcher-scrim'), 'each open panel must be above the scrim');
  for (let i = 1; i < ids.length; i++) {
    assert.ok(levels[i] > levels[i - 1], `${ids[i]} should cover ${ids[i - 1]}`);
  }
  assert.ok(levels.at(-1) < layer('.chromeos-dock-wrap'));
  assert.ok(layer('.chromeos-dock-wrap') < layer('.md3e-menu'));
  assert.ok(layer('.md3e-menu') < layer('.dialog-scrim'));
}

// Bind real app and shelf event handlers. Only unrelated rendering, storage and time are stubbed.
function page() {
  const nodes = new Map(), timers = new Map(), calendarRenders = [];
  const get = id => {
    if (nodes.has(id)) return nodes.get(id);
    const classes = new Set(), events = {};
    const el = {
      id, value: '', style: {}, hidden: /^(settingsWindow|itemContextMenu|linkDialogScrim|dateFormatMenu|searchSuggestions|\w+Popover)$/.test(id),
      classList: {
        contains: k => classes.has(k), add: k => classes.add(k), remove: k => classes.delete(k),
        toggle: (k, on) => on ? classes.add(k) : classes.delete(k),
      },
      setAttribute(k, v) { this[k] = v; },
      addEventListener(type, fn, capture) { (events[type] ??= []).push({ fn, capture }); },
      fire(type, props = {}) {
        for (const { fn, capture } of events[type] || []) {
          if (props.captureOnly && !capture) continue;
          fn({ target: this, stopPropagation() {}, preventDefault() {}, ...props });
        }
      },
      focus() { document.activeElement = this; this.fire('focusin'); },
      remove() {}, replaceChildren() {},
    };
    nodes.set(id, el);
    return el;
  };
  const document = Object.assign(get('document'), {
    getElementById: get, querySelector: () => null, querySelectorAll: () => [], body: get('body'), documentElement: get('html'),
  });
  const ctx = vm.createContext({
    document, window: { addEventListener() {} }, structuredClone, calendarRenders,
    AuraSettings: { create: () => ({}) }, AuraStorage: {}, AuraI18n: { t: (_, fallback) => fallback },
    setInterval() {}, requestAnimationFrame() {}, clearTimeout: fn => timers.delete(fn),
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
  });
  vm.runInContext(shelf.replace('function init(state) {', `function init(state) {
    updateClockAndDate = () => {};
    renderCalendar = () => calendarRenders.push(stateRef.calShowSolarTerms);`), ctx);
  const boot = 'init().catch(reportSettingsError);';
  assert.ok(app.includes(boot));
  vm.runInContext(app.replace(boot, `
    state = { links: [], wallpaperUrl: 'saved' };
    persistSettings = () => {};
    syncSettingsUI = sync => { if (sync) wallpaperUrlInput.value = state.wallpaperUrl; };
    AuraInfoShelf.init(state);
    bindEvents();`), ctx);
  function click(id) { get(id).focus(); get(id).fire('click'); }
  function bubbleClick(...ids) {
    const path = ids.map(get);
    const target = path[0];
    target.closest = selector => path.find(node => `#${node.id}` === selector) || null;
    document.fire('click', { target, composedPath: () => [...path, document] });
  }
  function tick() {
    for (const [fn] of [...timers].sort((a, b) => a[1] - b[1])) if (timers.delete(fn)) fn();
  }
  function escape() { document.fire('keydown', { key: 'Escape' }); tick(); }
  const launcher = () => click('launcherToggleBtn');
  const visible = () => ['settingsWindow', 'launcherSheet', 'calendarPopover', 'clockPopover', 'mediaPopover'].filter(id =>
    id === 'launcherSheet' ? document.body.classList.contains('is-launcher-open') : !get(id).hidden);
  launcher(); click('settingsBtn');
  return { get, click, tick, escape, launcher, visible, bubbleClick, calendarRenders, focus: () => document.activeElement.id };
}

test('Escape unwinds calendar, launcher and settings in visual order', () => {
  const p = page(); p.launcher(); p.click('datePillBtn');
  assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet', 'calendarPopover']);
  p.escape(); assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet']);
  assert.equal(p.focus(), 'launcherFilterInput');
  p.escape(); assert.deepEqual(p.visible(), ['settingsWindow']);
  assert.equal(p.focus(), 'settingsWindow');
  p.escape(); assert.deepEqual(p.visible(), []);
});

for (const pill of ['datePillBtn', 'clockPillBtn', 'mediaPillBtn']) {
  test(`${pill} closes before settings, and opening the launcher dismisses it`, () => {
    const p = page(); p.click(pill); p.escape();
    assert.deepEqual(p.visible(), ['settingsWindow']);
    p.click(pill); p.launcher();
    assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet']);
    p.click('launcherScrim'); assert.deepEqual(p.visible(), ['settingsWindow']);
  });
}

test('rapid switches never move focus back to a stale launcher filter', () => {
  const p = page(); p.tick();
  assert.equal(p.focus(), 'settingsWindow');
  assert.ok(p.get('launcherSheet').inert);
  p.launcher(); assert.equal(p.get('launcherSheet').inert, false);
  p.click('datePillBtn'); p.tick(); assert.equal(p.focus(), 'datePillBtn');
  p.launcher(); p.bubbleClick('emblem', 'launcherToggleBtn', 'chromeosDock');
  assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet', 'calendarPopover']);
  order(p, 'settingsWindow', 'infoShelfWrap', 'launcherSheet');
  p.launcher(); p.bubbleClick('launcherToggleBtn', 'chromeosDock');
  assert.deepEqual(p.visible(), ['settingsWindow', 'calendarPopover']);
  assert.equal(p.focus(), 'datePillBtn');
  assert.match(html, /<aside[^>]*id="launcherSheet"[^>]*\binert\b/);
});

test('settings title drag and resize preserve both previews and the launcher query', () => {
  const p = page(); p.launcher(); p.click('datePillBtn');
  p.get('launcherFilterInput').value = 'github';
  for (const id of ['settingsTitleBar', 'resizeHandle']) {
    p.get('settingsWindow').fire('pointerdown', { captureOnly: true, target: p.get(id) });
    p.bubbleClick(id, 'settingsWindow'); p.tick();
    assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet', 'calendarPopover']);
    assert.equal(p.get('launcherFilterInput').value, 'github');
    assert.equal(p.get('launcherSheet').inert, false);
  }
  p.escape(); assert.deepEqual(p.visible(), ['launcherSheet', 'calendarPopover']);
  p.escape(); assert.deepEqual(p.visible(), ['launcherSheet']);
  p.click('launcherScrim'); assert.deepEqual(p.visible(), []);
});

test('a calendar setting refreshes the open month and its click is not an outside dismissal', () => {
  const p = page(); p.click('datePillBtn');
  const control = p.get('calSolarTermsSwitch');
  control.checked = true; control.fire('change');
  p.bubbleClick(control.id, 'settingsWindowBody', 'settingsWindow');
  assert.deepEqual(p.visible(), ['settingsWindow', 'calendarPopover']);
  assert.deepEqual(p.calendarRenders, [undefined, true]);
  p.bubbleClick('mainStage'); assert.deepEqual(p.visible(), ['settingsWindow']);
});

test('settings focus keeps the calendar but still dismisses clock and media', () => {
  const p = page();
  for (const pill of ['clockPillBtn', 'mediaPillBtn', 'datePillBtn']) {
    p.click(pill);
    p.get('settingsWindow').fire('focusin', { target: p.get('pageScaleRange') });
    assert.deepEqual(p.visible(), pill === 'datePillBtn' ? ['settingsWindow', 'calendarPopover'] : ['settingsWindow']);
  }
});

test('reactivating settings preserves its URL draft, including keyboard activation', () => {
  const p = page(); const input = p.get('wallpaperUrlInput'); input.value = 'draft';
  p.launcher(); p.click('settingsBtn'); assert.equal(input.value, 'draft');
  p.get('settingsWindow').fire('focusin', { target: input });
  assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet']); assert.equal(input.value, 'draft');
});

test('Escape dismisses shortcut dialogs and menus before the launcher', () => {
  const p = page(); p.launcher();
  for (const id of ['linkDialogScrim', 'itemContextMenu']) {
    p.get(id).hidden = false; p.escape(); assert.equal(p.get(id).hidden, true);
    assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet']);
  }
});

test('Escape closes the settings date dropdown before the window', () => {
  const p = page(); p.click('dateFormatBtn'); p.escape();
  assert.equal(p.get('dateFormatMenu').hidden, true);
  assert.deepEqual(p.visible(), ['settingsWindow']);
});

test('calendar and settings trade places on press without resetting the selected day', () => {
  const p = page(); p.click('datePillBtn');
  order(p, 'settingsWindow', 'infoShelfWrap');
  p.get('settingsWindow').fire('pointerdown', { captureOnly: true, target: p.get('resizeHandle') });
  order(p, 'infoShelfWrap', 'settingsWindow');
  p.get('calendarPopover').fire('pointerdown', { captureOnly: true, target: p.get('calGrid') });
  order(p, 'settingsWindow', 'infoShelfWrap');
  p.get('settingsWindow').fire('focusin');
  order(p, 'infoShelfWrap', 'settingsWindow');
  p.click('datePillBtn'); order(p, 'settingsWindow', 'infoShelfWrap');
  assert.equal(p.calendarRenders.length, 1);
  p.click('datePillBtn'); assert.deepEqual(p.visible(), ['settingsWindow']);
});

test('launcher sheet and Dock button raise an open launcher without clearing the filter', () => {
  const p = page(); p.launcher(); p.get('launcherFilterInput').value = 'github';
  order(p, 'settingsWindow', 'launcherSheet');
  for (let i = 0; i < 50; i++) {
    p.get('settingsWindow').fire('pointerdown', { captureOnly: true, target: p.get('settingsTitleBar') });
    order(p, 'launcherSheet', 'settingsWindow');
    p.get('launcherSheet').fire('pointerdown', { captureOnly: true });
    order(p, 'settingsWindow', 'launcherSheet');
  }
  p.get('settingsWindow').fire('focusin'); p.launcher();
  assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet']);
  assert.equal(p.get('launcherFilterInput').value, 'github');
  order(p, 'settingsWindow', 'launcherSheet');
  p.launcher(); assert.deepEqual(p.visible(), ['settingsWindow']);
});

test('three panels keep their relative order and Escape only dismisses the active panel', () => {
  const p = page(); p.launcher(); p.click('datePillBtn');
  p.get('settingsWindow').fire('pointerdown', { captureOnly: true });
  order(p, 'launcherSheet', 'infoShelfWrap', 'settingsWindow');
  p.get('launcherSheet').fire('focusin'); p.bubbleClick('launcherFilterInput', 'launcherSheet');
  assert.deepEqual(p.visible(), ['settingsWindow', 'launcherSheet', 'calendarPopover']);
  order(p, 'infoShelfWrap', 'settingsWindow', 'launcherSheet');
  p.escape(); assert.deepEqual(p.visible(), ['settingsWindow', 'calendarPopover']);
  assert.equal(p.focus(), 'settingsWindow');
  p.escape(); assert.deepEqual(p.visible(), ['calendarPopover']);
  p.escape(); assert.deepEqual(p.visible(), []);
});
