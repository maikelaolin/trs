/* ============================================================
 * 御极录 · 程序化 SVG 装饰组件库（本仓库原创，MIT）
 * ------------------------------------------------------------
 * 一组纯函数式的宫廷纹样构造器：回纹 / 云纹 / 方章 / 角饰 /
 * 徽记 / 品第 / 分隔。全部返回 SVG 字符串，不依赖 DOM 与三方包。
 * 风格与 svgkit.js / scenes.js 一致：中式几何化、扁平、无渐变、
 * 无外部资源，仅用 rect / circle / polygon / path 与纯色填充。
 * 配色取自 style.css 的 :root：朱红 #a32525 / 泥金 #d4a017 /
 * 米黄 #f7e9c9，统一由 DECOR_PALETTE 提供。
 * ============================================================ */
/* ---------- 1. 配色常量（冻结，供外部复用） ---------- */
const P = Object.freeze({
  red: '#a32525', redDeep: '#6d1717', redBright: '#c33a2c',
  gold: '#d4a017', goldLight: '#f5d77a', goldDeep: '#9c7210',
  cream: '#f7e9c9', cream2: '#ecd6a8', cream3: '#dfc48c',
  ink: '#3b2318', inkDim: '#75543b'
});
export const DECOR_PALETTE = P;
const SEAL_FONT = "'STKaiti','KaiTi','Kaiti SC','楷体','SimSun',serif"; // 篆意字体栈
/* ---------- 2. 通用工具：转义 / 数值兜底 / 颜色白名单 ---------- */
/* HTML 文本与属性转义，杜绝任何传入文本造成的注入 */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
/* 数值兜底：缺失/NaN 回退 def，并 clamp 到 [lo, hi]，绝不产出 NaN */
function num(v, def, lo, hi) {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
}
/* 数值格式化：保留两位小数，非法值归零，避免长浮点污染字符串 */
function f(n) {
  const x = Number(n);
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
}
/* 颜色白名单：仅接受 #hex / 命名色 / rgb()/rgba()，阻断引号尖括号注入 */
function safeColor(v, def) {
  if (typeof v !== 'string') return def;
  const c = v.trim();
  if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c)) return c;
  if (/^[a-zA-Z]+$/.test(c) || /^rgba?\([0-9.,%\s]+\)$/.test(c)) return c;
  return def;
}
/* 统一 SVG 外壳：xmlns / viewBox / 明确宽高 / preserveAspectRatio /
 * aria-hidden（装饰性）/ style；vbW、vbH 可指定独立设计坐标系 */
