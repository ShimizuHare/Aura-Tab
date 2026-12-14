const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../scripts/app.js'), 'utf8');
const icons = [{ n: 'github', v: 24, p: [{ d: 'M1 1' }] }, { n: 'mail', p: [{ d: 'M2 2' }] }];
const response = { ok: true, json: async () => icons };
const original = { id: 'x', name: 'Mail', url: 'https://example.com', iconType: 'material', iconValue: 'mail' };

function section(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + 1);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

// Small DOM substitute. Dispatch the real picker, keydown and submit callbacks.
function element(tag, dataset = {}) {
  const events = {};
  const el = {
    tag, dataset, value: '', children: [], className: '',
    classList: {
      toggle(name, on) {
        const classes = new Set(el.className.split(' '));
        if (on) classes.add(name); else classes.delete(name);
        el.className = [...classes].join(' ');
      },
      add(name) { this.toggle(name, true); }, remove(name) { this.toggle(name, false); },
    },
    setAttribute(k, v) { this[k] = v; },
    appendChild(child) { this.children.push(...(child.tag === 'fragment' ? child.children : [child])); },
    replaceChildren(...nodes) { this.children = nodes; },
    querySelectorAll(selector) {
      assert.equal(selector, '.icon-choice.is-active');
      return this.children.filter(c => c.className.includes('is-active'));
    },
    addEventListener(type, fn) { events[type] = fn; },
    fire(type, extra = {}) { return events[type]?.({ target: this, preventDefault() {}, ...extra }); },
    focus() {}, remove() {},
  };
  return el;
}

function dialog(fetch = async () => response) {
  const ids = {}, writes = [];
  // Deliver callbacks in any order, including after a cancellation request.
  class FileReader {
    readAsDataURL(file) { file.reader = this; this.readyState = 1; }
    abort() { this.readyState = 2; this.onabort?.(); }
  }
  const get = id => ids[id] ??= element(id);
  const tabs = ['material', 'lawnicon', 'image', 'favicon'].map(iconType => element('button', { iconType }));
  const document = {
    getElementById: get, createElement: element, createElementNS: (_, tag) => element(tag),
    createDocumentFragment: () => element('fragment'),
    querySelectorAll: selector => selector.includes('icon-type-tab') ? tabs : [],
  };
  const ctx = vm.createContext({
    document, structuredClone, URL, fetch, FileReader, AuraI18n: { t: (key, fallback) => fallback || key },
    setTimeout: fn => fn(), clearTimeout() {}, commitLink: async op => { writes.push(op); return true; },
  });
  vm.runInContext([
    section('const ICON_COLORS', 'const settingsController'),
    section('let draftIconType', 'const rootEl'),
    section('const itemContextMenu', 'function reportSettingsError'),
    section('function normalizeUrl', 'function applyEngine'),
    section('const LAWNICON_BATCH', 'function invalidateSuggestions'),
    section('iconTypeTabs.forEach((tab)', "document.addEventListener('keydown'"),
  ].join('\n'), ctx);
  const grid = get('lawniconGrid'), search = get('lawniconSearchInput');
  return {
    get, grid, search, writes,
    open(link = null) {
      ctx.openLinkDialog(link);
      if (!link) { get('linkNameInput').value = 'Test'; get('linkUrlInput').value = 'example.com'; }
    },
    async tab(type) {
      tabs.find(t => t.dataset.iconType === type).fire('click');
      await new Promise(resolve => setImmediate(resolve));
    },
    choose(name) { grid.children.find(c => c.dataset.lawnicon === name).fire('click'); },
    upload(value) {
      const input = get('linkIconFileInput');
      const file = {};
      input.files = [file]; input.value = 'icon.png'; input.fire('change');
      const reader = file.reader;
      assert.ok(reader, 'file read started');
      return {
        finish() { reader.readyState = 2; reader.result = value; reader.onload(); },
        fail() { reader.readyState = 2; reader.onerror?.(); },
      };
    },
    preview: () => get('dialogIconPreview').children[0],
    submit: () => get('linkForm').fire('submit'),
  };
}

