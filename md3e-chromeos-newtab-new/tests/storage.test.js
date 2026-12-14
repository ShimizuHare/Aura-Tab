const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const defaultsSource = fs.readFileSync(path.join(root, 'scripts/settings-defaults.js'), 'utf8');
const workerSource = fs.readFileSync(path.join(root, 'scripts/background.js'), 'utf8');
const clientSource = fs.readFileSync(path.join(root, 'scripts/storage.js'), 'utf8');
const key = 'aura_tab_state_v3';
const pageSender = { id: 'test-extension', url: 'chrome-extension://test-extension/newtab.html' };
const plain = (value) => JSON.parse(JSON.stringify(value));

function makeWorker(initialState) {
  const listeners = [];
  const storageData = initialState === undefined ? {} : { [key]: plain(initialState) };
  const state = { failGet: null, failSet: null, getGate: null, reads: 0, writes: 0 };
  const runtime = {
    id: 'test-extension', lastError: null,
    onMessage: { addListener(listener) { listeners.push(listener); } },
    sendMessage(message, callback = () => {}) {
      for (const listener of listeners) listener(plain(message), { id: 'test-extension', url: 'chrome-extension://test-extension/scripts/background.js' }, () => {});
      setImmediate(callback);
    },
  };
  const chrome = {
    runtime,
    storage: { local: {
      get(_keys, callback) {
        state.reads += 1;
        setImmediate(async () => {
          if (state.getGate) await state.getGate;
          runtime.lastError = state.failGet;
          const result = state.failGet ? {} : { [key]: storageData[key] === undefined ? undefined : plain(storageData[key]) };
          callback(result); runtime.lastError = null;
        });
      },
      set(items, callback) {
        state.writes += 1;
        setImmediate(() => {
          runtime.lastError = state.failSet;
          if (!state.failSet) Object.assign(storageData, plain(items));
          callback(); runtime.lastError = null;
        });
      },
    } },
  };
  const context = vm.createContext({ chrome, structuredClone, URL, console });
  vm.runInContext(defaultsSource, context, { filename: 'settings-defaults.js' });
  vm.runInContext(workerSource, context, { filename: 'background.js' });
  function send(message, sender = pageSender) {
    return new Promise((resolve) => listeners[0](plain(message), sender, resolve));
  }
  return { send, state, storageData, listeners };
}

function loadClient(worker) {
  const messageListeners = [];
  const runtime = {
    id: 'test-extension', lastError: null,
    onMessage: { addListener(listener) { messageListeners.push(listener); } },
    sendMessage(message, callback) {
      worker.send(message, pageSender).then((response) => { if (message.event !== 'committed') callback(response); });
    },
  };
  worker.listeners.push((message, sender) => {
    if (message.event === 'committed') for (const listener of messageListeners) listener(plain(message), sender);
  });
  const context = vm.createContext({ chrome: { runtime, storage: { local: {} } }, structuredClone, console });
  vm.runInContext(defaultsSource, context);
  vm.runInContext(clientSource, context);
  return { context, messageListeners };
}

const workerRequest = (worker, action, payload = {}, sender = pageSender) => worker.send({ type: 'aura-settings', action, ...payload }, sender);
function assertErrorCode(result, code) { assert.equal(result.ok, false); assert.equal(result.error.code, code); }

test('worker serializes independent and same-field updates against latest persisted state', async () => {
  const worker = makeWorker();
  const [first, second] = await Promise.all([
    workerRequest(worker, 'update', { patch: { theme: 'dark' } }),
    workerRequest(worker, 'update', { patch: { language: 'ja' } }),
  ]);
  assert.equal(first.ok, true); assert.equal(second.ok, true);
  assert.equal(second.snapshot._auraRevision, first.snapshot._auraRevision + 1);
  assert.equal(second.snapshot.theme, 'dark'); assert.equal(second.snapshot.language, 'ja');
  const sameField = await Promise.all([
    workerRequest(worker, 'update', { patch: { engine: 'bing' } }),
    workerRequest(worker, 'update', { patch: { engine: 'google' } }),
  ]);
  assert.deepEqual(sameField.map((item) => item.snapshot.engine), ['bing', 'google']);
  assert.equal(worker.storageData[key].engine, 'google'); assert.ok(worker.state.reads >= 4);
});

test('worker rejects disallowed senders and invalid patch shapes', async () => {
  const worker = makeWorker();
  assertErrorCode(await workerRequest(worker, 'update', { patch: { theme: 'dark' } }, { id: 'other', url: pageSender.url }), 'FORBIDDEN');
  assertErrorCode(await workerRequest(worker, 'update', { patch: { theme: 'dark' } }, { ...pageSender, url: 'https://example.test/' }), 'FORBIDDEN');
  assertErrorCode(await workerRequest(worker, 'update', { patch: { links: [] } }), 'INVALID_PATCH');
  assertErrorCode(await workerRequest(worker, 'update', { patch: { constructor: 'bad' } }), 'INVALID_PATCH');
  assertErrorCode(await workerRequest(worker, 'update', { patch: { logoSize: '46' } }), 'INVALID_PATCH');
});

