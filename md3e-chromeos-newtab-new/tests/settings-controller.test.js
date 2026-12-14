const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness(initial = { _auraRevision: 0, showSeconds: false, logoSize: 46, links: [] }) {
  const calls = [];
  const errors = [];
  let listener;
  let persisted = structuredClone(initial);
  let fail = false;
  const storage = {
    load: async () => structuredClone(persisted),
    subscribe(fn) { listener = fn; return () => { listener = null; }; },
    async update(patch) {
      calls.push(structuredClone(patch));
      await new Promise((resolve) => setImmediate(resolve));
      if (fail) throw new Error('disk full');
      persisted = { ...persisted, ...patch, _auraRevision: persisted._auraRevision + 1 };
      listener?.(structuredClone(persisted));
      return structuredClone(persisted);
    },
  };
  const context = vm.createContext({ structuredClone, setTimeout, clearTimeout, console });
  const filename = path.join(__dirname, '../scripts/settings-controller.js');
  assert.ok(fs.existsSync(filename), 'settings controller module exists');
  vm.runInContext(fs.readFileSync(filename, 'utf8') + '\nglobalThis.Controller = AuraSettings;', context);
  const changes = [];
  const controller = context.Controller.create({ storage, delay: 10, onChange: (keys) => changes.push(Array.from(keys)), onError: (e) => errors.push(e) });
  return { controller, calls, errors, changes, remote(snapshot) { persisted = structuredClone(snapshot); listener?.(snapshot); }, setFail(value) { fail = value; } };
}

test('coalesces slider drafts and flushes the final value', async () => {
  const h = createHarness();
  const state = await h.controller.load();
  h.controller.update({ logoSize: 50 }, { debounce: true });
  h.controller.update({ logoSize: 60 }, { debounce: true });
  assert.equal(state.logoSize, 60);
  assert.equal(h.calls.length, 0);
  await h.controller.flush();
  assert.deepEqual(h.calls, [{ logoSize: 60 }]);
  assert.equal(state.logoSize, 60);
});

test('remote snapshots preserve local drafts without writing them back', async () => {
  const h = createHarness();
  const state = await h.controller.load();
  h.controller.update({ logoSize: 70 }, { debounce: true });
  h.remote({ _auraRevision: 1, showSeconds: true, logoSize: 50, links: [] });
  assert.equal(state.showSeconds, true);
  assert.equal(state.logoSize, 70);
  assert.equal(h.calls.length, 0);
  await h.controller.flush();
  assert.deepEqual(h.calls, [{ logoSize: 70 }]);
});

test('failed writes retain the draft for an explicit retry', async () => {
  const h = createHarness();
  const state = await h.controller.load();
  h.setFail(true);
  assert.equal(await h.controller.update({ showSeconds: true }), false);
  assert.equal(state.showSeconds, true);
  assert.equal(h.errors.length, 1);
  h.setFail(false);
  assert.equal(await h.controller.flush(), true);
  assert.equal(state.showSeconds, true);
  assert.equal(h.calls.length, 2);
});

test('ignores stale commits and preserves the stable state reference', async () => {
  const h = createHarness();
  const state = await h.controller.load();
  h.remote({ _auraRevision: 4, showSeconds: true, logoSize: 80 });
  h.remote({ _auraRevision: 2, showSeconds: false, logoSize: 30 });
  assert.equal(state.showSeconds, true);
  assert.equal(state.logoSize, 80);
});

test('new changes made during a write survive its acknowledgement', async () => {
  const h = createHarness();
  const state = await h.controller.load();
  const first = h.controller.update({ logoSize: 60 });
  h.controller.update({ logoSize: 90 }, { debounce: true });
  await first;
  assert.equal(state.logoSize, 90);
  assert.deepEqual(h.calls, [{ logoSize: 60 }, { logoSize: 90 }]);
});

test('unsubscribes when the controller is disposed', async () => {
  const h = createHarness();
  const state = await h.controller.load();
  h.controller.stop();
  h.remote({ _auraRevision: 9, showSeconds: true });
  assert.equal(state.showSeconds, false);
});

test('a revision-only acknowledgement does not re-render page controls', async () => {
  const h = createHarness();
  await h.controller.load();
  h.changes.length = 0;
  await h.controller.update({ showSeconds: true });
  assert.deepEqual(h.changes, []);
});