test('Enter in Lawnicons search cancels implicit submission even with a valid selection', async () => {
  const d = dialog(); d.open(); await d.tab('lawnicon'); d.choose('github');
  d.search.value = 'mail'; d.search.fire('input');
  let prevented = false;
  d.search.fire('keydown', { key: 'Enter', preventDefault() { prevented = true; } });
  if (!prevented) await d.submit();
  assert.equal(d.writes.length, 0);
  assert.equal(d.get('linkDialogScrim').hidden, false);
  assert.equal(d.search.value, 'mail');
  d.search.fire('keydown', { key: 'Enter', isComposing: true, preventDefault() { assert.fail('IME confirmation'); } });
});

test('switching back to Lawnicons restores one matching name, SVG, and highlighted choice', async () => {
  const d = dialog(); d.open(); await d.tab('lawnicon'); d.choose('github');
  await d.tab('material');
  d.get('materialIconGrid').children.find(c => c.title === 'mail').fire('click');
  await d.tab('lawnicon');
  assert.equal(d.preview().children[0].d, icons[0].p[0].d);
  await d.submit();
  assert.equal(d.writes[0].link.iconValue, 'github');
  assert.equal(d.writes[0].link.lawniconDef.p[0].d, icons[0].p[0].d);
  assert.deepEqual(d.grid.querySelectorAll('.icon-choice.is-active').map(c => c.dataset.lawnicon), ['github']);
});

test('Material keeps the original choice when returning from a selected Lawnicon', async () => {
  const d = dialog(); d.open(original); await d.tab('lawnicon'); d.choose('github'); await d.tab('material');
  await d.submit();
  assert.equal(d.writes[0].link.iconValue, 'mail');
  assert.equal(d.preview().textContent, 'mail');
  assert.equal(d.writes[0].link.lawniconDef, undefined);
});

test('switching from Material does not select a namesake or submit without SVG data', async () => {
  const d = dialog(); d.open(original); await d.tab('lawnicon');
  await d.submit();
  assert.equal(d.writes.length, 0);
  assert.notEqual(d.preview().tag, 'img');
  assert.equal(d.grid.querySelectorAll('.icon-choice.is-active').length, 0);
  assert.equal(d.get('dialogSaveBtn').disabled, true);
  d.choose('mail');
  assert.equal(d.get('dialogSaveBtn').disabled, false);
  await d.submit();
  assert.equal(d.writes[0].link.lawniconDef.p[0].d, icons[1].p[0].d);
});

test('a new form does not reuse the previous selection or persist an incomplete icon', async () => {
  const d = dialog(); d.open(); await d.tab('lawnicon'); d.choose('github');
  d.get('dialogCancelBtn').fire('click'); d.open(); await d.tab('lawnicon'); await d.submit();
  assert.equal(d.writes.length, 0);
  await d.tab('favicon');
  assert.equal(d.get('dialogSaveBtn').disabled, false);
  assert.equal(d.preview().tag, 'img');
});

test('existing incomplete Lawnicons require re-selection, without requesting a favicon', async () => {
  const d = dialog(); d.open({ ...original, iconType: 'lawnicon' });
  assert.notEqual(d.preview().tag, 'img');
  await d.submit(); assert.equal(d.writes.length, 0);
});

test('a failed icon load is distinct from empty search and retries on reopening the tab', async () => {
  let calls = 0;
  const d = dialog(async () => { if (++calls === 1) throw Error('offline'); return response; });
  d.open(); await d.tab('lawnicon');
  const failure = d.grid.children[0].textContent;
  await d.tab('material'); await d.tab('lawnicon');
  assert.equal(calls, 2);
  d.search.value = 'not-found'; d.search.fire('input');
  assert.notEqual(d.grid.children[0].textContent, failure);
  d.search.value = 'GitHub'; d.search.fire('input'); d.choose('github');
  await d.tab('image'); await d.tab('lawnicon'); assert.equal(calls, 2);
});