test('worker reports read and write errors and its queue recovers after failed writes', async () => {
  const worker = makeWorker(); worker.state.failGet = { message: 'read denied' };
  assertErrorCode(await workerRequest(worker, 'load'), 'STORAGE_ERROR');
  worker.state.failGet = null; worker.state.failSet = { message: 'quota' };
  assertErrorCode(await workerRequest(worker, 'update', { patch: { theme: 'dark' } }), 'STORAGE_ERROR');
  assert.equal(worker.storageData[key], undefined);
  worker.state.failSet = null;
  const recovered = await workerRequest(worker, 'update', { patch: { theme: 'light' } });
  assert.equal(recovered.ok, true); assert.equal(recovered.snapshot._auraRevision, 1);
});

test('worker merges legacy state, preserves unknown fields, revisions, and restart state', async () => {
  const worker = makeWorker({ theme: 'dark', customLegacy: { value: 7 }, links: [] });
  const loaded = await workerRequest(worker, 'load');
  assert.equal(loaded.ok, true); assert.equal(loaded.snapshot.theme, 'dark');
  assert.equal(loaded.snapshot._auraRevision, 0); assert.equal(loaded.snapshot.engine, 'google');
  const committed = await workerRequest(worker, 'update', { patch: { engine: 'bing' } });
  assert.equal(committed.snapshot._auraRevision, 1); assert.deepEqual(plain(committed.snapshot.customLegacy), { value: 7 });
  const restarted = makeWorker(worker.storageData[key]);
  const afterRestart = await workerRequest(restarted, 'load');
  assert.equal(afterRestart.snapshot._auraRevision, 1); assert.equal(afterRestart.snapshot.engine, 'bing');
  assert.deepEqual(plain(afterRestart.snapshot.customLegacy), { value: 7 });
});

test('link operations cover add/edit/pin/delete and conflict or missing errors', async () => {
  const worker = makeWorker({ links: [{ id: 'x', name: 'Old', url: 'https://old.test', pinned: false }] });
  const original = { id: 'x', name: 'Old', url: 'https://old.test', pinned: false };
  const added = await workerRequest(worker, 'editLink', { operation: { type: 'add', link: { id: 'y', name: 'Y', url: 'https://y.test', pinned: false } } });
  assert.equal(added.ok, true);
  assertErrorCode(await workerRequest(worker, 'editLink', { operation: { type: 'add', link: { id: 'x', name: 'Duplicate', url: 'https://dup.test' } } }), 'LINK_CONFLICT');
  const editedLink = { ...original, name: 'Edited' };
  const edited = await workerRequest(worker, 'editLink', { operation: { type: 'edit', id: 'x', expected: original, link: editedLink } });
  assert.equal(edited.snapshot.links.find((link) => link.id === 'x').name, 'Edited');
  assertErrorCode(await workerRequest(worker, 'editLink', { operation: { type: 'delete', id: 'x', expected: original } }), 'LINK_CONFLICT');
  const pinned = await workerRequest(worker, 'editLink', { operation: { type: 'pin', id: 'x', pinned: true } });
  assert.deepEqual(plain(pinned.snapshot.links.find((link) => link.id === 'x')), { ...editedLink, pinned: true });
  const deleted = await workerRequest(worker, 'editLink', { operation: { type: 'delete', id: 'x', expected: { ...editedLink, pinned: true } } });
  assert.equal(deleted.snapshot.links.some((link) => link.id === 'x'), false);
  assertErrorCode(await workerRequest(worker, 'editLink', { operation: { type: 'pin', id: 'absent', pinned: true } }), 'LINK_MISSING');
});

test('client exposes update/editLink, publishes own commits once, and rejects invalid patches', async () => {
  const worker = makeWorker(); const { context } = loadClient(worker); const api = vm.runInContext('AuraStorage', context);
  assert.equal(typeof api.update, 'function'); assert.equal(typeof api.editLink, 'function');
  const observed = []; const unsubscribe = api.subscribe((snapshot) => observed.push(snapshot._auraRevision));
  const first = await api.update({ theme: 'dark' });
  assert.equal(first.theme, 'dark'); assert.equal(observed.filter((revision) => revision === 1).length, 1);
  unsubscribe(); await assert.rejects(api.update({ links: [] }), { code: 'INVALID_PATCH' });
});

