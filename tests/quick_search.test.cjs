const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createPalette(keyboard) {
  const window = { addEventListener() {} };
  const document = { addEventListener() {}, fullscreenElement: null };
  const source = fs.readFileSync(path.join(__dirname, '../content/quick_search.js'), 'utf8');
  vm.runInNewContext(source, { window, document, navigator: { keyboard } });
  const palette = window.quickSearchPalette;
  palette.isOpen = true;
  return { palette, document };
}

test('only Esc is captured, only for the fullscreen popup, and returned on close', async () => {
  const calls = [];
  const { palette, document } = createPalette({
    lock: async keys => calls.push([...keys]),
    unlock: () => calls.push('unlock')
  });
  await palette.lockFullscreenEscape();
  assert.deepEqual(calls, []);
  document.fullscreenElement = {};
  await palette.lockFullscreenEscape();
  await palette.lockFullscreenEscape();
  assert.deepEqual(calls, [['Escape']]);
  palette.close();
  await palette.lockFullscreenEscape();
  assert.deepEqual(calls, [['Escape'], 'unlock']);
});

test('a denied or unsupported Keyboard Lock does not prevent closing Quick Search', async () => {
  for (const keyboard of [undefined, {
    lock: async () => { throw new Error('Not allowed'); },
    unlock: () => assert.fail('Should not release a denied lock')
  }]) {
    const { palette, document } = createPalette(keyboard);
    document.fullscreenElement = {};
    await palette.lockFullscreenEscape();
    assert.equal(palette.escapeLock, null);
    palette.close();
    assert.equal(palette.isOpen, false);
  }
});

test('Chrome menu commands respect the Quick Search state of the active tab', async () => {
  const event = { addListener() {} };
  const actions = [];
  let issueCommand;
  let open = true;
  const chrome = {
    runtime: { onInstalled: event, onStartup: event, onMessage: event },
    commands: { onCommand: { addListener(fn) { issueCommand = fn; } } },
    storage: {
      onChanged: event,
      local: {
        get: (_, callback) => callback({ jpSettings: { enabled: true } }),
        set: () => actions.push('toggle-hover')
      }
    },
    tabs: {
      onRemoved: event,
      query: (_, callback) => callback([{ id: 42 }]),
      get: async () => { actions.push('toggle-live-caption'); return null; },
      sendMessage: async (id, msg) => {
        assert.equal(id, 42);
        if (msg.action === 'GET_STATUS') return { quickSearchOpen: open };
        if (msg.action === 'TOGGLE_QUICK_SEARCH') actions.push('quick-search');
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8'), { chrome });
  for (const command of ['toggle-hover', 'toggle-live-caption', 'quick-search']) issueCommand(command);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(actions, ['quick-search']);
  open = false;
  issueCommand('toggle-hover');
  issueCommand('toggle-live-caption');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(actions, ['quick-search', 'toggle-hover', 'toggle-live-caption']);
});
