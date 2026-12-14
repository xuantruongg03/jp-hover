// Run from the extension root with playwright-core and Chrome installed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function main() {
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chrome', headless: true, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging']
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    const url = 'http://localhost/video';
    await ctx.route('**/*', route => route.request().url() === url ? route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><head><script>
        // Register before document_end, as a video player may do.
        window.keys = [];
        window.toggles = 0;
        for (const type of ['keydown', 'keypress', 'keyup']) {
          window.addEventListener(type, e => {
            keys.push(type + ':' + e.code);
            if (type === 'keydown' && e.key === 'f' && !e.ctrlKey) {
              document.querySelector('#container').requestFullscreen();
            }
            if (e.key === 'Escape' && document.fullscreenElement) {
              document.exitFullscreen();
            }
            if (type === 'keydown' && (e.code === 'Space' || e.code === 'KeyK')) {
              e.preventDefault();
              toggles++;
              const video = document.querySelector('video');
              if (video.paused) video.play(); else video.pause();
            }
          }, true);
          document.addEventListener(type, e => keys.push('document:' + e.code), true);
        }
      </script></head><body><div id="container"><video muted tabindex="0"></video></div><script>
        const canvas = document.createElement('canvas');
        const player = document.querySelector('video');
        player.srcObject = canvas.captureStream(5);
        canvas.getContext('2d').fillRect(0, 0, 80, 80);
        player.focus();
      </script></body>`
    }) : route.abort());
    await page.goto(url);
    // A synthetic Escape can bypass Chrome's normal fullscreen handling.
    // Check that the isolated content script actually acquired Keyboard Lock.
    const session = await ctx.newCDPSession(page);
    const worlds = [];
    session.on('Runtime.executionContextCreated', ({ context }) => {
      if (context.auxData?.type === 'isolated') worlds.push(context.id);
    });
    await session.send('Runtime.enable');
    const read = async (contextId, expression) => {
      const { result } = await session.send('Runtime.evaluate', { contextId, expression, returnByValue: true });
      return result.value;
    };
    let searchWorld;
    for (const world of worlds) {
      if (await read(world, 'Boolean(window.quickSearchPalette)')) searchWorld = world;
    }
    assert.ok(searchWorld, 'Quick Search content script loaded');
    await read(searchWorld, `{
      const lock = navigator.keyboard.lock.bind(navigator.keyboard);
      const unlock = navigator.keyboard.unlock.bind(navigator.keyboard);
      navigator.keyboard.lock = async keys => {
        await lock(keys);
        window.testLockedKeys = keys;
      };
      navigator.keyboard.unlock = () => {
        window.testLockedKeys = null;
        unlock();
      };
    }`);
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const state = () => sw.evaluate(async url => {
      const [tab] = await chrome.tabs.query({ url });
      return chrome.tabs.sendMessage(tab.id, { action: 'GET_STATUS' });
    }, url);
    const input = page.locator('.jp-qs-input');
    const press = key => page.keyboard.press(key);
    await press('Alt+s');
    await input.waitFor();
    assert.equal((await state()).quickSearchOpen, true);
    await page.evaluate(() => { keys.length = 0; });
    await page.keyboard.type('xin chao k a s w e p');
    assert.equal(await input.inputValue(), 'xin chao k a s w e p');
    await press('Control+a');
    await page.keyboard.insertText('日本語');
    await press('Space');
    await page.keyboard.insertText('tiếng Việt');
    await press('ArrowLeft');
    await press('ArrowRight');
    assert.equal(await input.inputValue(), '日本語 tiếng Việt');
    await press('Tab');
    assert.equal(await page.locator('.jp-qs-close').evaluate(el => el.matches(':focus')), true);
    await press('Shift+Tab');
    await page.evaluate(() => player.focus());
    assert.equal(await input.evaluate(el => el.matches(':focus')), true);
    await input.evaluate(el => {
      const results = el.getRootNode().querySelector('.jp-qs-results');
      results.innerHTML = '<div class="jp-qs-card"><button class="btn-speak">Speak</button></div>';
      results.querySelector('.btn-speak').onclick = () => { window.spoken = true; };
    });
    await press('Enter');
    assert.equal(await page.evaluate(() => window.spoken), true);
    await input.evaluate(el => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }));
    });
    assert.equal((await state()).quickSearchOpen, true);
    await press('Escape');
    await input.waitFor({ state: 'hidden' });
    assert.equal((await state()).quickSearchOpen, false);
    assert.deepEqual(await page.evaluate(() => keys), []);
    assert.equal(await page.evaluate(() => document.activeElement === player && player.paused && toggles === 0), true);
    await press('Space');
    await page.waitForFunction(() => !player.paused && toggles === 1);
    await page.waitForTimeout(300);
    await press('f');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'container');
    await press('Alt+s');
    await input.waitFor();
    assert.equal(await page.evaluate(() => document.fullscreenElement.contains(document.querySelector('#jp-quick-search-root'))), true);
    await page.keyboard.type('still playing');
    assert.equal(await input.inputValue(), 'still playing');
    assert.equal(await page.evaluate(() => !player.paused && toggles === 1), true);
    for (let attempt = 0; attempt < 20 && !(await read(searchWorld, 'window.testLockedKeys')); attempt++) {
      await page.waitForTimeout(50);
    }
    assert.deepEqual(await read(searchWorld, 'window.testLockedKeys'), ['Escape']);
    await page.evaluate(() => { keys.length = 0; });
    // CDP bypasses native Chrome accelerators. Windows can exit fullscreen
    // on keyup alone, so verify the lock between keydown and keyup.
    await page.keyboard.down('Escape');
    assert.deepEqual(await read(searchWorld, 'window.testLockedKeys'), ['Escape']);
    await page.keyboard.up('Escape');
    await input.waitFor({ state: 'hidden' });
    await page.waitForTimeout(350);
    assert.equal((await state()).quickSearchOpen, false);
    assert.equal(await page.evaluate(() => document.fullscreenElement?.id), 'container');
    assert.equal(await read(searchWorld, 'window.testLockedKeys'), null);
    assert.equal(await page.evaluate(() => !player.paused && toggles === 1), true);
    assert.deepEqual(await page.evaluate(() => keys), []);
    await press('Escape');
    await page.waitForFunction(() => !document.fullscreenElement);
    await press('f');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'container');
    await press('Control+Shift+f');
    await input.waitFor();
    await page.locator('.jp-qs-close').click();
    assert.equal(await page.evaluate(() => document.fullscreenElement?.id), 'container');
    await page.waitForTimeout(300);
    await press('Alt+s');
    await input.waitFor();
    await page.evaluate(() => document.exitFullscreen());
    await input.waitFor({ state: 'hidden' });
    assert.equal((await state()).quickSearchOpen, false);
    await press('Space');
    assert.equal(await page.evaluate(() => player.paused && toggles === 2), true);
    console.log('Passed: typing, IME, focus, Escape in normal and fullscreen playback, click, fullscreen exit and shortcut recovery.');
  } finally {
    await ctx.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
