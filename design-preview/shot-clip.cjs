require('../scripts/local-env.cjs');
/* 局部特写：进入指定场景后，把一个选择器滚到视口中央并按 2x 截取。
 * 用法：node design-preview/shot-clip.cjs <场景> <选择器> [输出名] [视口宽]
 *   场景：ending / court / morning
 */
const fs = require('fs');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function buildSave(key) {
  const { Engine: E } = await import('../src/engine.js');
  if (key === 'court') {
    const s = E.newGame();
    s.inCourt = true;
    return s;
  }
  if (key === 'ending') {
    const s = E.newGame();
    for (let i = 0; i < 600 && !s.over; i++) {
      if (s.pending) {
        if (s.pending.type === 'disaster') E.disasterChoice(s, true);
        else if (s.pending.type === 'captive') E.captiveChoice(s, false);
        else if (s.pending.type === 'keju') E.kejuPick(s, null);
      }
      s.period = 3;
      E.sleep(s);
    }
    if (!s.over) {
      s.over = {
        title: '熙皇帝', score: 168, reason: '春秋已尽，龙驭上宾。',
        desc: '在位既久，四海熙洽，史官据其一生功过拟谥如上。'
      };
    }
    return s;
  }
  return E.newGame();
}

async function main() {
  const [scene = 'court', sel = '#panel', name = 'clip', wArg = '1440'] = process.argv.slice(2);
  const width = Number(wArg);
  const save = await buildSave(scene);
  const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  ws.onclose = () => { console.error('CDP 连接已关闭'); process.exit(1); };
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : null;
  };

  await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(700);
  await ev(`(() => { try { localStorage.setItem('yujilu.save.v1', ${JSON.stringify(JSON.stringify(save))}); } catch(e){} location.reload(); return 1; })()`);
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    if (await ev(`(() => document.readyState === 'complete' && !!document.querySelector('#panel'))()`)) break;
  }
  for (let i = 0; i < 30; i++) {
    const styled = await ev(`(() => { var a=document.querySelector('#app'); if(!a) return false; var cs=getComputedStyle(a); return cs.borderTopWidth!=='0px' && cs.backgroundColor!=='rgba(0, 0, 0, 0)'; })()`);
    if (styled) break;
    await sleep(120);
  }
  /* 走完启动流程 */
  for (let i = 0; i < 20; i++) {
    const st = await ev(`(() => { var s=document.querySelector('#startup'); return { hidden: s? s.classList.contains('hidden'):true,
      hasNew: !!document.querySelector('[data-start="new"]'), hasContinue: !!document.querySelector('[data-start="continue"]'),
      hasToTemper: !!document.querySelector('[data-start="toTemper"]'), hasAnswer: document.querySelectorAll('[data-start^="answer:"]').length,
      hasBegin: !!document.querySelector('[data-start="begin"]') }; })()`);
    if (!st || st.hidden) break;
    const sel2 = st.hasContinue ? '[data-start="continue"]' : st.hasNew ? '[data-start="new"]'
      : st.hasToTemper ? '[data-start="toTemper"]' : st.hasAnswer ? '[data-start^="answer:"]'
      : st.hasBegin ? '[data-start="begin"]' : null;
    if (!sel2) break;
    await ev(`(() => document.querySelector('${sel2}').click())()`);
    await sleep(160);
  }
  const edict = await ev(`(()=>{var e=document.querySelector('#edict');return e && !e.classList.contains('hidden');})()`);
  if (edict) { await ev(`(() => document.querySelector('[data-edict="close"]').click())()`); await sleep(200); }
  await sleep(400);
  /* 可选前置动作：例如打开万象面板 */
  const pre = process.argv[6];
  if (pre) { await ev(pre); await sleep(600); }

  /* 截图前冻住动效：captureBeyondViewport 会让 CSS 动画在合成阶段重新从 from 帧
   * 起跑，抓到的卡片会停在半透明状态（看上去像整块被水洗过，误判成配色问题）。 */
  await ev(`(() => { var s=document.createElement('style'); s.id='__freeze';
    s.textContent='*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}';
    document.head.appendChild(s); return 1; })()`);
  await sleep(200);

  const box = await ev(`(() => { var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null;
    el.scrollIntoView({ block: 'center' });
    var b = el.getBoundingClientRect();
    return { x: b.x + scrollX, y: b.y + scrollY, w: b.width, h: b.height }; })()`);
  if (!box) { console.error('未找到选择器：' + sel); process.exit(1); }
  await sleep(400);
  /* 大区域（>1200px 高）改 JPEG + 降倍率：PNG 的 base64 会撑爆 Node 内建
   * WebSocket 的单帧上限，Chrome 会直接掐断连接，表现为「静默失败」。 */
  const tall = box.h > 1200;
  const shot = await send('Page.captureScreenshot', {
    format: tall ? 'jpeg' : 'png', ...(tall ? { quality: 90 } : {}),
    captureBeyondViewport: true,
    clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: tall ? 1.2 : 2 }
  });
  const out = path.join(__dirname, 'shots', name + (tall ? '.jpg' : '.png'));
  if (!shot.result || !shot.result.data) { console.error('截图失败', JSON.stringify(shot).slice(0, 300)); process.exit(1); }
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out, Math.round(box.w) + 'x' + Math.round(box.h));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error(e); process.exit(1); });
