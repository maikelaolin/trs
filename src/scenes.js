/* 御极录 · 场景绘制（本仓库原创）
 * 每个场景由 svgkit 的几何原语组合生成；位图优先，SVG 仅作回退与疆域图。
 */
import { K } from './svgkit.js';

const W = 800;
const H = 320;

const THEMES = {
  banner:  { sky: '#f7dda1', far: '#8fb98a', roof: '#e0a725', wall: '#a32525' },
  court:   { sky: '#f9e6b4', far: '#a8c19a', roof: '#d99a20', wall: '#94302a' },
  map:     { sky: '#f4e3bb', far: '#9dbf96', roof: '#dfa72c', wall: '#a8322c' },
  harem:   { sky: '#f7dfc0', far: '#b7c9a4', roof: '#d8a33a', wall: '#a83a52' },
  study:   { sky: '#f3e2bd', far: '#a6bd9c', roof: '#cfa035', wall: '#8c4a32' },
  martial: { sky: '#f6e4b0', far: '#9bb58e', roof: '#d9a02c', wall: '#9b3a2c' },
  music:   { sky: '#f8e2c8', far: '#a9c4a6', roof: '#d5a33b', wall: '#a5414b' },
  temple:  { sky: '#f5e7c3', far: '#8fb494', roof: '#c99a2e', wall: '#94432f' },
  hunt:    { sky: '#f6e1a8', far: '#9cb98c', roof: '#d7a431', wall: '#9c4a2c' },
  doctor:  { sky: '#f4e6c6', far: '#a9c0a0', roof: '#cfa138', wall: '#8f4632' },
  yipinlou:{ sky: '#f8e0ad', far: '#b0c39a', roof: '#dda42a', wall: '#a5352b' },
  lihuayuan:{ sky: '#f9e7cd', far: '#b6cdae', roof: '#d6a63d', wall: '#a4444f' },
  alchemy: { sky: '#f2dfba', far: '#9fb79c', roof: '#c59a30', wall: '#8a4330' },
  rest:    { sky: '#f6e5c4', far: '#afc4a4', roof: '#d3a038', wall: '#9a4034' },
  sleep:   { sky: '#e8cfa4', far: '#7f9c86', roof: '#c69a35', wall: '#7d3530' },
  ending:  { sky: '#f0d9a8', far: '#93ae90', roof: '#c99b31', wall: '#8c3b30' }
};

/* 各场景前景小构件，用几何形状区分场所，不含任何外部素材或成段文字 */
function detail(key, t) {
  const g = '#f3d27a';
  switch (key) {
    case 'study':
      return K.rect(80, 176, 34, 96, '#7b4a2e') + K.rect(122, 176, 34, 96, '#8b5632') +
        K.rect(164, 176, 34, 96, '#7b4a2e') +
        [0, 1, 2].map(i => K.rect(84 + i * 42, 186, 26, 4, g)).join('') +
        [0, 1, 2].map(i => K.rect(84 + i * 42, 206, 26, 4, g)).join('');
    case 'martial':
      return [0, 1, 2, 3].map(i => K.rect(70 + i * 44, 190, 6, 82, '#7c4b2e')).join('') +
        [0, 1, 2, 3].map(i => K.poly((60 + i * 44) + ',190 ' + (73 + i * 44) + ',178 ' + (86 + i * 44) + ',190', '#d9a02c')).join('') +
        K.circle(690, 230, 26, '#c9b48c') + K.circle(690, 230, 12, '#a5352b');
    case 'music':
      return K.rect(660, 200, 90, 12, '#7a4a2e') + K.rect(668, 212, 8, 56, '#7a4a2e') +
        K.rect(738, 212, 8, 56, '#7a4a2e') +
        [0, 1, 2, 3, 4].map(i => K.rect(668, 202 + i * 2, 78, 1, '#f5d77a')).join('');
    case 'temple':
      return K.rect(120, 214, 44, 34, '#8a6a45') + K.circle(142, 208, 15, '#b98b4a') +
        K.rect(138, 176, 8, 22, '#c9c2a6') + K.circle(142, 172, 8, '#e8d8b0');
    case 'hunt':
      return K.pine(90, 268, 1.1, '#4f7a55') + K.pine(710, 272, 0.9, '#4f7a55') +
        K.poly('300,272 340,238 380,272', '#c8a25a') + K.circle(340, 250, 7, '#a5352b');
    case 'doctor':
      return K.rect(86, 190, 120, 82, '#8a5232') +
        [0, 1, 2, 3].map(i => K.rect(94 + i * 28, 198, 22, 22, '#c9a45a')).join('') +
        [0, 1, 2, 3].map(i => K.rect(94 + i * 28, 228, 22, 22, '#c9a45a')).join('');
    case 'yipinlou':
      return K.lantern(120, 190, '#c0392b') + K.lantern(180, 190, '#c0392b') +
        K.lantern(660, 190, '#c0392b') + K.rect(300, 236, 200, 10, '#d4a017');
    case 'lihuayuan':
      return [0, 1, 2, 3, 4].map(i => K.circle(90 + i * 42, 200 + (i % 2) * 18, 12, '#f7f0dc')).join('') +
        K.pine(690, 268, 1, '#6e9367');
    case 'alchemy':
      return K.poly('360,272 380,214 420,214 440,272', '#8a6a45') +
        K.circle(400, 208, 16, '#c9a45a') + K.circle(400, 200, 8, '#e8c875') +
        K.circle(400, 176, 10, '#e9e2cd') + K.circle(400, 156, 7, '#e9e2cd');
    case 'rest':
      return K.rect(96, 214, 130, 54, '#a8613c') + K.rect(104, 204, 114, 14, '#e3c98f') +
        K.rect(600, 206, 84, 62, '#c9a45a');
    case 'sleep':
      return K.lantern(120, 186, '#d94f34') + K.lantern(680, 186, '#d94f34') +
        K.circle(700, 70, 26, '#f7e6b0') + K.rect(300, 236, 200, 12, '#e0b95a');
    case 'ending':
      return K.pine(110, 276, 1.2, '#4f7355') + K.pine(690, 276, 1.2, '#4f7355') +
        K.rect(388, 210, 24, 66, '#d8c9a3') + K.rect(378, 202, 44, 10, '#c9a45a');
    case 'harem':
      return K.lantern(140, 190, '#c0392b') + K.lantern(660, 190, '#c0392b') +
        K.circle(400, 258, 34, '#9fc2b0') + K.circle(400, 258, 20, '#c9dfcb');
    case 'court':
      return K.pillar(180, 176, 96, '#a8322c') + K.pillar(610, 176, 96, '#a8322c') +
        K.rect(360, 220, 80, 52, '#c99a2e') + K.poly('340,220 400,190 460,220', '#e8c875');
    case 'map':
      return K.rect(90, 238, 160, 12, '#d4a017') + K.rect(550, 238, 160, 12, '#d4a017') +
        K.circle(400, 250, 30, '#a8c8b0');
    default:
      return K.lantern(140, 190, '#c0392b') + K.lantern(660, 190, '#c0392b');
  }
}

