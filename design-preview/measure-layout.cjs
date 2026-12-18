/* 量各视图的纵向长度：验证「一屏格局」是否成立。
 * 用法：node design-preview/measure-layout.cjs [宽=1440] [高=900]
 * 前置：node design-preview/serve-dist.cjs 5173（或 vite dev）+ chrome-local.sh
 */
require('../scripts/local-env.cjs');

const W = Number(process.argv[2] || 1440);
const H = Number(process.argv[3] || 900);
const BASE = 'http://127.0.0.1:5173/yujilu/';
const CDP = 'http://127.0.0.1:9223/json/list';
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(CDP)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 240));
    return r.result.result.value;
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  await send('Emulation.setTouchEmulationEnabled', { enabled: W < 700, maxTouchPoints: W < 700 ? 5 : 1 });
  await send('Page.navigate', { url: BASE });
  await sleep(1400);
  /* 把存档推到「清晨未上朝」，否则恢复出来可能是晌午的舆图，测不到待朝页与朝堂 */
  await js(`(() => {
    try {
      const k = 'yujilu.save.v1';
      const s = JSON.parse(localStorage.getItem(k) || '{}');
      s.period = 0; s.inCourt = false; s.pending = null; s.over = false;
      if (s.vitals) {
        s.vitals.tili = Math.max(s.vitals.tili || 0, 80);
        s.vitals.jiankang = Math.max(s.vitals.jiankang || 0, 80);
      }
      localStorage.setItem(k, JSON.stringify(s));
      return true;
    } catch (e) { return false; }
  })()`);
  await send('Page.reload');
  await sleep(1400);
  await js(`document.querySelector('#startup [data-start="continue"]')?.click()`);
  await sleep(400);
  await js(`document.querySelector('[data-edict="close"]')?.click()`);
  await sleep(250);

  const docH = () => js(`document.scrollingElement.scrollHeight`);
  const panelBlocks = () => js(`(() => {
    const p = document.querySelector('#panel');
    return Array.prototype.slice.call(p.children).map(function (el) {
      const r = el.getBoundingClientRect();
      return { cls: (el.className || '').toString().split(/\\s+/).filter(Boolean).slice(0, 2).join('.'), h: Math.round(r.height) };
    });
  })()`);

  const out = { viewport: H, w: W };

  /* 1. 舆图（或待朝）：不清晨就顺手推到晌午 */
  out.homeDoc = await docH();
  out.homeBlocks = await panelBlocks();

  /* 2. 朝堂 */
  const started = await js(`(() => { const b = document.querySelector('[data-act="holdCourt"]'); if (!b) return false; b.click(); return true; })()`);
  await sleep(600);
  if (!started) {
    /* 不在清晨：罢朝一次推进时段，再上朝 */
    await js(`document.querySelector('[data-act="skipCourt"]')?.click()`);
    await sleep(400);
    await js(`document.querySelector('[data-act="holdCourt"]')?.click()`);
    await sleep(500);
  }
  out.courtDoc = await docH();
  out.courtBlocks = await panelBlocks();
  out.courtParts = await js(`(() => {
    const pick = s => { const e = document.querySelector(s); if (!e) return null; return Math.round(e.getBoundingClientRect().height); };
    const cards = document.querySelectorAll('#decreePanel .decree-card');
    const scroll = document.querySelector('.decree-scroll');
    const cols = scroll ? getComputedStyle(scroll).gridTemplateColumns.split(' ').length : 0;
    return {
      stage: pick('.court-stage'), h2: pick('.court-h2'), lineup: pick('.court-lineup'),
      decrees: pick('#decreePanel'), deptBar: pick('.dept-bar'),
      decreeCols: cols,
      decreeCardH: cards.length ? Math.round(cards[0].getBoundingClientRect().height) : 0,
      deptBtns: document.querySelectorAll('.dept-btn').length
    };
  })()`);

  /* 3. 部务弹窗 */
  await js(`document.querySelector('[data-act="openDept"][data-dept="li"]')?.click()`);
  await sleep(500);
  out.dept = await js(`(() => {
    const box = document.querySelector('#modal .box');
    if (!box) return null;
    const main = box.querySelector('.dept-main');
    return {
      boxH: Math.round(box.getBoundingClientRect().height),
      boxScroll: box.scrollHeight,
      mainScroll: main ? main.scrollHeight : 0,
      mainClient: main ? main.clientHeight : 0,
      navBtns: box.querySelectorAll('.dept-nav-btn').length
    };
  })()`);
  await js(`document.querySelector('#modal .actions .btn')?.click()`);
  await sleep(250);

  /* 4. 万象 */
  await js(`document.querySelector('[data-cmd="systems"]')?.click()`);
  await sleep(600);
  out.sys = await js(`(() => {
    const box = document.querySelector('#modal .box');
    if (!box) return null;
    const col = box.querySelector('.sys-sections');
    const nav = box.querySelector('.sys-nav');
    const secs = Array.prototype.slice.call(box.querySelectorAll('.sys-section'));
    return {
      boxH: Math.round(box.getBoundingClientRect().height),
      boxScroll: box.scrollHeight,
      colClient: col ? col.clientHeight : 0,
      colScroll: col ? col.scrollHeight : 0,
      navBtns: nav ? nav.querySelectorAll('.sys-nav-btn').length : 0,
      secs: secs.map(s => ({ id: s.getAttribute('data-sysid'), h: s.scrollHeight }))
    };
  })()`);
  /* 逐个系统量内容列高度（切换不重建，量的是最新高度） */
  out.sysPerTab = [];
  const ids = (out.sys && out.sys.secs || []).map(s => s.id);
  for (const sid of ids) {
    const ok = await js(`(() => { const b = document.querySelector('.sys-nav-btn[data-systab="${sid}"]'); if (!b) return false; b.click(); return true; })()`);
    if (!ok) continue;
    await sleep(220);
    const h = await js(`(() => { const c = document.querySelector('.sys-sections'); return c ? c.scrollHeight : 0; })()`);
    out.sysPerTab.push([sid, h]);
  }
  await js(`document.querySelector('#modal .actions .btn')?.click()`);
  await sleep(200);

  /* 5. 侧栏 */
  out.side = await js(`(() => {
    const s = document.querySelector('#sidebar');
    const r = s.getBoundingClientRect();
    const cs = getComputedStyle(s);
    return { h: Math.round(r.height), top: Math.round(r.top + scrollY), sticky: cs.position, maxH: cs.maxHeight };
  })()`);

  /* 人读版 */
  const fmt = n => Math.round(n) + 'px';
  console.log('\n══ ' + W + '×' + H + ' ══');
  console.log('视口可用 ' + fmt(H) + ' · 一屏判据：文档 ≤ ' + fmt(H));
  const verdict = (name, doc) => {
    const screens = (doc / H).toFixed(2);
    const flag = doc <= H ? '一屏 ✓' : doc <= H * 1.15 ? '略超 ' + fmt(doc - H) : '超 ' + fmt(doc - H);
    console.log('  ' + name.padEnd(8) + fmt(doc).padStart(7) + '  ' + screens + ' 屏   ' + flag);
  };
  verdict('舆图', out.homeDoc);
  verdict('朝堂', out.courtDoc);
  console.log('  朝堂分块: ' + out.courtBlocks.map(b => (b.cls || '?') + ' ' + b.h).join(' | '));
  const cp = out.courtParts || {};
  console.log('  舞台 ' + cp.stage + ' · 标题 ' + cp.h2 + ' · 站班 ' + cp.lineup +
    ' · 政务 ' + cp.decrees + '（' + cp.decreeCols + ' 列 / 卡高 ' + cp.decreeCardH + '）· 部入口 ' + cp.deptBar +
    '（' + cp.deptBtns + ' 钮）');
  if (out.dept) console.log('  部务弹窗: 框 ' + fmt(out.dept.boxH) + ' / 框内容 ' + fmt(out.dept.boxScroll) +
    ' · 右列 ' + fmt(out.dept.mainClient) + ' 可视 / ' + fmt(out.dept.mainScroll) + ' 内容 · ' + out.dept.navBtns + ' 页签');
  if (out.sys) {
    console.log('  万象: 框 ' + fmt(out.sys.boxH) + ' / 内容 ' + fmt(out.sys.boxScroll) +
      ' · 内容列 ' + fmt(out.sys.colClient) + ' 可视 / ' + fmt(out.sys.colScroll) + ' 内容 · 左导航 ' + out.sys.navBtns + ' 项');
    console.log('  各系统内容列: ' + out.sysPerTab.map(([k, h]) => k + ' ' + h).join(', '));
  }
  console.log('  侧栏: ' + fmt(out.side.h) + ' · position=' + out.side.sticky + ' · max-height=' + out.side.maxH);

  ws.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
