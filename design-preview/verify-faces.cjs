require('../scripts/local-env.cjs');
/* 生图头像验收：截四档尺寸的实际渲染
 *   node design-preview/verify-faces.cjs [输出前缀]
 * 依次截：御前名牌 54 / 官员表 44 / 站班 36（390 宽）/ 后宫女眷 44 / 献俘 72
 */
const fs = require('fs');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 9223;

async function main() {
  const prefix = process.argv[2] || 'faces';
  const only = process.argv[3] || '';   // 只跑其中一项，方便单独重截
  const { Engine: E } = await import('../src/engine.js');
  const { DATA } = await import('../src/data.js');

  /* 一份够用的存档：朝会中、后宫九人、八席齐备 */
  const base = E.newGame();
  base.inCourt = true;
  base.harem = DATA.consortNames.slice(0, 9).map((n, i) => ({
    id: 100 + i, name: n, title: i === 0 ? '皇后' : ['贵妃', '淑妃', '德妃', '贤妃', '昭仪', '婕妤', '美人', '才人'][i - 1],
    meili: 62 + i * 2, chongai: 48 + i
  }));

  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0, done = false;
  const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  ws.onclose = () => { if (!done) { console.error('CDP 关闭'); process.exit(1); } };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) console.error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result && r.result.result ? r.result.result.value : null;
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  async function visit(save, pre, width) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:5173/yujilu/?t=${Date.now()}` });
    await sleep(700);
    await ev(`(() => { try { localStorage.setItem('yujilu.save.v1', ${JSON.stringify(JSON.stringify(save))}); } catch(e){} location.reload(); return 1; })()`);
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      if (await ev(`(() => document.readyState === 'complete' && !!document.querySelector('#panel'))()`)) break;
    }
    for (let i = 0; i < 20; i++) {
      const st = await ev(`(() => { var s=document.querySelector('#startup'); return { hidden: s? s.classList.contains('hidden'):true,
        hasContinue: !!document.querySelector('[data-start="continue"]') }; })()`);
      if (!st || st.hidden) break;
      if (st.hasContinue) await ev(`(() => document.querySelector('[data-start="continue"]').click())()`);
      await sleep(180);
    }
    const edict = await ev(`(()=>{var e=document.querySelector('#edict');return e && !e.classList.contains('hidden');})()`);
    if (edict) { await ev(`(() => document.querySelector('[data-edict="close"]').click())()`); await sleep(150); }
    if (pre) { await ev(pre); await sleep(600); }
  }

  async function clip(sel, name) {
    await ev(`(() => { var s=document.createElement('style'); s.id='__freeze';
      s.textContent='*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}';
      if (!document.getElementById('__freeze')) document.head.appendChild(s); return 1; })()`);
    await ev(`(() => { var el=document.querySelector(${JSON.stringify(sel)}); if(el) el.scrollIntoView({block:'center'}); })()`);
    await sleep(300);
    const box = await ev(`(() => { var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null;
      var b=el.getBoundingClientRect(); return { x: b.x+scrollX, y: b.y+scrollY, w: b.width, h: b.height }; })()`);
    if (!box) { console.error('未找到 ' + sel); return; }
    /* 大图必须走 JPEG：高页 PNG 的 base64 会撑爆 CDP 的 WS 帧上限，连接直接断 */
    const big = box.h * 2 > 1600 || box.w * 2 > 1600;
    const r = await send('Page.captureScreenshot', {
      format: big ? 'jpeg' : 'png', quality: big ? 92 : undefined, captureBeyondViewport: true,
      clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: big ? 1.5 : 2 }
    });
    const buf = Buffer.from(r.result.data, 'base64');
    const out = path.join(__dirname, 'shots', name + (big ? '.jpg' : '.png'));
    fs.writeFileSync(out, buf);
    console.log(`  ✓ ${name}  ${Math.round(box.w)}x${Math.round(box.h)} @2x  ${(buf.length / 1024).toFixed(0)}KB`);
  }

  /* 1. 御前名牌 54px */
  const s1 = JSON.parse(JSON.stringify(base));
  s1.audiencePost = Object.keys(s1.officials)[0];
  await visit(s1, null, 1440);
  if (!only || only === 'audience') await clip('.court-audience', `${prefix}-audience-54`);

  /* 2. 官员表 44px */
  if (!only || only === 'table') await clip('table.tb', `${prefix}-table-44`);

  /* 3. 站班 36px（手机宽） */
  await visit(s1, null, 390);
  if (!only || only === 'lineup') await clip('.court-lineup', `${prefix}-lineup-36-390`);

  /* 4. 后宫女眷 44px */
  const s2 = JSON.parse(JSON.stringify(base));
  s2.inCourt = false;
  s2.period = 1;   /* 不在清晨才不会停在宣政殿提示页，才看得到舆图 */
  await visit(s2, `(() => { var b=document.querySelector('[data-goto="harem"]'); if(b) b.click(); return 1; })()`, 1440);
  if (!only || only === 'harem') await clip('#panel', `${prefix}-harem-44`);

  /* 5. 献俘 72px */
  const s3 = JSON.parse(JSON.stringify(base));
  s3.inCourt = false;
  s3.pending = { type: 'captive', girl: { name: '沈眉庄', meili: 87 }, country: '北朔' };
  await visit(s3, null, 1440);
  if (!only || only === 'captive') await clip('#modal', `${prefix}-captive-72`);

  done = true;
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
