/* ============================================================
 * 御极录 · 结局「一生曲线」程序化 SVG 图表组件（本仓库原创，MIT）
 * ------------------------------------------------------------
 * 供结局页 renderEnding() 组合出可回顾的生涯感：多序列折线 /
 * 迷你走势 / 五维雷达 / 横向条形小结。全部为纯函数，返回 SVG
 * 字符串，不依赖 DOM、第三方包与任何外部资源。
 * 风格与 svgkit.js / decor.js / style.css 一致：中式宫廷、扁平
 * 几何、金线细描、米黄底、朱红与泥金点缀；配色取自 :root 设计
 * 变量。图表样式为本院自创，不临摹任何竞品图表（雷达图尤甚）。
 * ============================================================ */
/* ---------- 1. 配色常量（冻结，供外部复用） ---------- */
const BASE = {
  red: '#a32525', redDeep: '#6d1717', redBright: '#c33a2c', // 朱红系
  gold: '#d4a017', goldLight: '#f5d77a', goldDeep: '#9c7210', // 泥金系
  cream: '#f7e9c9', cream2: '#ecd6a8', cream3: '#dfc48c',     // 米黄系
  ink: '#3b2318', inkDim: '#75543b',                           // 深褐文字
  good: '#2c7a4b', bad: '#b52a20', warn: '#b8790f', jade: '#2f7059',
  grid: '#d9bd7e', axis: '#b08a3c'                             // 淡金网格 / 暗金轴（原创调）
};
/* 多序列默认取色：朱红→玉青→褐金→深红→竹绿→茶褐，循环使用 */
const SERIES = Object.freeze([
  '#a32525', '#2f7059', '#b8790f', '#6d1717', '#2c7a4b', '#8e6b4c'
]);
export const CHART_PALETTE = Object.freeze(Object.assign({}, BASE, { series: SERIES }));
const P = CHART_PALETTE;                 // 文件内短别名
const FONT = "'STKaiti','KaiTi','Kaiti SC','楷体','SimSun',serif"; // 楷体栈
/* ---------- 2. 通用工具：转义 / 数值兜底 / 颜色白名单 ---------- */
/* 文本与属性转义：阻断 & < > " ' 造成的注入 */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
/* 区间钳制，所有几何坐标都经它约束，杜绝越界与异常值 */
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
/* 单值转有限数：null/undefined/空串/NaN/非数字符串统一回退 fb */
function toNum(v, fb) {
  const d = Number.isFinite(fb) ? fb : 0;
  if (v === null || v === undefined || v === '') return d;
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}
/* 数值兜底 + clamp 到 [lo, hi]；lo/hi 缺省时用无穷界 */
function num(v, def, lo, hi) {
  const d = Number.isFinite(def) ? def : 0;
  const lo2 = Number.isFinite(lo) ? lo : -Infinity;
  const hi2 = Number.isFinite(hi) ? hi : Infinity;
  return clamp(toNum(v, d), lo2, hi2);
}
/* 布尔选项：未传用默认值，显式 false / 0 生效 */
function flag(v, def) { return (v === undefined || v === null) ? def : Boolean(v); }
/* 数值格式化：保留两位小数，并钳制到 ±1e7，绝不产出 NaN / Infinity 字符串 */
function f(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  const r = Math.round(x * 100) / 100;
  return Number.isFinite(r) ? clamp(r, -1e7, 1e7) : 0;
}
/* 颜色白名单：仅接受 #hex / 命名色 / rgb()/rgba()，阻断尖括号引号注入 */
function safeColor(v, def) {
  if (typeof v !== 'string') return def;
  const c = v.trim();
  if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c)) return c;
  if (/^[a-zA-Z]+$/.test(c) || /^rgba?\([0-9.,%\s]+\)$/.test(c)) return c;
  return def;
}
/* 任意数组 → 有限数值数组；null/NaN/非数字符串回退 fb，绝不抛异常 */
function toValues(arr, fb) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length; i++) out.push(toNum(arr[i], fb));
  return out;
}
/* ---------- 3. SVG 外壳与几何原语 ---------- */
/* 统一外壳：xmlns / viewBox / 明确宽高 / preserveAspectRatio /
 * aria-hidden（装饰性）/ 内联样式；vbW、vbH 可指定独立设计坐标系 */
