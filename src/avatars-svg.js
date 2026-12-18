/* 御极录 · 程序化人物头像（本仓库原创）
 * 以姓名做确定性散列，生成配色、冠饰与髭须；三类身份用不同头冠区分。
 *
 * 全部用纯形状绘制，不用 <filter> / <radialGradient>：
 * 头像以 innerHTML 拼装，列表一重绘带 id 的节点就被移除，url(#id) 会失效。
 *
 * 比例按「44px 下还要看得清」定：脸占画心 41 单位（约 40%），
 * 幞头是矮圆顶而非高帽——高帽在小尺寸下会糊成一团黑。
 *
 * 三档绘制：
 *   < 40px（站班 36）  简化版：加粗线宽、去掉次要素描、展角与冠沿放大
 *   40–63px（表 44 / 名牌 54）标准版
 *   >= 64px（献俘 72）  精绘版：绢纹、衣褶、眼神高光、内圈金线
 */

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) {
    h ^= String(s).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

const ROBES = [
  '#a32525', '#2f7059', '#3f5a8a', '#8a4a2c', '#6b4a7a',
  '#b07a28', '#2f4f6b', '#7a3b47', '#4a6b3c', '#1f6f70',
  '#43536b', '#5d3f6b'
];
const SKINS = ['#f0d2ac', '#e8c398', '#f3dcc0', '#d9b48c'];
/* 底色必须比肤色深一档：同明度时脸会糊进底里，44px 下整颗头像发白 */
const BGS = ['#e7cfa6', '#dbc194', '#e9d4ad'];
const HAIRS = ['#2b2320', '#33261c', '#1f1a17', '#3d2c20'];
const GOLD = '#d4a017';

const pick = (arr, i) => arr[Math.abs(Number(i) || 0) % arr.length];

/* 只用正负系数加减明度：比 HSL 往返短，也不会偏色 */
function shade(hex, k) {
  const c = parseInt(String(hex).slice(1), 16);
  const f = v => Math.max(0, Math.min(255, Math.round(v + 255 * k)));
  const r = f((c >> 16) & 255), g = f((c >> 8) & 255), b = f(c & 255);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

/* 色相微旋：10 个袍色 × ±7° = 事实上几十种染料，
 * 一排官员才不至于出现「同色同脸」——但幅度必须小，
 * 转多了朱红会变橙、靛青会变紫，就不像官服了。 */
function tint(hex, deg) {
  if (!deg) return hex;
  const c = parseInt(String(hex).slice(1), 16);
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  let hh = 0, sat = 0;
  if (d) {
    sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) hh = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    hh *= 60;
  }
  hh = (hh + deg + 360) % 360;
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
  const p = 2 * l - q;
  const f = t => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const to = v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
  return '#' + to(f(hh / 360 + 1 / 3)) + to(f(hh / 360)) + to(f(hh / 360 - 1 / 3));
}

export function avatar(name, kind, size, salt) {
  const n = String(name || '无名');
  const h = hashStr(n);
  const s = Number(size) || 40;
  const mini = s < 40;
  const rich = s >= 64;
  const isWoman = kind === 'woman';
  const isGeneral = kind === 'general';

  /* 四项配色各用一个独立的散列：原来共用一个 h 的不同位段，
   * 6×4×3×4 的组合落到实处只剩十几种，一排人里必然撞车。 */
  const hr = hashStr(n + '|robe');
  /* 色相 ±7° + 明度 ±6%：同族染料也有深浅差，一排人里才不像撞衫 */
  /* 袍色按位次取（服饰本来就分品级）：同名的人换位次会换袍，
   * 但同一排里必然不撞色。不传 salt 时退回姓名散列（御前名牌、献俘这类单人位）。
   * 色相/明度的微差仍由姓名决定，同色不同人也有深浅之别。 */
  const robeIdx = salt == null ? hr : Math.abs(Number(salt) || 0);
  const robe = tint(shade(pick(ROBES, robeIdx), ((hr >>> 21) % 5 - 2) * 0.03), ((hr >>> 9) % 15) - 7);
  const robeDark = shade(robe, -0.20);
  const skin = shade(pick(SKINS, hashStr(n + '|skin')), ((hashStr(n + '|skin') >>> 6) % 5 - 2) * 0.012);
  const skinDark = shade(skin, -0.13);
  /* 鼻影/鼻底要单独再深一档：-13% 压在肤色上几乎看不出，鼻子等于没画 */
  const skinDeep = shade(skin, -0.26);
  const bg = pick(BGS, hashStr(n + '|bg'));
  const hair = pick(HAIRS, hashStr(n + '|hair'));
  /* 三分之一的文官留髭须：一排头像里有了年岁差，才不像同一张脸换色 */
  const beard = !isWoman && !isGeneral && (h >>> 12) % 3 === 0;

  /* 线宽倍率：viewBox 是 100 单位，36px 时 1 单位只有 0.36px，
   * 1.65 单位的眉线到屏上不足 0.6px，会被抗锯齿抹成灰雾。 */
  const k = mini ? 1.5 : 1;
  const w = v => +(v * k).toFixed(2);

  let b = '';

  /* ---------- 绢本底 ---------- */
  b += '<rect width="100" height="100" rx="50" fill="' + bg + '"/>';
  if (rich) {
    /* 精绘档补足绢纹。**不能画成贯通全幅的直横线**——那会被读成横格纸；
     * 改成短、弯、且只出现在左右两侧（脸后方留白），才像绢的经纬。 */
    b += '<g stroke="#7a5a2e" stroke-width="0.7" fill="none" opacity=".05">' +
      '<path d="M12 30 C20 27 26 31 31 28"/>' +
      '<path d="M69 26 C75 24 82 28 89 25"/>' +
      '<path d="M10 43 C18 40 24 44 29 41"/>' +
      '<path d="M71 40 C77 38 84 42 91 39"/>' +
      '<path d="M11 58 C19 55 25 59 30 56"/>' +
      '<path d="M70 57 C76 55 83 59 90 56"/>' +
      '<path d="M24 14 C22 26 25 38 23 50"/>' +
      '<path d="M78 13 C80 25 77 37 79 49"/>' +
      '</g>';
  }
  b += '<g stroke="#7a5a2e" stroke-width="1" fill="none" opacity=".07">' +
    '<path d="M10 24 C30 18 70 28 90 21"/>' +
    '<path d="M8 76 C30 70 72 80 92 73"/>' +
    '</g>';
  b += '<circle cx="50" cy="50" r="43" fill="none" stroke="#6b4a22" stroke-width="13" opacity=".10"/>';

  /* ---------- 袍身 ---------- */
  b += '<path d="M6 100 C8 80 27 71 50 71 C73 71 92 80 94 100 Z" fill="' + robe + '"/>';
  if (rich) {
    /* 精绘档的衣褶：四道比袍身略暗的弧 + 一道领下暗影，破掉整块平色 */
    b += '<g stroke="' + robeDark + '" fill="none" stroke-linecap="round" opacity=".34">' +
      '<path d="M14 100 C18 88 26 80 33 76" stroke-width="1.8"/>' +
      '<path d="M86 100 C82 88 74 80 67 76" stroke-width="1.8"/>' +
      '<path d="M20 100 C24 92 29 87 34 84" stroke-width="1.2"/>' +
      '<path d="M80 100 C76 92 71 87 66 84" stroke-width="1.2"/>' +
      '</g>';
    b += '<path d="M14 100 C20 84 34 75 50 73 C66 75 80 84 86 100" stroke="#000" ' +
      'stroke-width="6" fill="none" opacity=".10"/>';
  }
  /* 肩褶：两道比袍身略暗的弧线，破掉整块平色（36px 下只是灰噪，不画） */
  if (!mini) {
    b += '<path d="M24 100 C27 84 34 76 42 72.5" stroke="' + robeDark + '" stroke-width="1.6" fill="none" opacity=".42"/>';
    b += '<path d="M76 100 C73 84 66 76 58 72.5" stroke="' + robeDark + '" stroke-width="1.6" fill="none" opacity=".42"/>';
  }
  /* 交领：中衣 V 口 + 泥金领缘（官服的辨识点之一） */
  b += '<path d="M50 72 L40.5 92 L50 100 L59.5 92 Z" fill="#f5e8cd"/>';
  if (rich) {
    /* 中衣中缝：一整块米白 V 口在 300px 下像张纸，一道缝把它分成两片衣襟 */
    b += '<path d="M50 73 L50 100" stroke="#d8c299" stroke-width=".9" opacity=".7"/>';
  }
  b += '<path d="M50 72 L40.5 92 M50 72 L59.5 92" stroke="#dcb86a" stroke-width="' + (rich ? 3.2 : 2.8) + '" ' +
    'fill="none" stroke-linecap="round"/>';
  if (rich) {
    /* 领缘外侧一道深边，让领子读作「叠」在袍上而不是画在袍上 */
    b += '<path d="M50 72 L38.4 94 M50 72 L61.6 94" stroke="' + robeDark + '" stroke-width="1.2" ' +
      'fill="none" opacity=".55"/>';
  }

  /* ---------- 颈 ---------- */
  b += '<rect x="43.5" y="59" width="13" height="15" rx="5.5" fill="' + skinDark + '"/>';

  /* ---------- 面 ---------- */
  b += '<ellipse cx="30.2" cy="49.5" rx="3" ry="4.8" fill="' + skin + '"/>';
  b += '<ellipse cx="69.8" cy="49.5" rx="3" ry="4.8" fill="' + skin + '"/>';
  b += '<ellipse cx="50" cy="47.5" rx="18.5" ry="20.5" fill="' + skin + '"/>';
  if (rich) {
    /* 耳廓内一笔：大尺寸下没有它，耳朵就是两片贴上去的椭圆 */
    b += '<path d="M30 47.6 C31.4 48.6 31 50.6 30 51.2" stroke="' + skinDark + '" stroke-width=".9" ' +
      'fill="none" opacity=".55"/>';
    b += '<path d="M70 47.6 C68.6 48.6 69 50.6 70 51.2" stroke="' + skinDark + '" stroke-width=".9" ' +
      'fill="none" opacity=".55"/>';
  }
  /* 颧影 + 下颌影：两笔就把平面的脸撑出圆度（额上那块高光会被读成白斑，不做） */
  if (!mini) {
    b += '<ellipse cx="38.5" cy="53.5" rx="6" ry="4.2" fill="' + skinDark + '" opacity=".16"/>';
    b += '<ellipse cx="61.5" cy="53.5" rx="6" ry="4.2" fill="' + skinDark + '" opacity=".16"/>';
  }
  b += '<ellipse cx="50" cy="61.5" rx="11" ry="4.6" fill="' + skinDark + '" opacity=".26"/>';
  /* 轮廓：极淡一圈，避免脸与底色直接相接成一张贴纸 */
  b += '<ellipse cx="50" cy="47.5" rx="18.5" ry="20.5" fill="none" stroke="' + skinDark +
    '" stroke-width="' + w(1.1) + '" opacity=".45"/>';

  /* ---------- 眉眼鼻口 ---------- */
  b += '<path d="M38.6 41.6 Q43 38.2 48.8 39.8" stroke="' + hair + '" stroke-width="' + w(isWoman ? 1.3 : 1.65) + '" ' +
    'fill="none" stroke-linecap="round"/>';
  b += '<path d="M51.2 39.8 Q57 38.2 61.4 41.6" stroke="' + hair + '" stroke-width="' + w(isWoman ? 1.3 : 1.65) + '" ' +
    'fill="none" stroke-linecap="round"/>';
  const eyeRx = mini ? 3.3 : 3, eyeRy = mini ? 2.4 : 2.2, pupR = mini ? 2.05 : 1.65;
  b += '<ellipse cx="43.6" cy="45.8" rx="' + eyeRx + '" ry="' + eyeRy + '" fill="#f7ede1"/>';
  b += '<ellipse cx="56.4" cy="45.8" rx="' + eyeRx + '" ry="' + eyeRy + '" fill="#f7ede1"/>';
  b += '<circle cx="43.6" cy="45.9" r="' + pupR + '" fill="#2b1d14"/>';
  b += '<circle cx="56.4" cy="45.9" r="' + pupR + '" fill="#2b1d14"/>';
  if (rich) {
    /* 眼神高光：72px 下这两点白让眼睛「活」过来，44px 下只是脏点，故只在精绘档画 */
    b += '<circle cx="42.8" cy="45.1" r=".62" fill="#fffdf4" opacity=".85"/>';
    b += '<circle cx="55.6" cy="45.1" r=".62" fill="#fffdf4" opacity=".85"/>';
  }
  /* 上睑：压在眼白上沿的一道暗线，眼神才不是两颗贴上去的珠子 */
  b += '<path d="M40.6 44.4 Q43.6 42.9 46.6 44.4" stroke="' + hair + '" stroke-width="' + w(1.1) + '" ' +
    'fill="none" stroke-linecap="round"/>';
  b += '<path d="M53.4 44.4 Q56.4 42.9 59.4 44.4" stroke="' + hair + '" stroke-width="' + w(1.1) + '" ' +
    'fill="none" stroke-linecap="round"/>';
  /* 鼻：一道侧影 + 一道鼻底，不画鼻梁线 */
  b += '<path d="M50.7 47.4 L50.7 53.6" stroke="' + skinDeep + '" stroke-width="' + w(1.4) + '" ' +
    'fill="none" opacity=".58" stroke-linecap="round"/>';
  b += '<path d="M47.2 54.4 Q50 56 52.8 54.4" stroke="' + skinDeep + '" stroke-width="' + w(1.4) + '" ' +
    'fill="none" stroke-linecap="round" opacity=".85"/>';
  if (rich) {
    b += '<circle cx="47.9" cy="54.2" r=".62" fill="' + skinDeep + '" opacity=".6"/>';
    b += '<circle cx="52.1" cy="54.2" r=".62" fill="' + skinDeep + '" opacity=".6"/>';
  }

  /* ---------- 髭须（部分文官） ---------- */
  if (beard) {
    /* 八字髭分开写，避免合成一道压在嘴上的黑条 */
    b += '<path d="M48.8 56.2 L44.4 57.4" stroke="' + hair + '" stroke-width="' + w(1.7) + '" ' +
      'fill="none" stroke-linecap="round"/>';
    b += '<path d="M51.2 56.2 L55.6 57.4" stroke="' + hair + '" stroke-width="' + w(1.7) + '" ' +
      'fill="none" stroke-linecap="round"/>';
  }
  b += '<path d="M46.4 59.6 Q50 62.2 53.6 59.6" stroke="#9d5b4a" stroke-width="' + w(1.8) + '" ' +
    'fill="none" stroke-linecap="round"/>';
  if (rich) {
    /* 下唇暗影：嘴才不是一根浮在脸上的弧线 */
    b += '<path d="M47.8 62 Q50 63 52.2 62" stroke="' + skinDark + '" stroke-width=".8" ' +
      'fill="none" opacity=".45"/>';
  }
  if (beard) {
    b += '<path d="M48.4 62.8 Q46.8 67.8 50 70.2 Q53.2 67.8 51.6 62.8 Z" fill="' + hair + '" opacity=".9"/>';
  }

  /* ---------- 冠饰 ---------- */
  if (isWoman) {
    /* 发：贴面的发际 + 头顶高髻 + 一支斜簪（双鬟在小尺寸下像米老鼠耳朵，不用） */
    b += '<path d="M30.5 50 C27 25 73 25 70 50 C70 34 63 28 50 28 C37 28 30 34 30.5 50 Z" fill="' + hair + '"/>';
    b += '<path d="M40.6 30 C40.6 17 59.4 17 59.4 30 Z" fill="' + hair + '"/>';
    b += '<ellipse cx="50" cy="19.4" rx="9.4" ry="8.4" fill="' + hair + '"/>';
    b += '<path d="M36.4 18.8 L63.6 14" stroke="' + GOLD + '" stroke-width="' + (rich ? 3 : 2.6) + '" stroke-linecap="round"/>';
    b += '<circle cx="64.8" cy="13.8" r="' + (rich ? 3.2 : 2.8) + '" fill="#c0392b"/>';
    /* 珠花要压在髻上：原来挂在发际外侧，缩放后就是一颗浮在额角外的红点 */
    b += '<circle cx="42.6" cy="21.4" r="' + (mini ? 3.2 : 2.6) + '" fill="#c0392b" opacity=".88"/>';
    /* 花钿要落在额心（发际 28 与眉 40 之间），压在发际线上会像道疤 */
    b += '<path d="M47.6 34.6 h4.8" stroke="#c0392b" stroke-width="' + w(2) + '" stroke-linecap="round" opacity=".85"/>';
    b += '<ellipse cx="38.8" cy="52.4" rx="3.6" ry="2.4" fill="#e8a0a0" opacity=".3"/>';
    b += '<ellipse cx="61.2" cy="52.4" rx="3.6" ry="2.4" fill="#e8a0a0" opacity=".3"/>';
  } else if (isGeneral) {
    /* 兜鍪：盔体 + 金盔沿 + 护耳 + 顶珠红缨。
     * 盔沿只比盔体宽一格；宽出三四格就成蘑菇，护耳也要窄——
     * 原来那两片 9 单位宽的灰板挂在脸颊两侧，像两块鬓角挡板。 */
    b += '<path d="M31 32 C31 12.6 69 12.6 69 32 Z" fill="#4c4a46"/>';
    b += '<path d="M31 32 C31 20 38 14.4 50 14.4 C62 14.4 69 20 69 32 Z" fill="#5b5852"/>';
    b += '<rect x="29.4" y="27.4" width="41.2" height="' + (mini ? 6.6 : 5.6) + '" rx="2.2" fill="' + GOLD + '"/>';
    b += '<path d="M31.4 32 L30.2 47.4 L35 47.4 L34.4 33 Z" fill="#3d3b37"/>';
    b += '<path d="M68.6 32 L69.8 47.4 L65 47.4 L65.6 33 Z" fill="#3d3b37"/>';
    b += '<circle cx="50" cy="10.8" r="' + (rich ? 4.2 : 3.8) + '" fill="' + GOLD + '"/>';
    /* 红缨：三笔散开的短穗，比原来一根曲线更像「缨」而不是一根红线 */
    b += '<g stroke="#b52a20" stroke-width="' + (rich ? 2.6 : 2.2) + '" fill="none" stroke-linecap="round">' +
      '<path d="M48.6 8.4 C47.2 6 48.6 4.2 47.2 2.6"/>' +
      '<path d="M50 7.4 L50 1.8"/>' +
      '<path d="M51.4 8.4 C52.8 6 51.4 4.2 52.8 2.6"/>' +
      '</g>';
    if (rich) {
      /* 盔面中脊 + 盔沿下一道暗影，金属才立得住 */
      b += '<path d="M50 13.4 L50 27" stroke="#7d7a72" stroke-width="1.4" fill="none" opacity=".7"/>';
      b += '<path d="M30 32.4 C40 35 60 35 70 32.4" stroke="#1d1b19" stroke-width="2" ' +
        'fill="none" opacity=".45"/>';
    }
  } else {
    /* 幞头：圆顶 + 冠沿 + 展角 + 横金扣。
     * 展角的两条铁律：
     * ①比冠沿薄一半以上，否则合起来就是一根穿头的横杆；
     * ②比冠沿亮一档（#241d19 vs #171310）——同色时两者轮廓并成一个黑块，
     *   在 300px 下能看出脑袋被「串」在棍子上。 */
    b += '<path d="M31 28.4 C31 8.6 69 8.6 69 28.4 Z" fill="#221c18"/>';
    b += '<path d="M34 25 C36.2 14.4 63.8 14.4 66 25 Z" fill="#312823"/>';
    /* 冠沿只比圆顶宽一格：宽出三四格就成飞碟了 */
    b += '<rect x="30" y="23.2" width="40" height="' + (mini ? 7.2 : 6.4) + '" rx="2.4" fill="#171310"/>';
    const wtIn = mini ? 5.6 : 4.4, wtOut = mini ? 3.4 : 2.6;
    const wx = mini ? 5 : 6;
    /* 内端起于冠沿下缘、外端收细并略下垂：读作「两片翅」，不是一根杆 */
    b += '<path d="M30.4 25 L' + wx + ' 26.2 L' + wx + ' ' + (26.2 + wtOut) + ' L30.4 ' + (25 + wtIn).toFixed(1) +
      ' Z" fill="#241d19"/>';
    b += '<path d="M69.6 25 L' + (100 - wx) + ' 26.2 L' + (100 - wx) + ' ' + (26.2 + wtOut) + ' L69.6 ' + (25 + wtIn).toFixed(1) +
      ' Z" fill="#241d19"/>';
    /* 中脊：一道竖向浅折光。原来顶上插一块横金片，读起来像把手/商标 */
    b += '<path d="M50 17.4 L50 22.9" stroke="#4a3f37" stroke-width="1.6" fill="none" opacity=".55"/>';
    if (rich) {
      /* 冠沿上一道极淡反光，黑幞头才不会糊成一块 */
      b += '<path d="M33 19.8 C38 16.4 62 16.4 67 19.8" stroke="#6a5a4c" stroke-width="1.4" ' +
        'fill="none" opacity=".45"/>';
      b += '<path d="M30.2 23.3 H69.8" stroke="#0c0a08" stroke-width="1.1" opacity=".55"/>';
    }
  }

  /* ---------- 收边：右上受光 + 右下内阴影 + 金圈 ---------- */
  b += '<path d="M50 4 A46 46 0 0 1 96 50" fill="none" stroke="#fffdf0" stroke-width="3" opacity=".22"/>';
  b += '<path d="M50 96 A46 46 0 0 0 96 50" fill="none" stroke="#5c3f1c" stroke-width="5" opacity=".10"/>';
  if (rich) {
    /* 内圈细金线：72px 下像一枚镶了边的牙牌 */
    b += '<circle cx="50" cy="50" r="44.4" fill="none" stroke="' + GOLD + '" stroke-width=".9" opacity=".42"/>';
  }
  b += '<circle cx="50" cy="50" r="47" fill="none" stroke="' + GOLD + '" stroke-width="2"/>';

  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s +
    '" viewBox="0 0 100 100" role="img" aria-label="' + n.replace(/"/g, '') + '">' + b + '</svg>';
}

export default avatar;