function drawScene(key, period) {
  const t = THEMES[key] || THEMES.banner;
  const night = Number(period) === 3;
  const sky = night ? '#3c4d6b' : t.sky;
  const far = night ? '#4a6070' : t.far;
  let b = '';
  b += K.rect(0, 0, W, H, sky);
  /* 远山用三段折线，避免写实渐变 */
  b += K.poly('0,176 120,104 240,176 360,116 500,176 640,98 800,176 800,320 0,320', far);
  b += K.poly('0,206 160,150 320,206 480,158 640,206 800,152 800,320 0,320', night ? '#5b6f6b' : '#7fa47c');
  if (!night) b += K.cloud(150, 66, 1.1, 0.65) + K.cloud(620, 52, 0.85, 0.5);
  else b += K.circle(680, 60, 22, '#f3e3b4') + K.circle(690, 54, 18, '#3c4d6b');
  /* 中轴主殿 */
  b += K.rect(268, 186, 264, 92, t.wall);
  b += K.roof(400, 132, 320, 56, t.roof);
  b += K.rect(268, 186, 264, 8, '#f3d27a');
  b += K.pillar(292, 194, 84, '#8f2f28') + K.pillar(496, 194, 84, '#8f2f28');
  b += K.rect(372, 216, 56, 62, '#7b3a2c') + K.rect(378, 222, 44, 56, '#c9a45a');
  /* 两侧配殿 */
  b += K.rect(96, 204, 132, 74, '#b3543c') + K.roof(162, 168, 168, 38, t.roof);
  b += K.rect(572, 204, 132, 74, '#b3543c') + K.roof(638, 168, 168, 38, t.roof);
  /* 台基与地面 */
  b += K.rect(0, 278, W, 42, night ? '#8a7858' : '#e0c58c');
  b += K.rect(240, 272, 320, 12, '#f0dca8');
  b += detail(key, t);
  /* 时段色罩只压在画面内，不压正文 */
  if (night) b += K.rect(0, 0, W, H, '#101c3a', ' opacity="0.22"');
  return K.svg(W, H, b);
}

function warMap(countries) {
  const list = Array.isArray(countries) ? countries : [];
  let b = K.rect(0, 0, W, H, '#ead7a8');
  b += K.rect(16, 16, W - 32, H - 32, '#f3e3bd');
  b += K.rect(16, 16, W - 32, 10, '#d4a017');
  b += K.rect(16, H - 26, W - 32, 10, '#d4a017');
  const n = Math.max(1, list.length);
  const gap = 12;
  const bw = (W - 64 - gap * (n - 1)) / n;
  list.forEach((c, i) => {
    const x = 32 + i * (bw + gap);
    const y = 74 + (i % 2) * 26;
    const fill = c.done ? '#8fae86' : (i % 2 ? '#c46a52' : '#d2a34a');
    b += '<g class="zone">' + K.rect(x, y, bw, 150, fill, ' rx="3"') +
      K.rect(x, y, bw, 8, '#a32525') + K.text(x + bw / 2, y + 88, c.name || '', 'lbl', 22) +
      '</g>';
    if (c.done) b += K.circle(x + bw / 2, y + 130, 10, '#f5d77a');
  });
  return K.svg(W, H, b);
}

export const SCENES = {
  banner: p => drawScene('banner', p),
  court:  p => drawScene('court', p),
  map:    p => drawScene('map', p),
  harem:  p => drawScene('harem', p),
  study:  p => drawScene('study', p),
  martial:p => drawScene('martial', p),
  music:  p => drawScene('music', p),
  temple: p => drawScene('temple', p),
  hunt:   p => drawScene('hunt', p),
  doctor: p => drawScene('doctor', p),
  yipinlou: p => drawScene('yipinlou', p),
  lihuayuan: p => drawScene('lihuayuan', p),
  alchemy: p => drawScene('alchemy', p),
  rest:   p => drawScene('rest', p),
  sleep:  p => drawScene('sleep', p),
  ending: p => drawScene('ending', p),
  warmap: c => warMap(c)
};