test('client startup load does not replace a newer commit notification', async () => {
  const worker = makeWorker({ _auraRevision: 1, theme: 'light' });
  const { context, messageListeners } = loadClient(worker); const api = vm.runInContext('AuraStorage', context); const seen = [];
  api.subscribe((snapshot) => seen.push(snapshot._auraRevision));
  const pendingLoad = api.load();
  for (const listener of messageListeners) listener({ type: 'aura-settings', event: 'committed', snapshot: { _auraRevision: 2, theme: 'dark' } });
  const snapshot = await pendingLoad;
  assert.equal(snapshot._auraRevision, 2); assert.equal(snapshot.theme, 'dark'); assert.deepEqual(seen, [2]);
});

test('preview fallback serializes updates and rejects storage failures', async () => {
  const values = new Map();
  const context = vm.createContext({
    structuredClone,
    localStorage: {
      getItem(name) { return values.get(name) || null; },
      setItem(name, value) { values.set(name, value); },
    },
  });
  vm.runInContext(defaultsSource, context); vm.runInContext(clientSource, context);
  const api = vm.runInContext('AuraStorage', context);
  const [a, b] = await Promise.all([api.update({ theme: 'dark' }), api.update({ language: 'ja' })]);
  assert.equal(a._auraRevision, 1); assert.equal(b._auraRevision, 2);
  assert.equal(b.theme, 'dark'); assert.equal(b.language, 'ja');
  context.localStorage.setItem = () => { throw new Error('quota'); };
  await assert.rejects(api.update({ engine: 'bing' }), { code: 'STORAGE_ERROR' });
});

test('runtime messaging failure rejects without direct storage fallback', async () => {
  let writes = 0;
  const runtime = { id: 'test-extension', onMessage: { addListener() {} }, sendMessage(_message, callback) {
    runtime.lastError = { message: 'worker unavailable' }; callback(); runtime.lastError = null;
  } };
  const context = vm.createContext({ structuredClone, chrome: { runtime, storage: { local: { set() { writes++; } } } }, localStorage: { setItem() { writes++; } } });
  vm.runInContext(defaultsSource, context); vm.runInContext(clientSource, context);
  await assert.rejects(context.AuraStorage.update({ theme: 'dark' }), { code: 'STORAGE_ERROR' });
  assert.equal(writes, 0);
});

test('concurrent different-link edits merge and same-link edits conflict', async () => {
  const x = { id: 'x', name: 'X', pinned: false, extra: { image: 'data:image/png;base64,abc' } };
  const y = { id: 'y', name: 'Y', pinned: false };
  const worker = makeWorker({ links: [x, y] });
  const edit = (original, name) => workerRequest(worker, 'editLink', { operation: { type: 'edit', id: original.id, expected: original, link: { ...original, name } } });
  const results = await Promise.all([edit(x, 'X2'), edit(y, 'Y2')]);
  assert.ok(results.every((result) => result.ok));
  assert.deepEqual(worker.storageData[key].links.map((link) => link.name), ['X2', 'Y2']);
  const current = worker.storageData[key].links[0];
  const conflicts = await Promise.all([edit(current, 'first'), edit(current, 'second')]);
  assert.equal(conflicts[0].ok, true); assertErrorCode(conflicts[1], 'LINK_CONFLICT');
  assert.deepEqual(worker.storageData[key].links[0].extra, x.extra);
  assertErrorCode(await workerRequest(worker, 'editLink', { operation: { type: 'delete', id: 'missing', expected: y } }), 'LINK_MISSING');
});

test('two pages keep independent preferences after concurrent edits and restart', async () => {
  const worker = makeWorker({ wallpaperUrl: 'data:image/png;base64,AA==', links: [{ id: 'custom', name: 'saved' }] });
  const controller = fs.readFileSync(path.join(root, 'scripts/settings-controller.js'), 'utf8');
  async function page(backend) {
    const { context } = loadClient(backend);
    Object.assign(context, { setTimeout, clearTimeout });
    const settings = vm.runInContext(controller + '\nAuraSettings.create({ storage: AuraStorage });', context);
    const state = await settings.load();
    return { state, settings };
  }
  const [a, b] = await Promise.all([page(worker), page(worker)]);
  assert.equal(a.state.searchSuggestionsEnabled, true);
  assert.equal(b.state.showSeconds, false);
  await Promise.all([a.settings.update({ searchSuggestionsEnabled: false }), b.settings.update({ showSeconds: true })]);
  const restart = await page(makeWorker(worker.storageData[key]));
  for (const { state } of [a, b, restart]) {
    assert.equal(state.searchSuggestionsEnabled, false);
    assert.equal(state.showSeconds, true);
    assert.equal(state.wallpaperUrl, 'data:image/png;base64,AA==');
    assert.deepEqual(plain(state.links), [{ id: 'custom', name: 'saved' }]);
  }
  assert.equal(worker.state.writes, 2);
});
