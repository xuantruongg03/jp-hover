// Run from the extension root with playwright-core and Chrome installed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function main() {
  const ctx = await chromium.launchPersistentContext('', {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions'],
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
    // Simulate the screenshot: a slow word lookup returns after a complete
    // comparison was typed. The service worker can answer even after abort.
    await page.waitForTimeout(300);
    await press('Alt+s');
    await input.waitFor();
    await input.fill('');
    await read(searchWorld, `{
      window.sent = [];
      window.japaneseEngine.callGoogleTranslateAPI = async text => {
        sent.push(text);
        if (text === '北海道は尾坂より') return new Promise(resolve => {
          window.finishEarlier = () => resolve([[['Hokkaido đến từ Osaka']]]);
        });
        return [[['Hokkaido đến từ Osaka']]];
      };
    }`);
    await page.locator('.jp-qs-mode-btn[data-mode="online"]').click();
    await input.fill('北海道は尾坂より');
    for (let i = 0; i < 40 && !await read(searchWorld, '!!window.finishEarlier'); i++) await page.waitForTimeout(50);
    assert.equal(await read(searchWorld, '!!window.finishEarlier'), true);
    await input.fill('北海道は尾坂より涼しいです');
    const hero = page.locator('.jp-qs-hero-target');
    await hero.waitFor();
    await read(searchWorld, 'window.finishEarlier()');
    await page.waitForTimeout(100);
    assert.equal(await hero.textContent(), 'Hokkaido mát hơn 尾坂.');
    if (process.env.ZYNO_SEARCH_PREVIEW) {
      await page.locator('.jp-qs-modal').screenshot({path:process.env.ZYNO_SEARCH_PREVIEW});
    }
    assert.equal(await input.inputValue(), '北海道は尾坂より涼しいです');
    assert.deepEqual(await read(searchWorld, 'window.sent'), ['北海道は尾坂より', '北海道は尾坂より涼しいです']);
    await page.locator('.jp-qs-suggestion').click();
    await page.locator('.jp-qs-hero-card[data-word="北海道は大阪より涼しいです"]').waitFor();
    assert.equal(await hero.textContent(), 'Hokkaido mát hơn Osaka.');
    assert.deepEqual(await page.locator('.jp-qs-vocab').allTextContents(), ['北海道','は','大阪','より','涼しいです']);
    assert.match(await page.locator('.jp-qs-hero-sub').textContent(), /大阪/);
    await page.locator('.jp-qs-mode-btn[data-mode="auto"]').click();
    await input.fill('食べました');
    await page.locator('.jp-qs-card[data-word="食べました"]').waitFor();
    assert.match(await page.locator('.jp-qs-type-badge').first().textContent(), /食べる/);
    await input.fill('オオサカ');
    await page.locator('.jp-qs-card[data-word="大阪"]').waitFor();
    assert.equal(await page.locator('.jp-qs-vocab').first().textContent(), '大阪');
    await input.fill('涼');
    await page.locator('.jp-qs-kanji-card[data-word="涼"]').waitFor();
    assert.equal(await page.locator('.jp-qs-kanji-hv').first().textContent(), 'LƯƠNG');
    assert.equal(await page.locator('.jp-qs-kanji-readings .tag-on').first().textContent(), 'On · リョウ');
    assert.match(await page.locator('.jp-qs-kanji-readings .tag-kun').first().textContent(), /すず・しい/);
    await input.fill('Bắc Hải Đạo');
    await page.locator('.jp-qs-card[data-word="北海道"]').waitFor();
    assert.equal(await page.locator('.jp-qs-vocab').first().textContent(), '北海道');
    await input.fill('');
    await page.locator('.jp-qs-mode-btn[data-mode="offline"]').click();
    await ctx.setOffline(true);
    await read(searchWorld, 'window.sent = []');
    for (const query of ['冷蔵庫', 'れいぞうこ', 'レイゾウコ', 'reizouko', 'tủ lạnh', 'tu lanh']) {
      await input.fill(query);
      await page.locator('.jp-qs-card[data-word="冷蔵庫"]').waitFor();
      assert.equal(await page.locator('.jp-qs-vocab').first().textContent(), '冷蔵庫', query);
      assert.match(await page.locator('.jp-qs-card[data-word="冷蔵庫"]').innerText(), /Tủ lạnh/);
      assert.equal(await page.locator('#jp-qs-btn-search-online').count(), 0);
    }
    await input.fill('北海道は大阪より涼しいです');
    await hero.waitFor();
    assert.equal(await hero.textContent(), 'Hokkaido mát hơn Osaka.');
    await input.fill('喫茶店で弁護士に会いました。');
    await page.locator('.jp-qs-card[data-word="弁護士"]').waitFor();
    await page.locator('.jp-qs-card[data-word="喫茶店"]').waitFor();
    await input.fill('申し込みました');
    await page.locator('.jp-qs-card[data-word="申し込みました"]').waitFor();
    assert.match(await page.locator('.jp-qs-type-badge').first().textContent(), /申し込む/);
    assert.deepEqual(await read(searchWorld, 'window.sent'), []);
    console.log('Passed offline Japanese, kana, romaji, Vietnamese and compound lookup with no Google requests.');
    await input.fill('');
    assert.equal(await page.locator('.jp-qs-card').count(), 0);
    await press('Escape');
    await input.waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const text = document.createElement('span');
      text.textContent = '銀行口座';
      text.style.cssText = 'position:fixed;left:50px;top:100px;font-size:30px;';
      text.id = 'jp-offline-word';
      document.body.appendChild(text);
    });
    await page.locator('#jp-offline-word').hover();
    await page.locator('#jp-meaning-text').filter({hasText:'Tài khoản ngân hàng'}).waitFor();
    console.log('Passed stale responses, complete sentence, spelling suggestion, token order, inflection and kana search.');
  } finally {
    await ctx.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
