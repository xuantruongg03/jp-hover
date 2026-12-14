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

    doc.on('console',m=>{if(m.type()==='error'||m.text().includes('thread'))console.log(m.text().slice(0,170))});
    console.log(await doc.evaluate(async()=>{
      const cap=new BrowserCaption({whisperBrowserDevice:'wasm'},console.log,s=>{if(s?.includes('0%'))console.log('BENCH',s)});
      await cap.load();
      const lines=['今日は何を食べますか？','毎朝、駅まで歩いて行きます。','明日は学校に行きます。'];
      const results=[];
      for(const t of lines){
        const res=await cap.translate(t,'ja','vi'); results.push(res); if(res.error)break;
      }
      cap.close();return results;
    }));
  } finally { await ctx.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });




