require('../scripts/local-env.cjs');
/* 御极录 · 全场景目视验收
 * 依次截取：清晨主界面 / 朝堂八员站班 / 万象九页签 / 结局生涯曲线。
 * 结局页用引擎真实模拟出的一朝档案注入 localStorage，保证曲线是真实数据。
 */
const fs = require('fs');
const path = require('path');
const SHOTS = path.join(__dirname, 'shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const STAMP = Date.now();

async function buildSaves() {
  const { Engine: E } = await import('../src/engine.js');
  const base = E.newGame();
  const court = JSON.parse(JSON.stringify(base));
  court.inCourt = true;
  /* 退朝之后（period=1）才走得到皇宫舆图，单独备一份存档 */
  const walk = JSON.parse(JSON.stringify(base));
  walk.period = 1;
  walk.inCourt = false;
  const ending = E.newGame();
  for (let i = 0; i < 600 && !ending.over; i++) {
    if (ending.pending) {
      if (ending.pending.type === 'disaster') E.disasterChoice(ending, true);
      else if (ending.pending.type === 'captive') E.captiveChoice(ending, false);
      else if (ending.pending.type === 'keju') E.kejuPick(ending, null);
    }
    ending.period = 3;
    E.sleep(ending);
  }
  if (!ending.over) {
    ending.over = {
      title: '熙皇帝', score: 168, reason: '春秋已尽，龙驭上宾。',
      desc: '在位既久，四海熙洽，史官据其一生功过拟谥如上。'
    };
  }
  return { normal: base, court, ending, walk };
}

async function main() {
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  const saves = await buildSaves();
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9223/json/list')).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) throw new Error('CDP 9223 不可用');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let closed = false;
  /* 连接异常时立刻失败：否则 send 的 Promise 永远挂起，进程静默退出（退出码 0） */
  ws.onclose = () => { if (!closed) { console.error('CDP 连接已断开'); process.exit(1); } };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const issues = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') issues.push('exception');
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') issues.push('console.error');
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) issues.push('evaluate-exception');
    return r.result && r.result.result ? r.result.result.value : null;
  };
  const click = async sel => ev(`(() => { const b = document.querySelector('${sel}'); if (b) { b.click(); return 'ok'; } return 'missing'; })()`);
  const shot = async (name, tall) => {
    /* 拍照前冻住动效：卡片入场动画（polishCardIn, .34s）常在截图窗口内还没跑完，
     * 抓到的是半透明中间帧，看起来像「整块被水洗过」，会误导配色判断。
     * 视口一改尺寸也可能让动画重新起跑，所以每次截前都补一次（幂等）。 */
    await ev(`(() => { if (document.getElementById('__freeze')) return 1;
      var s = document.createElement('style'); s.id = '__freeze';
      s.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}';
      document.head.appendChild(s); return 1; })()`);
    await sleep(140);
    /* 高页（>1300px）改存 JPEG：整页 PNG 的 base64 会撑爆 Node 内建 WebSocket
     * 的单帧上限（Max decompressed message size exceeded），连接被 Chrome 断掉。 */
    const fmt = tall ? { format: 'jpeg', quality: 88 } : { format: 'png' };
    const r = await send('Page.captureScreenshot', { ...fmt, captureBeyondViewport: false });
    const ext = tall ? '.jpg' : '.png';
    const p = path.join(SHOTS, name + '-' + STAMP + ext);
    fs.writeFileSync(p, Buffer.from(r.result.data, 'base64'));
    return p;
  };

  async function boot(width, height, mobile, save) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
    await sleep(700);
    const json = JSON.stringify(JSON.stringify(save));
    await ev(`(() => { try { localStorage.setItem('yujilu.save.v1', ${json}); } catch(e){} location.reload(); return 1; })()`);
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      const ready = await ev(`(() => document.readyState === 'complete' && !!document.querySelector('#startup') && !!document.querySelector('#panel'))()`);
      if (ready) break;
    }
    /* dev server 的样式由 JS 注入：DOM 就绪不代表样式生效。
     * 早截图会拍到「没有 CSS 的裸页」，所以再等 #app 真正拿到边框与底色。 */
    for (let i = 0; i < 30; i++) {
      const styled = await ev(`(() => {
        var a = document.querySelector('#app');
        if (!a) return false;
        var cs = getComputedStyle(a);
        return cs.borderTopWidth !== '0px' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
      })()`);
      if (styled) break;
      await sleep(120);
    }
    await sleep(350);
    for (let i = 0; i < 20; i++) {
      const st = await ev(`(() => {
        var s = document.querySelector('#startup');
        return { hidden: s ? s.classList.contains('hidden') : true,
          hasNew: !!document.querySelector('[data-start="new"]'),
          hasToTemper: !!document.querySelector('[data-start="toTemper"]'),
          hasAnswer: document.querySelectorAll('[data-start^="answer:"]').length,
          hasBegin: !!document.querySelector('[data-start="begin"]'),
          hasContinue: !!document.querySelector('[data-start="continue"]') };
      })()`);
      if (!st || st.hidden) break;
      let r;
      if (st.hasContinue) r = 'continue';
      else if (st.hasNew) r = 'new';
      else if (st.hasToTemper) r = 'toTemper';
      else if (st.hasAnswer) r = 'answer';
      else if (st.hasBegin) r = 'begin';
      else break;
      await click(r === 'answer' ? '[data-start^="answer:"]' : '[data-start="' + r + '"]');
      await sleep(160);
    }
    const edict = await ev(`(()=>{var e=document.querySelector('#edict');return e && !e.classList.contains('hidden');})()`);
    if (edict) { await click('[data-edict="close"]'); await sleep(180); }
    await sleep(300);
  }

  const results = [];
  const scenes = [
    { key: 'morning', label: '清晨主界面', save: saves.normal, w: 1440, h: 900, mobile: false,
      check: `(() => { const p=document.querySelector('#panel'); return p && p.innerHTML.indexOf('data-testid="agenda"')>=0 && document.querySelector('#clock').innerHTML.indexOf('clock-dots')>=0 && document.querySelector('#attrs').innerHTML.indexOf('史官评骘')>=0; })()` },
    { key: 'court', label: '朝堂八员站班', save: saves.court, w: 1440, h: 900, mobile: false,
      check: `(() => { const e=document.querySelector('.court-lineup'); if(!e) return false; const c=e.querySelectorAll('.officer-token'); return c.length===8 && e.scrollWidth<=e.clientWidth+1 && document.querySelector('#decreePanel').innerHTML.indexOf('class="fx ')>=0; })()` },
    { key: 'systems', label: '万象九页签', save: saves.normal, w: 1440, h: 900, mobile: false, open: true,
      check: `(() => { const m=document.querySelector('#modal'); if(!m) return false; return m.querySelectorAll('.sys-section').length>=9 && m.querySelectorAll('.sys-nav-btn').length>=9 && m.querySelectorAll('.sys-dot').length>=1; })()` },
    { key: 'map', label: '皇宫舆图', save: saves.walk, w: 1440, h: 900, mobile: false,
      check: `(() => { const p=document.querySelector('#panel'); if(!p) return false; return p.innerHTML.indexOf('data-testid="map"')>=0 && p.querySelectorAll('.place-seal').length>=4; })()` },
    { key: 'court-full', label: '朝堂全页', save: saves.court, w: 1440, h: 1800, mobile: false,
      check: `(() => { const p=document.querySelector('#panel'); if(!p) return false; return p.querySelectorAll('.decree-card').length>=8 && p.querySelectorAll('.dept-btn').length===6 && !p.querySelector('#courtBody'); })()` },
    { key: 'ending', label: '结局生涯曲线', save: saves.ending, w: 1440, h: 1700, mobile: false,
      check: `(() => { const p=document.querySelector('#panel'); if(!p) return false; return p.innerHTML.indexOf('data-testid="ending-charts"')>=0 && p.querySelectorAll('.ending-charts svg').length>=3; })()` },
    { key: 'morning-390', label: '清晨主界面 · 手机', save: saves.normal, w: 390, h: 844, mobile: true,
      check: `(() => document.documentElement.scrollWidth <= innerWidth + 1)()` },
    { key: 'court-390', label: '朝堂 · 手机', save: saves.court, w: 390, h: 844, mobile: true,
      check: `(() => { const e=document.querySelector('.court-lineup'); if(!e || e.querySelectorAll('.officer-token').length!==8) return false; return document.documentElement.scrollWidth<=innerWidth+1; })()` }
  ];

  for (const sc of scenes) {
    await boot(sc.w, sc.h, sc.mobile, sc.save);
    if (sc.open) { await click('[data-cmd="systems"]'); await sleep(450); }
    const ok = await ev(sc.check);
    const p = await shot('visual-' + sc.key, sc.h > 1300);
    results.push({ ...sc, ok: !!ok, shot: p });
  }

  console.log('\n=== 全场景目视验收 ===');
  for (const r of results) {
    console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.label} (${r.w}x${r.h}) -> ${r.shot}`);
  }
  const failed = results.filter(r => !r.ok).length;
  console.log(`汇总: PASS=${results.length - failed} FAIL=${failed} 控制台异常=${issues.length}\n`);
  closed = true;
  ws.close();
  process.exit(failed || issues.length ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
