require('../scripts/local-env.cjs');
/* 批量场景图处理：裁掉生图工具右下角水印、统一压成 JPEG。
 * 复用 Chrome CDP 的 canvas 编码，纯本地、零依赖。
 * 输入：design-preview/gen/<key>/*.png   输出：public/assets/scenes/<key>.jpg
 */
const fs = require('fs');
const path = require('path');
const GEN = 'E:/codex/chuanqi/huangdi/design-preview/gen';
const OUT = 'E:/codex/chuanqi/huangdi/public/assets/scenes';
const RAW = path.join(OUT, '_raw.png');
const PORT = 9223;
const CROP = 0.86;   // 去掉底部 14%（工具水印所在区域）
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const keys = fs.readdirSync(GEN).filter(k => fs.statSync(path.join(GEN, k)).isDirectory());
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) throw new Error('CDP 未就绪');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1500);

  let done = 0;
  for (const key of keys) {
    const dir = path.join(GEN, key);
    const png = fs.readdirSync(dir).find(f => f.toLowerCase().endsWith('.png'));
    if (!png) { console.log(`  ! ${key}: 无 PNG，跳过`); continue; }
    fs.copyFileSync(path.join(dir, png), RAW);

    const expr = `(async () => {
      const r = await fetch('/yujilu/assets/scenes/_raw.png?k=${key}', { cache: 'no-store' });
      if (!r.ok) throw new Error('fetch ' + r.status);
      const bmp = await createImageBitmap(await r.blob());
      const H = Math.round(bmp.height * ${CROP});
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = H;
      c.getContext('2d').drawImage(bmp, 0, 0, bmp.width, H, 0, 0, bmp.width, H);
      return JSON.stringify({ w: bmp.width, h: H, data: c.toDataURL('image/jpeg', 0.86) });
    })()`;
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(key + ': ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    const obj = JSON.parse(r.result.result.value);
    const buf = Buffer.from(obj.data.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, key + '.jpg'), buf);
    console.log(`  ✓ ${key.padEnd(12)} ${obj.w}x${obj.h}  ${(buf.length / 1024).toFixed(0)} KB`);
    done++;
  }
  fs.rmSync(RAW, { force: true });
  console.log(`共处理 ${done} / ${keys.length} 张`);
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
