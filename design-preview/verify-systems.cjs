require('../scripts/local-env.cjs');
/* ============================================================================
 * 御极录 · 「万象 · 朝野诸务」系统总线 通用浏览器集成验收
 *
 * 前置（由调用方/主 agent 准备，本脚本只负责 CDP 连接与验收）：
 *   1) dev server: npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
 *   2) 无头 Chrome: bash scripts/chrome-local.sh <profile>   （远程调试端口 9223）
 *   启动 shell 前先执行 `source /e/codex/chuanqi/env.sh`
 *   脚本不管理 Chrome / dev server 进程，结束时仅关闭自身 WebSocket。
 *
 * 用法：
 *   node design-preview/verify-systems.cjs                          # 默认测 9 个系统（DEFAULT_IDS）
 *   node design-preview/verify-systems.cjs cards factions children events exams warfare diplomacy
 *   node design-preview/verify-systems.cjs exams warfare diplomacy   # 只测新增模块
 *   缺的模块（弹窗中无对应 data-sys 按钮）一律标 SKIP，不判 FAIL。
 *
 * 依赖：Node >= 22 内置全局 fetch / WebSocket，不依赖任何第三方包。
 * 产物：design-preview/shots/systems-<视口>-<时间戳>.png
 * 复用自旧版 verify-systems.cjs / verify-candidates.cjs 的 CDP 连接方式。
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const SHOTS = path.join(__dirname, 'shots');
const BASE_URL = 'http://127.0.0.1:5173/yujilu/';
const CDP_LIST = 'http://127.0.0.1:9223/json/list';
const DEFAULT_IDS = ['cards', 'factions', 'children', 'events', 'exams', 'warfare', 'diplomacy', 'treasury', 'goals'];
const VIEWPORTS = [[1440, 900], [768, 1024], [390, 844]];
const CMD_TIMEOUT = 15000;   // 单条 CDP 命令超时，避免脚本挂死
const LOAD_TIMEOUT = 15000;  // 等待 Page.loadEventFired 超时
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 待测系统 id：命令行参数优先；无参数时用默认 7 项
const argIds = process.argv.slice(2).filter(s => s && !s.startsWith('--') && /^[A-Za-z][A-Za-z0-9_-]*$/.test(s));
const IDS = argIds.length ? argIds : DEFAULT_IDS;

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });

  /* ---------- 连接 CDP（带重试） ---------- */
  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await (await fetch(CDP_LIST)).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) {
    console.error('[致命] 无法连接 Chrome CDP http://127.0.0.1:9223 ，请先启动无头 Chrome（scripts/chrome-local.sh）');
    process.exit(2);
  }
  const page = targets.find(t => t.type === 'page');
  if (!page) { console.error('[致命] 9223 上无可用 page target'); process.exit(2); }

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP WebSocket 连接失败')); });

  let seq = 0;
  const pending = new Map();
  const issues = [];        // { phase, kind, text } —— 收集 JS 异常 / 控制台 error
  const loadWaiters = [];
  let phase = 'init';

  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      clearTimeout(p.timer);
      pending.delete(m.id);
      p.resolve(m);
      return;
    }
    if (m.method === 'Page.loadEventFired') {
      loadWaiters.splice(0).forEach(f => f());
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = (m.params && m.params.exceptionDetails) || {};
      issues.push({ phase, kind: 'exception', text: ((d.text || '') + ' ' + ((d.exception && d.exception.description) || '')).trim().slice(0, 300) });
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
      const txt = (m.params.args || []).map(a => (a.value !== undefined ? a.value : (a.description || a.type || ''))).join(' ');
      issues.push({ phase, kind: 'console', text: String(txt).slice(0, 300) });
    }
  };

  // 每条 CDP 命令都带超时保护
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++seq;
    const timer = setTimeout(() => {
      if (pending.has(i)) { pending.delete(i); reject(new Error('CDP 命令超时: ' + method)); }
    }, CMD_TIMEOUT);
    pending.set(i, { resolve, timer });
    ws.send(JSON.stringify({ id: i, method, params }));
  });

  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    const res = (r && r.result) || {};
    if (res.exceptionDetails) {
      issues.push({ phase, kind: 'eval', text: 'evaluate 抛异常: ' + (res.exceptionDetails.text || '') });
      return undefined;
    }
    return res.result ? res.result.value : undefined;
  };
  const waitLoad = () => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('等待 Page.loadEventFired 超时')), LOAD_TIMEOUT);
    loadWaiters.push(() => { clearTimeout(t); resolve(); });
  });
  // 选择器用 JSON.stringify 注入，避免引号/特殊字符破坏表达式
  const click = async sel => ev('(()=>{var b=document.querySelector(' + JSON.stringify(sel) + ');if(b){b.click();return "ok";}return "missing";})()');

  /* ---------- 浏览器端快照 / 断言表达式 ---------- */
  const SNAPSHOT = `(() => {
    var m = document.querySelector('#modal');
    var body = document.body;
    var panel = document.querySelector('#panel');
    var bt = body ? (body.innerText || '').trim().length : 0;
    var pl = panel ? panel.innerHTML.length : 0;
    return {
      modalExists: !!m,
      modalHidden: m ? m.classList.contains('hidden') : true,
      modalLen: m ? m.innerHTML.length : 0,
      modalStamp: m ? m.innerHTML.length + '|' + m.innerHTML.slice(0, 160) : 'none',
      sections: document.querySelectorAll('.sys-section').length,
      sysBtns: document.querySelectorAll('[data-sys]').length,
      bodyTextLen: bt,
      panelLen: pl,
      whiteScreen: bt < 10 || pl < 50
    };
  })()`;

  // 取某 id 的首个 data-sys 按钮，反查所在 sys-section，并剥离 h3/顶层 sys-desc 得到纯 panel HTML
  const detailExpr = pfx => `(() => {
    var p = ${JSON.stringify(pfx)};
    var all = Array.prototype.slice.call(document.querySelectorAll('[data-sys]'));
    var mine = all.filter(function(x){ return (x.getAttribute('data-sys')||'').indexOf(p)===0; });
    if (!mine.length) return { btnCountAll: 0 };
    var b = mine[0];
    var sec = b.closest ? b.closest('.sys-section') : null;
    var panelLen = 0;
    if (sec) {
      var clone = sec.cloneNode(true);
      Array.prototype.slice.call(clone.children).forEach(function(ch){
        if (ch.tagName === 'H3' || (ch.classList && ch.classList.contains('sys-desc'))) clone.removeChild(ch);
      });
      panelLen = clone.innerHTML.trim().length;
    }
    return {
      btnCountAll: mine.length,
      hasSection: !!sec,
      sectionTextLen: sec ? (sec.innerText || '').trim().length : 0,
      panelHTMLLen: panelLen,
      btnCountInSection: sec ? sec.querySelectorAll('[data-sys]').length : 0,
      firstAction: b.getAttribute('data-sys')
    };
  })()`;

  const clickSysExpr = pfx => `(() => {
    var p = ${JSON.stringify(pfx)};
    var all = Array.prototype.slice.call(document.querySelectorAll('[data-sys]'));
    var b = all.filter(function(x){ return (x.getAttribute('data-sys')||'').indexOf(p)===0; })[0];
    if (!b) return 'missing';
    b.click();
    return b.getAttribute('data-sys');
  })()`;

  /* ---------- 启动流程：新登基 → 年号/难度 → 3 道性格题 → 开始登基 → 关奏报 ---------- */
  async function completeStartup() {
    phase = 'startup';
    let steps = 0;
    for (let i = 0; i < 20; i++) {
      const st = await ev(`(() => {
        var s = document.querySelector('#startup');
        return {
          hidden: s ? s.classList.contains('hidden') : true,
          hasNew: !!document.querySelector('[data-start="new"]'),
          hasToTemper: !!document.querySelector('[data-start="toTemper"]'),
          hasAnswer: document.querySelectorAll('[data-start^="answer:"]').length,
          hasBegin: !!document.querySelector('[data-start="begin"]'),
          hasContinue: !!document.querySelector('[data-start="continue"]')
        };
      })()`);
      if (!st || st.hidden) break;
      let r;
      if (st.hasNew) r = 'new';
      else if (st.hasToTemper) r = 'toTemper';
      else if (st.hasAnswer) r = 'answer';
      else if (st.hasBegin) r = 'begin';
      else if (st.hasContinue) r = 'continue';
      else break;
      const sel = r === 'answer' ? '[data-start^="answer:"]'
        : r === 'continue' ? '[data-start="continue"]'
          : '[data-start="' + r + '"]';
      await click(sel);
      steps++;
      await sleep(180);
    }
    const edictSeen = await ev(`(()=>{var e=document.querySelector('#edict');return e? !e.classList.contains('hidden'):false;})()`);
    if (edictSeen) { await click('[data-edict="close"]'); await sleep(200); }
    const m = await ev(`(()=>{
      var s=document.querySelector('#startup');
      var p=document.querySelector('#panel');
      return { startupHidden: s? s.classList.contains('hidden'): true, panelLen: p? p.innerHTML.length:0, bodyTextLen:(document.body.innerText||'').trim().length };
    })()`);
    return Object.assign({ steps, edictSeen: !!edictSeen }, m || {});
  }

  async function openModal() {
    phase = 'open-modal';
    const r = await click('[data-cmd="systems"]');
    await sleep(450);
    // modal() 会 focus 到底部「退下」按钮，长弹窗可能被滚到底部；截图前归零以展示弹窗顶部
    await ev("(()=>{var m=document.querySelector('#modal');if(!m)return 0;[m,m.querySelector('.box'),m.querySelector('.body')].forEach(function(e){if(e)e.scrollTop=0;});window.scrollTo(0,0);return 1;})()");
    return Object.assign({ click: r }, (await ev(SNAPSHOT)) || {});
  }

  /* ---------- 单系统验收 ---------- */
  async function verifySystem(id) {
    phase = 'sys:' + id;
    const pfx = id + '|';
    const before = await ev(SNAPSHOT);
    const detail = await ev(detailExpr(pfx));
    if (!detail || !detail.btnCountAll) {
      return { id, status: 'SKIP', reason: '弹窗中无 data-sys="' + id + '|..." 按钮（模块未注册或面板未提供按钮）' };
    }
    const errBefore = issues.length;
    // 给当前弹窗 .box 打标记：closeModal()+showSystemsModal() 会销毁重建 .box，标记随之消失
    await ev("(()=>{var b=document.querySelector('#modal .box');if(!b)return false;b.setAttribute('data-verify-open','1');return true;})()");
    const clicked = await ev(clickSysExpr(pfx));
    await sleep(500);
    const after = await ev(SNAPSHOT);
    // 标记消失 == 弹窗 DOM 被重建 ==「重新打开」（比 innerHTML 是否变化更精确）
    const rebuilt = await ev("(()=>{var b=document.querySelector('#modal .box');return b? !b.hasAttribute('data-verify-open'):null;})()");
    const errDelta = issues.length - errBefore;
    const modalChanged = (before && after) ? before.modalStamp !== after.modalStamp : false;
    const checks = [
      ['存在 sys-section', !!detail.hasSection],
      ['面板 HTML 非空', detail.panelHTMLLen > 0],
      ['区块内 >=1 个 data-sys 按钮', detail.btnCountInSection >= 1],
      ['首个按钮可点击', !!clicked && clicked !== 'missing'],
      ['弹窗重新打开(可见且内容非空)', !!(after && !after.modalHidden && after.modalLen > 0)],
      ['弹窗 DOM 已重建', rebuilt === true],
      ['无 JS 异常/控制台错误', errDelta === 0],
      ['页面未白屏', !!(after && !after.whiteScreen)]
    ];
    const bad = checks.filter(c => !c[1]).map(c => c[0]);
    return {
      id, status: bad.length ? 'FAIL' : 'PASS',
      reason: bad.join('；'),
      metrics: {
        buttons: detail.btnCountAll,
        section: detail.hasSection,
        panelHTML: detail.panelHTMLLen,
        firstAction: clicked,
        modalVisible: after ? !after.modalHidden : false,
        rebuilt,
        modalChanged,
        errDelta,
        whiteScreen: after ? after.whiteScreen : true
      }
    };
  }

  async function shot(w, h) {
    phase = 'shot:' + w + 'x' + h;
    // 弹窗为视口内固定遮罩，按视口截取即可（captureBeyondViewport: false）
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const data = r && r.result && r.result.data;
    if (!data) return null;
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const name = 'systems-' + w + 'x' + h + '-' + ts + '.png';
    const full = path.join(SHOTS, name);
    fs.writeFileSync(full, Buffer.from(data, 'base64'));
    return full;
  }

  /* ---------- 主流程：三档视口，1440 下做系统验收 ---------- */
  await send('Page.enable');
  await send('Runtime.enable');

  const results = [];
  const shots = [];
  const boot = [];

  for (const [w, h] of VIEWPORTS) {
    phase = 'navigate:' + w + 'x' + h;
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    loadWaiters.length = 0;
    const p1 = waitLoad();
    await send('Page.navigate', { url: BASE_URL });
    await p1;                                   // 等 load
    await sleep(400);
    const cleared = await ev('(()=>{try{localStorage.clear();}catch(e){}return 1;})()'); // 清档
    loadWaiters.length = 0;
    const p2 = waitLoad();
    await send('Page.reload', { ignoreCache: false });                                     // reload
    await p2;                                   // 等 load
    await sleep(700);

    const st = await completeStartup();        // 完成启动流程直到主界面
    const om = await openModal();              // 点击「万象」打开弹窗
    boot.push({ vp: w + 'x' + h, cleared, startup: st, modal: om });

    shots.push({ vp: w + 'x' + h, path: await shot(w, h) });

    if (w === 1440) {
      for (const id of IDS) results.push(await verifySystem(id));
    }
  }

  ws.close();

  /* ---------- 报告 ---------- */
  const line = '='.repeat(62);
  console.log('\n' + line);
  console.log('御极录 · 万象系统总线 浏览器集成验收');
  console.log(line);
  console.log('页面       : ' + BASE_URL);
  console.log('待测系统   : ' + IDS.join(' ') + (argIds.length ? '' : '（无命令行参数，默认 7 项）'));
  console.log('视口       : ' + VIEWPORTS.map(v => v[0] + 'x' + v[1]).join(' / '));
  console.log('-'.repeat(62));
  for (const b of boot) {
    console.log('[启动 ' + b.vp + '] 启动层步数=' + b.startup.steps +
      ' 清档=' + (b.cleared === 1 ? 'ok' : '?') +
      ' startupHidden=' + b.startup.startupHidden +
      ' 主界面panelLen=' + b.startup.panelLen +
      ' 奏报=' + (b.startup.edictSeen ? '已关闭' : '无') +
      ' | 万象按钮=' + b.modal.click +
      ' sys-section=' + b.modal.sections +
      ' data-sys按钮=' + b.modal.sysBtns +
      ' modalLen=' + b.modal.modalLen);
  }
  console.log('-'.repeat(62));
  for (const r of results) {
    if (r.status === 'SKIP') {
      console.log('[SKIP] ' + r.id.padEnd(10) + ' ' + r.reason);
    } else {
      const m = r.metrics;
      console.log('[' + r.status + '] ' + r.id.padEnd(10) +
        ' 按钮=' + m.buttons + ' section=' + (m.section ? '有' : '无') +
        ' 面板HTML=' + m.panelHTML + 'B' +
        ' 点击=' + m.firstAction +
        ' | 弹窗可见=' + (m.modalVisible ? '是' : '否') +
        ' 弹窗重建=' + (m.rebuilt === true ? '是' : (m.rebuilt === false ? '否' : '?')) +
        ' 新增异常=' + m.errDelta +
        ' 白屏=' + (m.whiteScreen ? '是' : '否') +
        (r.reason ? '  <<< ' + r.reason : ''));
    }
  }
  console.log('-'.repeat(62));
  const cnt = s => results.filter(r => r.status === s).length;
  console.log('汇总: PASS=' + cnt('PASS') + '  SKIP=' + cnt('SKIP') + '  FAIL=' + cnt('FAIL'));
  const ne = issues.filter(i => i.kind === 'exception').length;
  const nc = issues.filter(i => i.kind === 'console').length;
  const nv = issues.filter(i => i.kind === 'eval').length;
  console.log('控制台错误 / JS 异常总数: ' + issues.length +
    '  (Runtime.exceptionThrown=' + ne + ', console.error=' + nc + ', evaluate异常=' + nv + ')');
  if (issues.length) {
    console.log('  明细（最多 20 条）:');
    issues.slice(0, 20).forEach(i => console.log('   · 【' + i.phase + '】' + i.kind + ': ' + i.text));
  }
  console.log('-'.repeat(62));
  console.log('截图（design-preview/shots/）:');
  for (const s of shots) console.log('  [' + s.vp + '] ' + (s.path || '（截图失败）'));
  console.log(line);
  console.log('说明: 本脚本不管理 Chrome(9223) / dev server(5173) 进程；如为本次验收临时启动，请由调用方关闭。');
  console.log(line + '\n');

  if (cnt('FAIL') > 0) process.exitCode = 1;
}

main().catch(e => {
  console.error('[验收脚本异常] ' + ((e && e.stack) || e));
  process.exit(2);
});