function svgWrap(w, h, body, fluid, vbW, vbH) {
  const style = fluid ? 'display:block;width:100%;height:auto' : 'display:block;max-width:100%;height:auto';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h +
    '" viewBox="0 0 ' + (vbW == null ? w : vbW) + ' ' + (vbH == null ? h : vbH) +
    '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" style="' + style + '">' + body + '</svg>';
}
/* 极简几何原语（内部受控 fill，均为清洗后颜色或调色板常量） */
function R(x, y, w, h, fill, extra) {
  return '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(w) + '" height="' + f(h) + '" fill="' + fill + '"' + (extra || '') + '/>';
}
function Ci(cx, cy, r, fill, extra) {
  return '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="' + fill + '"' + (extra || '') + '/>';
}
function Po(points, fill, extra) {
  return '<polygon points="' + points + '" fill="' + fill + '"' + (extra || '') + '/>';
}
function Ln(x1, y1, x2, y2, col, sw) {
  return '<path d="M' + f(x1) + ',' + f(y1) + ' L' + f(x2) + ',' + f(y2) + '" stroke="' + col + '" stroke-width="' + f(sw) + '" fill="none"/>';
}
/* 菱形（品第 / 云气 / 环饰通用），返回一段 path */
function dia(cx, cy, r, fill, extra) {
  return '<path d="M' + f(cx) + ',' + f(cy - r) + ' L' + f(cx + r) + ',' + f(cy) +
    ' L' + f(cx) + ',' + f(cy + r) + ' L' + f(cx - r) + ',' + f(cy) + ' Z" fill="' + fill + '"' + (extra || '') + '/>';
}
/* ---------- 3. huiwen：回纹 / 雷纹边框条（横向二方连续） ---------- */
export function huiwen(width, height, color) {
  const W = Math.round(num(width, 600, 24, 2048));
  const H = Math.round(num(height, 24, 8, 96));
  const col = safeColor(color, P.gold);
  const p = H * 0.16, sw = Math.max(1, H * 0.085), T = H;
  const count = Math.min(300, Math.ceil(W / T) + 1);
  let b = '';
  b += Ln(0, f(p * 0.5), W, f(p * 0.5), col, f(sw * 0.6));             // 上界线
  b += Ln(0, f(H - p * 0.5), W, f(H - p * 0.5), col, f(sw * 0.6));      // 下界线
  /* 逐单元绘制方螺旋「回」字，起点落在底线上，形成连续带 */
  for (let i = 0; i < count; i++) {
    const x = i * T, top = p, bot = H - p;
    const d = 'M' + f(x) + ',' + f(bot) +
      ' L' + f(x) + ',' + f(top) +
      ' L' + f(x + T - p) + ',' + f(top) +
      ' L' + f(x + T - p) + ',' + f(bot - p) +
      ' L' + f(x + p) + ',' + f(bot - p) +
      ' L' + f(x + p) + ',' + f(top + p * 1.4) +
      ' L' + f(x + T - p * 2.4) + ',' + f(top + p * 1.4);
    b += '<path d="' + d + '" stroke="' + col + '" stroke-width="' + f(sw) + '" fill="none" stroke-linejoin="miter" stroke-linecap="square"/>';
  }
  return svgWrap(W, H, b, true);
}
/* ---------- 4. cloudLine：如意云纹分隔线 ---------- */
export function cloudLine(width, color) {
  const W = Math.round(num(width, 600, 40, 2048));
  const H = 22, cy = H / 2, cx = W / 2;
  const col = safeColor(color, P.gold);
  const u = 8;
  let b = Ln(0, cy, W, cy, col, 1.2);                                     // 贯穿中线的细金线
  /* 中心实心如意头：左右对称三瓣云头，Q 曲线圆润收角 */
  const ruyi =
    'M' + f(cx) + ',' + f(cy - u) +
    ' L' + f(cx + u * 0.55) + ',' + f(cy - u * 0.55) +
    ' L' + f(cx + u * 1.5) + ',' + f(cy - u * 0.55) +
    ' Q' + f(cx + u * 1.85) + ',' + f(cy - u * 0.55) + ' ' + f(cx + u * 1.7) + ',' + f(cy) +
    ' Q' + f(cx + u * 1.85) + ',' + f(cy + u * 0.55) + ' ' + f(cx + u * 1.5) + ',' + f(cy + u * 0.55) +
    ' L' + f(cx + u * 0.55) + ',' + f(cy + u * 0.55) +
    ' L' + f(cx) + ',' + f(cy + u) +
    ' L' + f(cx - u * 0.55) + ',' + f(cy + u * 0.55) +
    ' L' + f(cx - u * 1.5) + ',' + f(cy + u * 0.55) +
    ' Q' + f(cx - u * 1.85) + ',' + f(cy + u * 0.55) + ' ' + f(cx - u * 1.7) + ',' + f(cy) +
    ' Q' + f(cx - u * 1.85) + ',' + f(cy - u * 0.55) + ' ' + f(cx - u * 1.5) + ',' + f(cy - u * 0.55) +
    ' L' + f(cx - u * 0.55) + ',' + f(cy - u * 0.55) + ' Z';
  b += '<path d="' + ruyi + '" fill="' + col + '"/>';
  b += dia(cx, cy, u * 0.3, P.cream, '');                                 // 中心镂空米黄宝珠
  /* 两侧对称、由近及远递减的云气菱点；窄幅时自动止步，避免出界 */
  for (let i = 1; i <= 3; i++) {
    const dx = u * (2.3 + i * 1.15);
    if (dx > cx - u) break;
    const s = u * (0.34 - i * 0.06), op = f(1 - i * 0.22);
    b += dia(cx - dx, cy, s, col, ' opacity="' + op + '"');
    b += dia(cx + dx, cy, s, col, ' opacity="' + op + '"');
  }
  return svgWrap(W, H, b, true);
}
/* ---------- 5. seal：朱红 / 泥金方章 ---------- */
/* 将 1~4 个篆意字符排布：单字居中 / 双字横排 / 三四字田字格 */
function sealText(chars, ink, cy) {
  const t = (x, y, ch, fs) => '<text x="' + f(x) + '" y="' + f(y) +
    '" font-family="' + SEAL_FONT + '" font-size="' + fs +
    '" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="' + ink + '">' + esc(ch) + '</text>';
  const n = chars.length;
  if (n === 1) return t(50, cy, chars[0], 54);
  if (n === 2) return t(31, cy, chars[0], 42) + t(69, cy, chars[1], 42);
  const cells = [[69, cy - 16], [69, cy + 16], [31, cy - 16], [31, cy + 16]]; // 右起竖读田字格
  return chars.slice(0, 4).map((c, i) => t(cells[i][0], cells[i][1], c, 32)).join('');
}
export function seal(text, size, opts) {
  const s = num(size, 64, 8, 512);
  const o = (opts && typeof opts === 'object') ? opts : {};
  const tone = o.tone === 'gold' ? 'gold' : 'red';
  /* rotate 支持数值角度或布尔（轻微倾斜），clamp 到 ±15° */
  let rot = 0;
  if (typeof o.rotate === 'number' && Number.isFinite(o.rotate)) rot = num(o.rotate, 0, -15, 15);
  else if (o.rotate === true) rot = -4;
  const sub = o.sub == null ? '' : esc(String(o.sub).slice(0, 12));
  const chars = Array.from(String(text == null ? '' : text).trim()).slice(0, 4);
  if (!chars.length) chars.push('印');
  /* red：朱红底金字；gold：泥金底朱字 */
  const theme = tone === 'gold'
    ? { bg: P.gold, edge: P.goldDeep, ink: P.redDeep, inner: P.redDeep }
    : { bg: P.red, edge: P.redDeep, ink: P.goldLight, inner: P.cream };
  let b = '<g transform="rotate(' + f(rot) + ' 50 50)">';
  b += R(4, 4, 92, 92, theme.bg, ' rx="2" stroke="' + theme.edge + '" stroke-width="2"'); // 外底留边防旋转裁切
  b += R(10, 10, 80, 80, 'none', ' stroke="' + theme.inner + '" stroke-width="1.2" opacity="0.85"'); // 内细框
  [[10, 10], [87, 10], [10, 87], [87, 87]].forEach(p => { b += R(p[0], p[1], 3, 3, theme.inner, ' opacity="0.8"'); }); // 四角印点
  b += sealText(chars, theme.ink, sub ? 42 : 50);                        // 有落款小字时主字上移
  if (sub) {
    b += Ln(18, 74, 82, 74, theme.inner, 0.8);
    b += '<text x="50" y="86" font-family="' + SEAL_FONT + '" font-size="9" text-anchor="middle" letter-spacing="1" fill="' + theme.ink + '">' + sub + '</text>';
  }
  b += '</g>';
  return svgWrap(s, s, b, false, 100, 100);
}
/* ---------- 6. cornerFrame：四角金线角饰（透明底，可叠加） ---------- */
/* 单个左上角：外 L 主骨 + 内平行细 L + 角点方 + 两臂端珠 */
function cornerUnit(u, col) {
  const a = u * 2.4, o = u * 0.45, sw = Math.max(1.2, u * 0.13), i2 = o + u * 0.55;
  return '' +
    '<path d="M' + f(o) + ',' + f(o + a) + ' V' + f(o) + ' H' + f(o + a) + '" fill="none" stroke="' + col + '" stroke-width="' + f(sw) + '"/>' +
    '<path d="M' + f(i2) + ',' + f(i2 + a * 0.6) + ' V' + f(i2) + ' H' + f(i2 + a * 0.6) + '" fill="none" stroke="' + col + '" stroke-width="' + f(sw * 0.5) + '" opacity="0.65"/>' +
    R(f(o - u * 0.16), f(o - u * 0.16), f(u * 0.32), f(u * 0.32), col, '') +
    Ci(f(o), f(o + a), f(sw * 0.85), col, '') + Ci(f(o + a), f(o), f(sw * 0.85), col, '');
}
export function cornerFrame(width, height, color) {
  const W = Math.round(num(width, 300, 24, 2048));
  const H = Math.round(num(height, 180, 24, 2048));
  const col = safeColor(color, P.gold);
  const u = num(Math.min(W, H) * 0.07, 14, 6, 30);
  const unit = cornerUnit(u, col);
  /* 一角四处镜像复用：右 / 下 / 右下，纯变换无 id、无副作用 */
  let b = '<g>' + unit + '</g>';
  b += '<g transform="translate(' + W + ',0) scale(-1,1)">' + unit + '</g>';
  b += '<g transform="translate(0,' + H + ') scale(1,-1)">' + unit + '</g>';
  b += '<g transform="translate(' + W + ',' + H + ') scale(-1,-1)">' + unit + '</g>';
  return svgWrap(W, H, b, false);
}
/* ---------- 7. medallion：圆形纹章 / 徽记 ---------- */
/* 按 kind 生成中心几何图案，未知 kind 退化为通用同心菱，绝不抛异常 */
function medalGlyph(kind, c, c2, red) {
  let g = '';
  switch (kind) {
    case 'wen':  /* 文：三片竹简 + 两道编绳 + 卷轴檐 */
      [-1, 0, 1].forEach(i => { g += R(50 + i * 11 - 3, 28, 6, 44, c, ' rx="1"'); });
      g += R(26, 25, 48, 3, c, ' rx="1"') + R(28, 40, 44, 3, c2, '') + R(28, 58, 44, 3, c2, '');
      break;
    case 'wu':   /* 武：宝剑（菱形刃 + 护手 + 柄 + 柄首） */
      g += Po('50,22 56,38 56,58 44,58 44,38', c, '');
      g += R(34, 58, 32, 5, c, ' rx="1"') + R(47, 63, 6, 12, c, '');
      g += Po('46,75 50,80 54,75 50,71', c2, '') + R(48.5, 30, 3, 24, c2, ' opacity="0.7"');
      break;
    case 'cai':  /* 财：方孔铜钱（外环 + 中心方孔镂空） */
      g += Ci(50, 50, 20, 'none', ' stroke="' + c + '" stroke-width="6"');
      g += R(43, 43, 14, 14, red, '') + R(43, 43, 14, 14, 'none', ' stroke="' + c2 + '" stroke-width="1.5"');
      break;
    case 'de':   /* 德：三重同心方菱，象征端方 */
      [22, 15, 8].forEach(r => { g += dia(50, 50, r, 'none', ' stroke="' + c + '" stroke-width="2.6"'); });
      g += dia(50, 50, 3.5, c2, '');
      break;
    case 'jun':  /* 君：冕冠 + 五串垂旒 */
      g += R(26, 27, 48, 5, c, ' rx="1"');
      g += Po('36,33 64,33 60,51 40,51', 'none', ' stroke="' + c + '" stroke-width="3"');
      for (let i = 0; i < 5; i++) { const x = 32 + i * 9; g += Ln(x, 32, x, 45, c, 1.4) + Ci(x, 47, 1.9, c2, ''); }
      break;
    default:     /* 兜底：通用同心菱 */
      [20, 12].forEach(r => { g += dia(50, 50, r, 'none', ' stroke="' + c + '" stroke-width="2.6"'); });
      g += dia(50, 50, 4, c2, '');
  }
  return g;
}
export function medallion(kind, size) {
  const s = num(size, 64, 8, 512);
  const c = P.cream, c2 = P.goldLight, red = P.red;
  let b = Ci(50, 50, 47, red, '');                                       // 朱红底
  b += Ci(50, 50, 47, 'none', ' stroke="' + P.gold + '" stroke-width="2.5"');       // 外金环
  b += Ci(50, 50, 41, 'none', ' stroke="' + P.goldLight + '" stroke-width="1" opacity="0.6"'); // 内细环
  b += medalGlyph(String(kind == null ? '' : kind), c, c2, red);
  [[50, 4], [96, 50], [50, 96], [4, 50]].forEach(p => { b += dia(p[0], p[1], 3, c2, ''); }); // 环上四方小菱
  return svgWrap(s, s, b, false, 100, 100);
}
/* ---------- 8. rankingPips：品第菱形标记条（已填充 / 未填充） ---------- */
export function rankingPips(n, max, size) {
  const m = Math.round(num(max, 5, 1, 48)), s = num(size, 16, 8, 512);
  const cur = Math.round(num(n, 0, 0, m)), step = s * 1.4;
  const W = f(step * m + s * 0.2), H = f(s), cy = f(s / 2), r = f(s * 0.4);
  let b = '';
  for (let i = 0; i < m; i++) {
    const cx = f(s * 0.7 + i * step);
    const d = 'M' + cx + ',' + f(cy - r) + ' L' + f(cx + r) + ',' + cy + ' L' + cx + ',' + f(cy + r) + ' L' + f(cx - r) + ',' + cy + ' Z';
    if (i < cur) {
      b += '<path d="' + d + '" fill="' + P.red + '" stroke="' + P.gold + '" stroke-width="' + f(s * 0.06) + '"/>';
      b += Ci(cx, cy, f(s * 0.09), P.goldLight, '');                     // 已填充：中心金点
    } else {
      b += '<path d="' + d + '" fill="' + P.cream2 + '" stroke="' + P.goldDeep + '" stroke-width="' + f(s * 0.06) + '" opacity="0.75"/>'; // 未填充：空心
    }
  }
  return svgWrap(W, H, b, true);
}
/* ---------- 9. divider：细金线 + 中点菱形分隔 ---------- */
export function divider(width, color) {
  const W = Math.round(num(width, 600, 40, 2048)), H = 12, cy = 6, cx = W / 2;
  const col = safeColor(color, P.gold);
  let b = '<path d="M0,' + cy + ' H' + W + '" stroke="' + col + '" stroke-width="1" fill="none" opacity="0.6"/>'; // 贯穿细线
  b += dia(cx, cy, 5.2, col, '') + dia(cx, cy, 2.4, P.cream, '');        // 中心主菱 + 米黄芯
  /* 两侧对称递减小菱；窄幅自动止步 */
  [16, 30, 44].forEach((dx, i) => {
    if (dx >= cx) return;
    const rr = 2.6 - i * 0.8;
    b += dia(cx - dx, cy, rr, col, ' opacity="0.85"') + dia(cx + dx, cy, rr, col, ' opacity="0.85"');
  });
  return svgWrap(W, H, b, true);
}
/* ---------- 10. decor：按名称分发（未知名称返回空串，绝不抛异常） ---------- */
export function decor(name, ...args) {
  try {
    switch (String(name == null ? '' : name)) {
      case 'huiwen':      return huiwen(...args);
      case 'cloudLine':   return cloudLine(...args);
      case 'seal':        return seal(...args);
      case 'cornerFrame': return cornerFrame(...args);
      case 'medallion':   return medallion(...args);
      case 'rankingPips': return rankingPips(...args);
      case 'divider':     return divider(...args);
      default:            return '';
    }
  } catch (e) { return ''; }
}
/* 聚合默认导出，便于 import DECOR from './decor.js' 整体取用 */
export default {
  DECOR_PALETTE, huiwen, cloudLine, seal, cornerFrame,
  medallion, rankingPips, divider, decor
};