test('an existing complete Lawnicon can be renamed even when the library fails', async () => {
  const d = dialog(async () => { throw Error('offline'); });
  d.open({ ...original, iconType: 'lawnicon', lawniconDef: { p: icons[1].p } });
  await new Promise(resolve => setImmediate(resolve));
  d.get('linkNameInput').value = 'Renamed'; await d.submit();
  assert.equal(d.writes[0].link.name, 'Renamed');
  assert.equal(d.writes[0].link.lawniconDef.p[0].d, icons[1].p[0].d);
});

const imageA = 'data:image/png;base64,QQ==';
const imageB = 'data:image/png;base64,Qg==';

test('a delayed image cannot replace a newly selected Lawnicon', async () => {
  const d = dialog(); d.open(); await d.tab('image');
  const read = d.upload(imageA);
  await d.tab('lawnicon'); d.choose('github'); read.finish();
  assert.equal(d.preview().tag, 'svg');
  await d.submit(); assert.equal(d.writes[0].link.iconValue, 'github');
});

test('cancel and reopen on a different image shortcut isolates both drafts', async () => {
  const d = dialog(); d.open(); await d.tab('image');
  const read = d.upload(imageA);
  d.get('dialogCancelBtn').fire('click');
  d.open({ ...original, iconType: 'image', iconValue: imageB });
  read.finish(); assert.equal(d.writes.length, 0);
  assert.equal(d.preview().src, imageB);
  await d.submit(); assert.equal(d.writes[0].id, original.id);
  assert.equal(d.writes[0].link.iconValue, imageB);
});

test('the last file selected wins even when reads complete in reverse', async () => {
  const d = dialog(); d.open(); await d.tab('image');
  const first = d.upload(imageA), second = d.upload(imageB);
  second.finish(); first.finish();
  assert.equal(d.preview().src, imageB);
  await d.submit(); assert.equal(d.writes[0].link.iconValue, imageB);
});

test('manual URLs and leaving then returning to the image tab invalidate pending reads', async () => {
  const d = dialog(); d.open(); await d.tab('image');
  const field = d.get('linkIconUrlInput'), url = 'https://example.com/icon.png';
  const first = d.upload(imageA);
  field.value = url; field.fire('input'); first.finish();
  assert.equal(d.preview().src, url);
  const second = d.upload(imageB);
  await d.tab('material'); await d.tab('image'); second.finish();
  await d.submit(); assert.equal(d.writes[0].link.iconValue, url);
});

test('pending reads block submit until the latest file is ready, even after a stale error', async () => {
  const d = dialog(); d.open(); await d.tab('image');
  const first = d.upload(imageA), second = d.upload(imageB);
  first.fail(); d.get('linkNameInput').fire('input'); await d.submit();
  assert.equal(d.writes.length, 0);
  assert.equal(d.get('dialogSaveBtn').disabled, true);
  second.finish(); assert.equal(d.get('dialogSaveBtn').disabled, false);
  assert.equal(d.writes.length, 0);
  await d.submit(); assert.equal(d.writes[0].link.iconValue, imageB);
});

test('a read error preserves the prior image and permits retrying the same file', async () => {
  const d = dialog(); d.open({ ...original, iconType: 'image', iconValue: imageA });
  d.upload(imageB).fail();
  assert.equal(d.get('linkIconFileInput').value, '');
  assert.equal(d.preview().src, imageA);
  assert.equal(d.get('iconReadError').hidden, false);
  assert.equal(d.get('dialogSaveBtn').disabled, false);
  d.upload(imageB).finish(); assert.equal(d.get('iconReadError').hidden, true);
  await d.submit(); assert.equal(d.writes[0].link.iconValue, imageB);
});