function svgWrap(w, h, body, fluid, vbW, vbH) {
  const style = fluid ? 'display:block;width:100%;height:auto' : 'display:block;max-width:100%;height:auto';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + f(w) + '" height="' + f(h) +
    '" viewBox="0 0 ' + f(vbW == null ? w : vbW) + ' ' + f(vbH == null ? h : vbH) +
    '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" style="' + style + '">' + body + '</svg>';
}
function R(x, y, w, h, fill, extra) {
  return '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(w) + '" height="' + f(h) +
    '" fill="' + fill + '"' + (extra || '') + '/>';
}
function Ci(cx, cy, r, fill, extra) {
  return '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="' + fill + '"' + (extra || '') + '/>';
}
function Po(points, fill, extra) {
  return '<polygon points="' + points + '" fill="' + fill + '"' + (extra || '') + '/>';
}
function Ln(x1, y1, x2, y2, col, sw, extra) {
  return '<path d="M' + f(x1) + ',' + f(y1) + ' L' + f(x2) + ',' + f(y2) +
    '" stroke="' + col + '" stroke-width="' + f(sw) + '" fill="none"' + (extra || '') + '/>';
}
/* 菱形（末点 / 图例 / 雷达顶点通用） */
function dia(cx, cy, r, fill, extra) {
  return '<path d="M' + f(cx) + ',' + f(cy - r) + ' L' + f(cx + r) + ',' + f(cy) +
    ' L' + f(cx) + ',' + f(cy + r) + ' L' + f(cx - r) + ',' + f(cy) + ' Z" fill="' + fill + '"' + (extra || '') + '/>';
}
/* 折线：round 连接/端点即为「轻微圆角」 */
function PLine(points, col, sw, extra) {
  return '<polyline points="' + points + '" fill="none" stroke="' + col + '" stroke-width="' + f(sw) +
    '" stroke-linejoin="round" stroke-linecap="round"' + (extra || '') + '/>';
}
/* 文本：楷体 + HTML 转义，anchor 控制对齐 */
function T(x, y, str, size, col, anchor, extra) {
  return '<text x="' + f(x) + '" y="' + f(y) + '" font-family="' + FONT +
    '" font-size="' + f(size) + '" fill="' + col + '" text-anchor="' + (anchor || 'middle') +
    '"' + (extra || '') + '>' + esc(str) + '</text>';
}
/* ---------- 4. lineChart：多序列折线（一生曲线主图） ---------- */
export function lineChart(series, opts) {
  try {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const W = num(o.width, 560, 160, 2048);
    const H = num(o.height, 180, 90, 2048);
    const pad = num(o.pad, 24, 8, 80);
    const showLegend = flag(o.showLegend, true);
    const showAxis = flag(o.showAxis, true);
    const showDots = flag(o.showDots, true);
    /* 纵轴刻度：给了 yTicks 才留左侧留白写字；三张图里只有生涯曲线需要 */
    const yTicks = Array.isArray(o.yTicks) ? o.yTicks.map(v => toNum(v, 0)) : null;
    const gutter = yTicks ? 28 : 0;
    const legendH = showLegend ? 24 : 0;
    const axisH = showAxis ? 24 : 8;
    const plotX = pad + gutter, plotY = pad;
    /* 右边界要扣掉左侧刻度留白，否则 900 宽的图画布局会溢出画布 28px，
     * 末位年份标签被切掉半截。 */
    const plotW = Math.max(20, W - plotX - pad);
    const plotH = Math.max(20, H - plotY - axisH - legendH - 6);
    const baseY = plotY + plotH;
    /* 清洗序列：容错非数组、null 元素、非法颜色、脏数据 */
    const list = Array.isArray(series) ? series : [];
    const lines = [];
    let n = 0, peak = 0;
    for (let i = 0; i < list.length; i++) {
      const raw = list[i];
      const s = (raw && typeof raw === 'object') ? raw : {};
      const name = s.name == null ? ('序列 ' + (i + 1)) : String(s.name);
      const color = safeColor(s.color, SERIES[i % SERIES.length]);
      const vals = toValues(s.values, 0);
      for (let j = 0; j < vals.length; j++) peak = Math.max(peak, vals[j]);
      n = Math.max(n, vals.length);
      lines.push({ name, color, vals });
    }
    /* 纵轴上界：显式 max 优先，否则取全序列峰值；恒 > 0，杜绝除零 */
    let top = (o.max == null) ? Math.max(1, peak) : toNum(o.max, 0);
    if (!(top > 0)) top = 1;
    let b = '';
    /* 米黄底 + 细金框 */
    b += R(0, 0, W, H, P.cream);
    b += R(0.5, 0.5, W - 1, H - 1, 'none', ' stroke="' + P.goldDeep + '" stroke-width="1" opacity="0.5" rx="2"');
    /* x 轴年份标签抽样：最多 6 个刻度，自动等距取样 */
    const ticks = [];
    if (n > 0) {
      if (n <= 6) { for (let i = 0; i < n; i++) ticks.push(i); }
      else {
        for (let k = 0; k < 6; k++) {
          const t = Math.round(k * (n - 1) / 5);
          if (ticks.indexOf(t) < 0) ticks.push(t);
        }
      }
    }
    const labels = Array.isArray(o.labels) ? o.labels : [];
    const xAt = i => (n <= 1) ? (plotX + plotW / 2) : (plotX + plotW * i / (n - 1));
    const yAt = v => clamp(baseY - (v / top) * plotH, plotY, baseY);
    /* 竖向淡金网格（对齐刻度） */
    for (let t = 0; t < ticks.length; t++) {
      const gx = xAt(ticks[t]);
      b += Ln(gx, plotY, gx, baseY, P.grid, 1, ' opacity="0.4"');
    }
    /* 水平基准：有刻度就按刻度画（线与数字对齐），否则 3 条等分虚线 */
    if (yTicks) {
      for (let k = 0; k < yTicks.length; k++) {
        const gy = yAt(yTicks[k]);
        if (gy < baseY - 1) b += Ln(plotX, gy, plotX + plotW, gy, P.grid, 1, ' stroke-dasharray="3 5" opacity="0.55"');
      }
    } else {
      for (let k = 1; k <= 3; k++) {
        const gy = plotY + plotH * k / 4;
        b += Ln(plotX, gy, plotX + plotW, gy, P.grid, 1, ' stroke-dasharray="3 5" opacity="0.7"');
      }
    }
    b += Ln(plotX, baseY, plotX + plotW, baseY, P.axis, 1.2, '');
    b += Ln(plotX, plotY, plotX, baseY, P.axis, 1.2, ' opacity="0.6"');
    /* 纵轴刻度数字：不标数的折线只能看形状，看不出量级 */
    if (yTicks) {
      for (let k = 0; k < yTicks.length; k++) {
        const gy = yAt(yTicks[k]);
        b += T(plotX - 7, gy + 3.5, String(f(yTicks[k])), 10, P.inkDim, 'end');
        b += Ln(plotX - 4, gy, plotX, gy, P.axis, 1, ' opacity="0.7"');
      }
    }
    /* 各序列折线 + 圆点 + 末点小菱形标记 */
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!ln.vals.length) continue;
      const pts = [];
      for (let j = 0; j < ln.vals.length; j++) pts.push(f(xAt(j)) + ',' + f(yAt(ln.vals[j])));
      /* 只给首条（府库）铺一层淡影：三条线都填色会糊成一片 */
      if (flag(o.fill, false) && i === 0) {
        b += '<polygon points="' + f(xAt(0)) + ',' + f(baseY) + ' ' + pts.join(' ') + ' ' +
          f(xAt(ln.vals.length - 1)) + ',' + f(baseY) + '" fill="' + ln.color + '" opacity="0.10"/>';
      }
      b += PLine(pts.join(' '), ln.color, 2.2, '');
      if (showDots) {
        for (let j = 0; j < ln.vals.length; j++) {
          b += Ci(xAt(j), yAt(ln.vals[j]), 2, ln.color, ' stroke="' + P.cream + '" stroke-width="0.8"');
        }
      }
      const lx = xAt(ln.vals.length - 1), ly = yAt(ln.vals[ln.vals.length - 1]);
      b += dia(lx, ly, 4.2, ln.color, ' stroke="' + P.goldLight + '" stroke-width="1.2"');
    }
    /* x 轴年份标签（转义，缺失时退化为序号）；首尾贴边，改为内对齐免得被裁 */
    if (showAxis) {
      for (let t = 0; t < ticks.length; t++) {
        const idx = ticks[t], raw = labels[idx];
        const txt = raw == null ? String(idx + 1) : String(raw);
        const anchor = n > 1 && idx === 0 ? 'start' : (n > 1 && idx === n - 1 ? 'end' : 'middle');
        b += T(xAt(idx), baseY + 15, txt, 11, P.inkDim, anchor);
      }
    }
    /* 下方图例：小菱形 + 名称，按估算字宽整体居中 */
    if (showLegend && lines.length) {
      const fs = 12, gap = 22;
      const widthOf = s => Array.from(s).reduce((w, ch) => w + (ch.charCodeAt(0) < 128 ? fs * 0.55 : fs), 0);
      let total = 0;
      for (let i = 0; i < lines.length; i++) total += 10 + widthOf(lines[i].name) + gap;
      total -= gap;
      let cx = Math.max(pad, (W - total) / 2);
      const ly = H - legendH / 2 - 2;
      for (let i = 0; i < lines.length; i++) {
        b += dia(cx, ly, 4, lines[i].color, ' stroke="' + P.goldLight + '" stroke-width="0.8"');
        b += T(cx + 9, ly + 4, lines[i].name, fs, P.ink, 'start');
        cx += 10 + widthOf(lines[i].name) + gap;
      }
    }
    return svgWrap(W, H, b, true);
  } catch (e) {
    return svgWrap(560, 180, R(0, 0, 560, 180, P.cream), true);
  }
}
/* ---------- 5. sparkline：迷你走势线（无坐标轴） ---------- */
export function sparkline(values, opts) {
  try {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const W = num(o.width, 120, 40, 2048);
    const H = num(o.height, 32, 16, 512);
    const col = safeColor(o.color, P.red);
    const pad = clamp(H * 0.18, 2, 6);
    const vals = toValues(values, 0);
    let b = '';
    b += R(0, 0, W, H, P.cream, ' rx="3"');
    b += R(0.5, 0.5, W - 1, H - 1, 'none', ' stroke="' + P.goldDeep + '" stroke-width="1" opacity="0.45" rx="3"');
    /* 值域：全 0 / 空数组时给 [0,1]，span 用 Math.max 保护除零 */
    let hi = -Infinity, lo = Infinity;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] > hi) hi = vals[i];
      if (vals[i] < lo) lo = vals[i];
    }
    if (!Number.isFinite(hi) || !Number.isFinite(lo)) { hi = 1; lo = 0; }
    const span = Math.max(1e-6, hi - lo);
    const n = vals.length;
    const xAt = i => (n <= 1) ? (W / 2) : (pad + (W - pad * 2) * i / (n - 1));
    const yAt = v => clamp(H - pad - ((v - lo) / span) * (H - pad * 2), pad, H - pad);
    if (n > 0) {
      const pts = [];
      for (let i = 0; i < n; i++) pts.push(f(xAt(i)) + ',' + f(yAt(vals[i])));
      /* 可选面积填充：fill=true 用主色，或传安全颜色字符串 */
      const fillSpec = o.fill;
      if (fillSpec === true || (typeof fillSpec === 'string' && fillSpec)) {
        const fc = (typeof fillSpec === 'string') ? safeColor(fillSpec, col) : col;
        const first = f(xAt(0)), last = f(xAt(n - 1));
        b += '<polygon points="' + first + ',' + f(H - pad) + ' ' + pts.join(' ') +
          ' ' + last + ',' + f(H - pad) + '" fill="' + fc + '" opacity="0.14"/>';
      }
      b += PLine(pts.join(' '), col, 1.8, '');
      b += dia(xAt(n - 1), yAt(vals[n - 1]), 2.8, col, ' stroke="' + P.goldLight + '" stroke-width="0.8"');
    } else {
      b += Ln(pad, H / 2, W - pad, H / 2, P.grid, 1, ' stroke-dasharray="3 4"');
    }
    return svgWrap(W, H, b, true);
  } catch (e) {
    return svgWrap(120, 32, R(0, 0, 120, 32, P.cream), true);
  }
}
/* ---------- 6. radar：五维雷达（文学/武艺/才艺/道德/体能） ---------- */
const RADAR_LABELS = ['文学', '武艺', '才艺', '道德', '体能'];
export function radar(values, opts) {
  try {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const S = num(o.size, 200, 80, 640);
    const col = safeColor(o.color, P.red);
    const cx = S / 2, cy = S / 2;
    const Rr = S / 2 - Math.max(26, S * 0.19); // 半径：留出轴标签空间（两字标签约需 S*0.16）
    const raw = toValues(values, 0);
    const v = [0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) v[i] = i < raw.length ? Math.max(0, raw[i]) : 0;
    const labs = Array.isArray(o.labels) ? o.labels : RADAR_LABELS;
    const lab = i => (i < labs.length && labs[i] != null) ? String(labs[i]) : RADAR_LABELS[i];
    let peak = 0;
    for (let i = 0; i < 5; i++) peak = Math.max(peak, v[i]);
    let top = (o.max == null) ? Math.max(1, peak) : toNum(o.max, 0);
    if (!(top > 0)) top = 1; // max <= 0 时按 1 处理
    const ang = i => -Math.PI / 2 + i * 2 * Math.PI / 5;
    const px = (i, r) => f(cx + r * Math.cos(ang(i)));
    const py = (i, r) => f(cy + r * Math.sin(ang(i)));
    const ring = r => {
      const a = [];
      for (let i = 0; i < 5; i++) a.push(px(i, r) + ',' + py(i, r));
      return a.join(' ');
    };
    let b = '';
    b += R(0, 0, S, S, P.cream, ' rx="4"');
    b += R(0.5, 0.5, S - 1, S - 1, 'none', ' stroke="' + P.goldDeep + '" stroke-width="1" opacity="0.5" rx="4"');
    /* 3 层同心五边形网格：外层淡米黄实底，内层细描金线 */
    for (let k = 3; k >= 1; k--) {
      const rr = Rr * k / 3;
      b += Po(ring(rr), k === 3 ? P.cream2 : 'none',
        ' stroke="' + (k === 3 ? P.gold : P.grid) + '" stroke-width="' + (k === 3 ? 1.3 : 1) +
        '" opacity="' + (k === 3 ? 0.9 : 0.7) + '"');
    }
    /* 5 条虚线轴线 */
    for (let i = 0; i < 5; i++) {
      b += Ln(cx, cy, px(i, Rr), py(i, Rr), P.grid, 1, ' opacity="0.7" stroke-dasharray="2 4"');
    }
    /* 数据多边形 + 顶点菱形 + 中心金点 */
    const dpts = [];
    for (let i = 0; i < 5; i++) {
      const rr = Rr * clamp(v[i] / top, 0, 1);
      dpts.push(px(i, rr) + ',' + py(i, rr));
      b += dia(px(i, rr), py(i, rr), 3.2, col, ' stroke="' + P.goldLight + '" stroke-width="1"');
    }
    b += Po(dpts.join(' '), col, ' opacity="0.16" stroke="' + col + '" stroke-width="2" stroke-linejoin="round"');
    b += Ci(cx, cy, 2.2, P.goldDeep, '');
    /* 五轴标签：楷体，按方位自动选择对齐，并把文字夹在画布内不裁切 */
    const fs = Math.max(10, Math.min(14, S * 0.058));
    const lr = Rr + Math.max(10, S * 0.055);
    for (let i = 0; i < 5; i++) {
      const lx = cx + lr * Math.cos(ang(i)), ly = cy + lr * Math.sin(ang(i));
      let anchor = 'middle';
      if (Math.cos(ang(i)) > 0.3) anchor = 'start';
      else if (Math.cos(ang(i)) < -0.3) anchor = 'end';
      const dy = Math.sin(ang(i)) < -0.5 ? 0 : (Math.sin(ang(i)) > 0.5 ? 9 : 4);
      /* 两字标签宽约 2×字号：start/end 时把 x 收回画布内，避免右侧「才艺」被切 */
      let x = lx;
      const half = fs * 1.1;
      if (anchor === 'start') x = Math.min(x, S - 2 - half * 2);
      else if (anchor === 'end') x = Math.max(x, 2 + half * 2);
      const y = clamp(ly + dy, fs + 3, S - 4);
      b += T(x, y, lab(i), fs, P.ink, anchor);
    }
    return svgWrap(S, S, b, false);
  } catch (e) {
    return svgWrap(200, 200, R(0, 0, 200, 200, P.cream), false);
  }
}
/* ---------- 7. summaryBars：横向条形小结 ---------- */
export function summaryBars(rows, opts) {
  try {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const W = num(o.width, 360, 140, 2048);
    const col = safeColor(o.color, P.red);
    const list = Array.isArray(rows) ? rows : [];
    const pad = 14, rowH = 30, labelW = Math.max(60, W * 0.34), valueW = 56;
    const trackX = pad + labelW;
    const trackW = Math.max(20, W - trackX - valueW - pad);
    const H = pad * 2 + Math.max(1, list.length) * rowH; // 空数据也留一行高度
    let b = '';
    b += R(0, 0, W, H, P.cream, ' rx="4"');
    b += R(0.5, 0.5, W - 1, H - 1, 'none', ' stroke="' + P.goldDeep + '" stroke-width="1" opacity="0.5" rx="4"');
    for (let i = 0; i < list.length; i++) {
      const r = (list[i] && typeof list[i] === 'object') ? list[i] : {};
      const label = r.label == null ? '' : String(r.label);
      const unit = r.unit == null ? '' : String(r.unit);
      const m = Math.max(1, num(r.max, 5, 1, 1e9));      // max <= 0 时按 1 处理
      const val = num(r.value, 0, 0, m);
      const ratio = clamp(val / m, 0, 1);
      const cy = pad + i * rowH + rowH / 2;
      b += T(pad, cy + 4, label, 13, P.ink, 'start');
      b += R(trackX, cy - 6, trackW, 12, P.cream2, ' rx="6" stroke="' + P.grid + '" stroke-width="0.8"');
      if (ratio > 0) b += R(trackX, cy - 6, trackW * ratio, 12, col, ' rx="6"');
      b += T(W - pad, cy + 4, f(val) + '/' + f(m) + unit, 11, P.inkDim, 'end');
    }
    return svgWrap(W, H, b, true);
  } catch (e) {
    return svgWrap(360, 58, R(0, 0, 360, 58, P.cream), true);
  }
}
/* ---------- 8. chart：按名称分发（未知名称返回空串，绝不抛异常） ---------- */
export function chart(name, ...args) {
  try {
    switch (String(name == null ? '' : name)) {
      case 'lineChart':   return lineChart(...args);
      case 'sparkline':   return sparkline(...args);
      case 'radar':       return radar(...args);
      case 'summaryBars': return summaryBars(...args);
      default:            return '';
    }
  } catch (e) { return ''; }
}
/* 聚合默认导出，便于 import CHART from './ending-chart.js' 整体取用 */
export default {
  CHART_PALETTE, lineChart, sparkline, radar, summaryBars, chart
};
