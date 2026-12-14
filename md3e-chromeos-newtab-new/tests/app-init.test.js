const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the actual application's startup orchestration with controlled UI
// dependencies. Chrome APIs and rendered interactions require extension testing.
const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'app.js'), 'utf8');
const start = source.indexOf('  async function init() {');
const end = source.indexOf('\n  init().catch(reportSettingsError);', start);
assert.ok(start >= 0 && end > start, 'application startup function exists');
const initSource = source.slice(start, end);

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function createStartup({ wallpaper = async () => {}, logo = async () => {} } = {}) {
  const calls = [];
  const warnings = [];
  const record = (name) => () => { calls.push(name); };
  const context = {
    AuraStorage: { load: async () => ({ language: 'zh-CN', engine: 'google' }) },
    settingsController: { load: async () => ({ language: 'zh-CN', engine: 'google' }) },
    settingsReady: false,
    AuraI18n: { load: async () => { calls.push('language'); } },
    loadSvgLogo: logo,
    logoGoogle: {},
    logoBing: {},
    applyEngine: record('engine'),
    applyAppearance: record('appearance'),
    applyWallpaper: wallpaper,
    renderDock: record('dock'),
    renderLauncher: record('launcher'),
    AuraSpectrum: { setOptions: record('spectrum-options') },
    AuraCursor: { init: record('cursor') },
    AuraInfoShelf: { init: record('info-shelf') },
    initWindowDragAndResize: record('window-controls'),
    bindEvents: record('events'),
    bindSliderFlush: record('slider-flush'),
    syncAllSliders: record('sliders'),
    console: { warn: (...args) => warnings.push(args) },
  };
  vm.createContext(context);
  vm.runInContext(`let state;\n${initSource}`, context);
  return { init: context.init, calls, warnings };
}

const essential = ['engine', 'appearance', 'dock', 'launcher', 'info-shelf', 'window-controls', 'events', 'slider-flush', 'sliders'];

async function checkReadyWhilePending(dependency) {
  const gate = deferred();
  const startup = createStartup({ [dependency]: () => gate.promise });
  const done = startup.init();
  try {
    await new Promise((resolve) => setImmediate(resolve));
    for (const name of essential) {
      assert.ok(startup.calls.includes(name), `${name} initializes while ${dependency} is pending`);
    }
  } finally {
    gate.resolve();
    await done;
  }
}

test('initializes essential UI while wallpaper loading is pending', async () => {
  await checkReadyWhilePending('wallpaper');
});

test('initializes essential UI while logo loading is pending', async () => {
  await checkReadyWhilePending('logo');
});

for (const dependency of ['wallpaper', 'logo']) {
  test(`keeps essential UI initialized when ${dependency} loading rejects`, async () => {
    const failure = new Error(`${dependency} failed`);
    const startup = createStartup({ [dependency]: async () => { throw failure; } });
    await startup.init();
    await new Promise((resolve) => setImmediate(resolve));
    for (const name of essential) assert.ok(startup.calls.includes(name), name);
    assert.equal(startup.warnings.length, 1);
    assert.equal(startup.warnings[0][1], failure);
  });
}
