const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await chromium.launchPersistentContext("C:\\Users\\lexua\\.codex\\visualizations\\2026\\12\\12\\01a269d8-be31-74a2-8a40-eb302ea7d32c\\caption-bench-dec14", {
    channel: 'chrome', headless: true, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-extension-debugging']
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const doc = await ctx.newPage();
    await doc.goto('chrome-extension://' + id + '/offscreen/offscreen.html');
    await doc.evaluate(() => {
      window.ctx = new AudioContext();
      navigator.mediaDevices.getUserMedia = async () => ctx.createMediaStreamDestination().stream;

      for(const method of ['transcribe','translate','load']) {
        const orig=BrowserCaption.prototype[method];
        BrowserCaption.prototype[method]=async function(...args){
          const start=performance.now();
          try{const r=await orig.apply(this,args);console.log('BENCH',method,Math.round(performance.now()-start),r?.provider||r?.error||'',r?.text?.length||r?.translatedText?.length||0);return r}
          catch(e){console.log('BENCH',method,e.message.slice(0,100));throw e}
        }
      }
    });
    doc.on('console',m=>{if(m.text().startsWith('BENCH'))console.log(m.text())})
    console.log(await doc.evaluate(async()=>[chrome.runtime.getManifest().version,crossOriginIsolated,navigator.hardwareConcurrency,await globalThis.Translator?.availability({sourceLanguage:'ja',targetLanguage:'vi'})]));
    const p=await ctx.newPage();
    p.setDefaultTimeout(22000);
    await p.goto('https://www.youtube.com/watch?v=ZRtdQ81jPUQ&t=65s',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.querySelector('#movie_player video')?.currentTime>=65);
    await p.evaluate(()=>{
       const v=window.video=document.querySelector('#movie_player video');
       window.events=[];
       for (const type of ['ratechange','play','pause','volumechange','seeking']) v.addEventListener(type,()=>events.push([type,v.currentTime]));
    });
    await sw.evaluate(async () => {
      const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
      const config = { whisperPreset:'browser', whisperUseTimeline:true,whisperBrowserDevice:'wasm', whisperShowTranslation:true,
        whisperBrowserTranslation:'local', whisperDirection:'ja-vi', whisperShowFurigana:false };
      const response = await chrome.runtime.sendMessage({ action:'OFFSCREEN_START_CAPTURE', target:'offscreen', config });
      if (!response.success) throw Error(response.error);
      Object.assign(liveCaptionState, { active:true, tabId:tab.id, startedAt:Date.now(), config });
      broadcastLiveCaptionState();
    });
    const scan = p.locator('#jp-lc-scan-btn');
    const state = () => p.evaluate(() => [video.currentTime, video.playbackRate, video.muted, video.paused, video.preservesPitch]);

    console.log('before',await state());
    if((await scan.textContent())==='Quét nền' && !process.argv.includes('--auto'))await scan.click();
    for(let i=0;i<(process.argv.includes('--auto')?16:31);i++){
      await p.waitForTimeout(3000);
      console.log('now',await p.evaluate(()=>{const root=document.querySelector('#jp-live-caption-root')?.shadowRoot;return [Math.round(video.currentTime), root?.querySelector('#jp-lc-status-text')?.textContent,root?.querySelector('#jp-lc-primary')?.textContent?.length,!root?.querySelector('#jp-lc-secondary')?.hidden]}));
    }
    console.log('events',await p.evaluate(()=>events));
      } finally { await ctx.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });


