const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../scripts/app.js'), 'utf8');

function extract(name) {
  const start = source.search(new RegExp(`  (?:async )?function ${name}\\(`));
  assert.ok(start >= 0, `${name} exists`);
  const end = source.indexOf('\n  }', start) + 4;
  return source.slice(start, end);
}

function extractBetween(startName, endName) {
  const start = source.indexOf(`  function ${startName}(`) >= 0
    ? source.indexOf(`  function ${startName}(`)
    : source.indexOf(`  async function ${startName}(`);
  assert.ok(start >= 0, `${startName} exists`);
  const end = source.indexOf(`  function ${endName}(`, start);
  assert.ok(end > start, `${endName} follows ${startName}`);
  return source.slice(start, end);
}

test('all application saves submit explicit patches or link operations', () => {
  assert.doesNotMatch(source, /AuraStorage\.save\(/);
  assert.doesNotMatch(source, /state\.links\.(?:push|splice)\(/);
  assert.match(source, /settingsController\.load\(/);
});

test('actively dismissed event handlers ignore a late response', async () => {
  async function runDismissal(eventName) {
    let resolveResponse;
    let rendered = 0;
    const context = vm.createContext({
      AbortController,
      clearTimeout,
      setTimeout,
      suggestTimer: null,
      suggestAbort: null,
      currentSuggestions: ['old'],
      activeSuggestIdx: -1,
      state: { engine: 'google', language: 'zh-CN', searchSuggestionsEnabled: true },
      searchInput: { value: 'ab', addEventListener(name, handler) { this[name] = handler; } },
      searchSuggestions: { hidden: false, replaceChildren() {} },
      searchClearBtn: { hidden: false, addEventListener() {} },
      document: { addEventListener(name, handler) { this[name] = handler; } },
      launcherOpen: false,
      createSuggestionUrl: () => 'https://suggestions.test',
      fetch: () => new Promise(resolve => { resolveResponse = resolve; }),
      renderSuggestions: () => { rendered++; },
    });
    const keydownStart = source.indexOf("    searchInput.addEventListener('keydown'");
    const keydownEnd = source.indexOf("    searchClearBtn.addEventListener", keydownStart);
    const outsideStart = source.indexOf("    document.addEventListener('click'", keydownEnd);
    const outsideEnd = source.indexOf("    launcherToggleBtn.addEventListener", outsideStart);
    assert.ok(keydownStart >= 0 && outsideStart > keydownEnd);
    vm.runInContext([
      extract('hideSuggestions'),
      extract('invalidateSuggestions'),
      extractBetween('fetchSuggestions', 'scheduleSuggestions'),
      source.slice(keydownStart, keydownEnd),
      source.slice(outsideStart, outsideEnd),
    ].join('\n'), context);

    const request = context.fetchSuggestions('ab');
    if (eventName === 'escape') {
      context.searchInput.keydown({ key: 'Escape', stopPropagation() {} });
    } else {
      context.document.click({ target: { closest: () => null } });
    }
    resolveResponse({ ok: true, status: 200, json: async () => ['ab', ['about']] });
    await request;
    assert.equal(rendered, 0, `${eventName} must reject the late response`);
    assert.equal(context.searchSuggestions.hidden, true);
  }
  await runDismissal('escape');
  await runDismissal('outside');
});

test('remote visual settings update without capture prompts or persistence', async () => {
  const calls = [];
  const context = {
    state: { engine: 'bing', language: 'en', musicSpectrum: true, wallpaperUrl: 'new', spectrumOpacity: 50, spectrumRadius: 10 },
    wallpaperUrlInput: { id: 'wallpaperUrlInput', value: 'draft' }, document: { activeElement: null },
    $: (id) => id === 'wallpaperUrlInput' ? context.wallpaperUrlInput : null,
    settingsReady: true,
    applyEngine: () => calls.push('engine'),
    applyAppearance: () => calls.push('appearance'),
    syncSettingsUI: (syncUrl = true) => { calls.push('settings'); if (syncUrl) context.wallpaperUrlInput.value = context.state.wallpaperUrl; },
    renderDock: () => calls.push('dock'), renderLauncher: () => calls.push('launcher'),
    invalidateSuggestions: () => calls.push('invalidate'),
    applyWallpaper: async () => calls.push('wallpaper'),
    AuraSpectrum: { setOptions: () => calls.push('options'), stopCapture: () => calls.push('stop'), startCapture: () => { throw new Error('must not capture automatically'); } },
    AuraInfoShelf: { refresh: () => calls.push('shelf') },
    AuraI18n: { load: async () => calls.push('language') },
    reportSettingsError: () => {},
  };
  vm.createContext(context);
  vm.runInContext(extract('applySettingsChanges'), context);
  await context.applySettingsChanges(['theme', 'engine', 'musicSpectrum', 'links']);
  assert.ok(calls.includes('appearance'));
  assert.ok(calls.includes('engine'));
  assert.ok(calls.includes('dock'));
  assert.ok(calls.includes('invalidate'));
  assert.ok(!calls.includes('stop'));
  assert.equal(context.wallpaperUrlInput.value, 'draft', 'unsubmitted URL survives losing focus');
});

test('theme selection submits only theme, preserving concurrent accent edits', () => {
  const writes = [];
  const el = { classList: { toggle() {} }, dataset: { mode: 'dark' }, addEventListener: (_, fn) => fn() };
  const context = vm.createContext({
    state: { theme: 'auto', seed: 'blue', customAccent: '', monetEnabled: false },
    modePills: [el], seedSwatches: [], rootEl: { setAttribute() {}, style: { setProperty() {} } },
    monetSwitch: {}, AuraMonet: { clearCustom() {} }, persistSettings: (keys) => writes.push([...keys]),
  });
  const start = source.indexOf('    modePills.forEach', source.indexOf('  function bindEvents('));
  vm.runInContext(extract('applyAppearance') + source.slice(start, source.indexOf('    customAccentPicker.addEventListener', start)), context);
  assert.equal(context.state.theme, 'dark');
  assert.deepEqual(writes, [['theme']]);
});

function wallpaperPage(state, options = {}) {
  const writes = [];
  const element = () => ({ classList: { add() {}, remove() {} }, hidden: true, removeAttribute() {} });
  const context = vm.createContext({
    state, writes, wallpaperGeneration: 0, currentWpSrc: '', activeWpSlot: 'A', wpFadeTimer: null,
    wallpaperTypeTabs: [], wpBingPanel: {}, wpAnimePanel: {}, wpCustomPanel: {}, wpSliders: {},
    wpBlurRange: {}, wpDimRange: {}, updateSliderTrack() {}, rootEl: { style: { setProperty() {} } },
    bingWallpaperTitle: {}, bodyEl: element(), wallpaperLayer: element(), wallpaperImgA: element(), wallpaperImgB: element(),
    monetPaletteRow: { replaceChildren() {}, appendChild() {} }, document: { createElement: () => ({ style: {}, addEventListener() {} }) },
    clearTimeout, setTimeout, applyAppearance() {}, persistSettings: keys => writes.push([...keys]), ...options,
  });
  vm.runInContext(['syncWallpaperSliders', 'getActiveWallpaperSrc', 'runMonetExtraction', 'fetchBingDaily', 'fetchAnimeWallpaper', 'applyWallpaper'].map(extract).join('\n'), context);
  return context;
}

test('late Bing result cannot change cache after switching wallpapers', async () => {
  let finish;
  const page = wallpaperPage({ wallpaperType: 'bing' }, { fetch: () => new Promise(resolve => { finish = resolve; }) });
  const first = page.applyWallpaper(false);
  page.state.wallpaperType = 'none';
  await page.applyWallpaper(false);
  finish({ json: async () => ({ images: [{ url: '/old.jpg' }] }) });
  await first;
  assert.deepEqual(page.writes, []);
  assert.equal(page.state.bingWallpaperUrl, undefined);
});

test('remote wallpaper updates do not write provider cache or Monet colors back', async () => {
  const page = wallpaperPage({ wallpaperType: 'bing', monetEnabled: true, customAccent: '', bingWallpaperUrl: 'saved' }, {
    fetch: async () => ({ json: async () => ({ images: [{ url: '/new.jpg' }] }) }),
    AuraMonet: { extractFromImage: async () => ['#abcdef'] },
  });
  await page.applyWallpaper(false, { remote: true });
  assert.deepEqual(page.writes, []);
  assert.equal(page.currentWpSrc, 'saved');
  assert.equal(page.state.customAccent, '');
});

test('an earlier anime download cannot replace the latest refresh', async () => {
  const pending = [];
  const page = wallpaperPage({ wallpaperType: 'anime' }, {
    fetch: () => new Promise(resolve => pending.push(value => resolve({ blob: async () => value }))),
    FileReader: class { readAsDataURL(blob) { this.result = blob; this.onload(); } },
  });
  const first = page.applyWallpaper(false, { force: true });
  const next = page.applyWallpaper(false, { force: true });
  pending[1]('new');
  await next;
  pending[0]('old');
  await first;
  assert.equal(page.state.animeWallpaperUrl, 'new');
  assert.deepEqual(page.writes, [['animeWallpaperUrl']]);
});

test('a newer manual color wins over pending forced extraction', async () => {
  const page = wallpaperPage({ wallpaperType: 'custom', wallpaperUrl: 'x', monetEnabled: true, customAccent: '' }, {
    AuraMonet: { extractFromImage: async () => ['#abcdef'] },
  });
  const task = page.runMonetExtraction(true);
  page.state.customAccent = '#123456';
  await task;
  assert.equal(page.state.customAccent, '#123456');
  assert.deepEqual(page.writes, []);
});

test('reapplying a loading wallpaper does not lose the reveal callback', async () => {
  const page = wallpaperPage({ wallpaperType: 'custom', wallpaperUrl: 'same' });
  await page.applyWallpaper(false);
  await page.applyWallpaper(false);
  page.wallpaperImgB.onload();
  assert.equal(page.activeWpSlot, 'B');
});

test('delete compares the version shown when the menu opened', () => {
  let click, operation;
  const ctx = vm.createContext({
    state: { links: [{ id: 'a', name: 'original' }] }, structuredClone,
    window: { innerWidth: 1000, innerHeight: 600 }, ctxPinIcon: {}, ctxPinLabel: {}, AuraI18n: { t() {} },
    itemContextMenu: { style: {}, addEventListener(_, fn) { click = fn; } },
    commitLink(op) { operation = op; },
  });
  const start = source.indexOf("    itemContextMenu.addEventListener('click'");
  vm.runInContext(extract('openContextMenu') + extract('closeContextMenu') + source.slice(start, source.indexOf('    document.addEventListener', start)), ctx);
  ctx.openContextMenu(0, 0, 'a');
  ctx.state.links = [{ id: 'a', name: 'remote' }];
  click({ target: { closest: () => ({ dataset: { action: 'delete' } }) } });
  assert.equal(operation.expected.name, 'original');
});

test('canceling an unsaved link removes its retry operation', () => {
  const context = vm.createContext({
    linkDialogSession: 0, linkDialogScrim: { hidden: false }, editingId: 'a', editingOriginal: {},
    pendingIconReader: null, iconReadError: { hidden: true },
    failedLinkOperation: { type: 'edit', id: 'a' }, $: () => null,
  });
  vm.runInContext(extract('cancelIconRead') + extract('closeLinkDialog'), context);
  context.closeLinkDialog();
  assert.equal(context.failedLinkOperation, null);
});

test('retry for a failed link submits the current form without retrying unrelated settings', async () => {
  let submits = 0, oldWrites = 0, settingsWrites = 0;
  const elements = {};
  const ctx = vm.createContext({
    settingsReady: true, failedLinkOperation: { type: 'edit', id: 'x' },
    linkForm: { requestSubmit() { submits++; } }, commitLink: async () => { oldWrites++; },
    settingsController: { flush() { settingsWrites++; } }, console: { warn() {} }, AuraI18n: { t() {} },
    $: id => elements[id], document: {
      createElement: () => ({ setAttribute() {}, addEventListener(_, fn) { this.click = fn; }, replaceChildren() {}, appendChild(btn) { this.button = btn; } }),
      body: { appendChild(node) { elements[node.id] = node; } },
    },
  });
  vm.runInContext(extract('reportSettingsError'), ctx);
  ctx.reportSettingsError(new Error('failed'), ctx.failedLinkOperation);
  await Object.values(elements)[0].button.click();
  assert.deepEqual([submits, oldWrites, settingsWrites], [1, 0, 0]);
});

test('stopping spectrum while permission is pending releases a late stream', async () => {
  let approve;
  const audio = { readyState: 'live', stop() { this.readyState = 'ended'; }, addEventListener() {} };
  const ctx = vm.createContext({
    navigator: { mediaDevices: { getDisplayMedia: () => new Promise(resolve => { approve = resolve; }) } },
    window: { addEventListener() {} }, cancelAnimationFrame() {},
    document: { getElementById: () => ({ getContext: () => ({ clearRect() {} }) }) },
  });
  const spectrum = vm.runInContext(fs.readFileSync(path.join(__dirname, '../scripts/spectrum.js'), 'utf8') + '\nAuraSpectrum;', ctx);
  const pending = spectrum.startCapture();
  spectrum.stopCapture();
  approve({ getVideoTracks: () => [], getAudioTracks: () => [audio], getTracks: () => [audio] });
  assert.equal(await pending, false);
  assert.equal(audio.readyState, 'ended');
  assert.equal(spectrum.isActive(), false);
});

test('link conflict requires explicit confirmation of the displayed version, including a third edit', async () => {
  let saved = { id: 'a', name: 'second', url: 'https://second.example' };
  const draft = { id: 'a', name: 'draft', url: 'https://draft.example' };
  const elements = {};
  const ctx = vm.createContext({
    structuredClone, settingsReady: true, editingId: 'a', editingOriginal: { id: 'a', name: 'first' },
    linkDialogSession: 1, failedLinkOperation: null, console: { warn() {} }, AuraI18n: { t: (_, fallback) => fallback },
    settingsController: { receive() {} }, $: id => elements[id], document: {
      createElement: () => ({ setAttribute() {}, addEventListener(_, fn) { this.click = fn; }, replaceChildren(text) { this.text = text; }, appendChild(btn) { this.button = btn; }, remove() {} }),
      body: { appendChild(node) { elements[node.id] = node; } },
    },
    AuraStorage: {
      load: async () => ({ links: [structuredClone(saved)] }),
      editLink: async op => {
        if (op.expected.name !== saved.name) throw Object.assign(new Error(), { code: 'LINK_CONFLICT' });
        saved = op.link;
        return { links: [saved] };
      },
    },
  });
  vm.runInContext(extract('reportSettingsError') + extract('commitLink'), ctx);
  const submit = () => ctx.commitLink({ type: 'edit', id: 'a', expected: structuredClone(ctx.editingOriginal), link: draft });
  ctx.linkForm = { requestSubmit: submit };
  assert.equal(await submit(), false);
  const notice = elements.linkSaveNotice;
  assert.match(notice.text.textContent, /second.example/);
  assert.equal(ctx.editingOriginal.name, 'first');
  saved = { id: 'a', name: 'third', url: 'https://third.example' };
  await notice.button.click();
  assert.equal(saved.name, 'third');
  assert.match(notice.text.textContent, /third.example/);
  assert.equal(draft.name, 'draft');
  await notice.button.click();
  assert.equal(saved.name, 'draft');
});
