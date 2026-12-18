require('../scripts/local-env.cjs');
/* 九宫格人物图 → 9 张方形头像
 *
 * 用法：
 *   node design-preview/slice-portraits.cjs <九宫格png> <前缀> [crop] [size] [heal]
 *     crop  取景边长占单格高度的比例，默认 0.86（同时就是"从顶部往下裁多少"）
 *     size  输出边长，默认 256（72px 下 3.5 倍，够 retina）
 *     heal  1 = 修补第 9 格右下角的生图水印
 *
 * 生图工具会在整张图右下角压一枚水印，落点正好是第 9 格。
 * 9 格用同一套取景才能保证头像大小一致，所以不能给第 9 格单独放大裁切，
 * 只能就地修补：从水印正上方镜像一条布料贴下来，再糊住接缝。
 */
const fs = require('fs');
const path = require('path');
const PORT = 9223;
const ROOT = 'E:/codex/chuanqi/huangdi';
const PUB = path.join(ROOT, 'public/assets/portraits');
const OUTDIR = path.join(PUB, 'faces');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const [sheet, prefix, cropArg = '0.86', sizeArg = '256', healArg = '1'] = process.argv.slice(2);
  if (!sheet || !prefix) {
    console.error('用法: node design-preview/slice-portraits.cjs <九宫格png> <前缀> [crop] [size] [heal]');
    process.exit(1);
  }
  const CROP = Number(cropArg);
  const SIZE = Number(sizeArg);
  const HEAL = healArg !== '0';

  fs.mkdirSync(OUTDIR, { recursive: true });
  const raw = path.join(PUB, '_sheet.png');
  fs.copyFileSync(sheet, raw);

  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) throw new Error('CDP 未就绪（9223）');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  ws.onclose = () => { if (!done) { console.error('CDP 连接已关闭'); process.exit(1); } };
  let done = false;
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:5173/yujilu/?t=${Date.now()}` });
  await sleep(1200);

  const expr = `(async () => {
    const r = await fetch('/yujilu/assets/portraits/_sheet.png?t=${Date.now()}', { cache: 'no-store' });
    if (!r.ok) throw new Error('fetch ' + r.status);
    const bmp = await createImageBitmap(await r.blob());
    const W = bmp.width, H = bmp.height, cw = W / 3, ch = H / 3;
    const S = Math.round(ch * ${CROP});
    const tiles = [], healLog = [];
    for (let i = 0; i < 9; i++) {
      const col = i % 3, row = (i / 3) | 0;
      const sx = Math.round(col * cw + (cw - S) / 2), sy = Math.round(row * ch);
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, sx, sy, S, S, 0, 0, S, S);

      /* 水印修补（只对第 9 格）：生图工具把水印压在整张图右下角，
       * 落到格子里就是右下 21% × 42% 那一块，且形状压在肩线的斜边上。
       *
       * 做法：把洞口正上方两行像素逐列向下拉满——肩线是斜的，上方每列
       * 的颜色已经编码了"这一列是袍子还是纸"，向下拖就是自然延伸；
       * 因为取的就是紧邻上方，上缘接缝为零。最后轻微柔化掉竖条纹。 */
      if (${HEAL} && i === 8) {
        const bw = Math.round(S * 0.42), bh = Math.round(S * 0.21);
        const bx = S - bw, by = S - bh;
        /* 洞口上沿两行的逐列平均色 → 1px 高的色带 */
        const strip = document.createElement('canvas'); strip.width = bw; strip.height = 1;
        const stg = strip.getContext('2d');
        stg.drawImage(c, bx, by - 3, bw, 3, 0, 0, bw, 1);
        /* 拉伸填满洞口 */
        const fill = document.createElement('canvas'); fill.width = bw; fill.height = bh;
        const fg = fill.getContext('2d');
        fg.imageSmoothingQuality = 'high';
        fg.drawImage(strip, 0, 0, bw, bh);
        /* 1/2 缩小再放大：抹掉竖条纹，只留色调过渡 */
        const small = document.createElement('canvas');
        small.width = Math.max(2, bw >> 1); small.height = Math.max(2, bh >> 1);
        small.getContext('2d').drawImage(fill, 0, 0, small.width, small.height);
        g.imageSmoothingQuality = 'high';
        g.drawImage(small, 0, 0, small.width, small.height, bx, by, bw, bh);
        healLog.push(i + ': ' + bw + 'x' + bh + ' @' + bx + ',' + by);
      }

      const o = document.createElement('canvas'); o.width = ${SIZE}; o.height = ${SIZE};
      o.getContext('2d').drawImage(c, 0, 0, ${SIZE}, ${SIZE});
      tiles.push(o.toDataURL('image/jpeg', 0.9));
    }
    return JSON.stringify({ W, H, cw, ch, S, tiles, healLog });
  })()`;

  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  const obj = JSON.parse(r.result.result.value);

  let total = 0;
  obj.tiles.forEach((data, i) => {
    const buf = Buffer.from(data.split(',')[1], 'base64');
    const name = `${prefix}-${i + 1}.jpg`;
    fs.writeFileSync(path.join(OUTDIR, name), buf);
    total += buf.length;
    console.log(`  ✓ ${name.padEnd(18)} ${(buf.length / 1024).toFixed(1)} KB`);
  });
  fs.rmSync(raw, { force: true });
  console.log(`  源 ${obj.W}x${obj.H} 单格 ${obj.cw}x${obj.ch} 取景 ${obj.S}px → ${SIZE}px，共 ${(total / 1024).toFixed(0)} KB`);
  if (obj.healLog && obj.healLog.length) console.log('  水印修补: ' + obj.healLog.join(' | '));
  done = true;
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
