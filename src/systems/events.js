/* 御极录 · 纪事与谥榜系统（本仓库原创）
 * 每月随机事件库、纪事回看、驾崩后的谥号榜记录。
 * 契约与 src/systems/ 下其他模块一致：meta / init / tick / panel / handle。
 */
export const meta = {
  id: 'events',
  name: '纪事与谥榜',
  desc: '每月纪事、旧档回看与历代谥号榜'
};

/* 架空自撰事件：一部分只记一事，一部分带数值影响 */
import { stampOf as stamp } from './_stamp.js';
const CHRONICLES = [
  { t: '郡国献瑞麦一茎九穗，有司请刻石纪之。', minxin: 1 },
  { t: '太史奏客星犯紫微，宜修德以禳。', huangwei: -1 },
  { t: '南市新开书肆，士子云集，议论颇盛。', wenxue: 2 },
  { t: '旧臣乞归田里，赐帛遣之，朝议称厚。', minxin: 2 },
  { t: '边镇请增戍卒，财政以府库为忧。', treasury: -12 },
  { t: '秋霖害稼，命有司开仓平粜。', minxin: 2, treasury: -20 },
  { t: '有女子击鼓鸣冤，事涉豪右，命御史覆按。', huangwei: 2 },
  { t: '尚方进新样宫灯，工巧逾制，命毁之。', qinglian: 2 },
  { t: '讲官进讲《尚书》，君上有所悟。', wenxue: 3 },
  { t: '京营校射，一卒三中，赐金帛。', training: 3 },
  { t: '远邦遣使贡方物，鸿胪寺具仪以闻。', huangwei: 3, treasury: 18 },
  { t: '太医奏今岁疫气稍轻，药局有余。', jiankang: 2 },
  { t: '河渠岁修告竣，舟楫称便。', minxin: 1, treasury: 10 },
  { t: '史官请修实录，诏许之。', wenxue: 2, huangwei: 1 },
  { t: '宫墙旧砖剥落，将作监请以农隙缮之。', treasury: -8 },
  { t: '乡老百人诣阙谢蠲赋，赐宴遣归。', minxin: 3 },
  { t: '有司钩考财政，得侵冒之弊数端。', qinglian: 3, treasury: 14 },
  { t: '禁中有鹤巢于殿角，群臣以为祥。', kuaile: 2 },
  { t: '西北驿道阻于风雪，军报迟三日。', training: -1 },
  { t: '太学诸生献平边策，言多迂阔。', huangwei: -1 },
  { t: '丹房进新合丸散，服之觉精神稍长。', jiankang: 3 },
  { t: '采选期近，掖庭修葺所司以闻。', kuaile: 1, treasury: -10 },
  { t: '御史劾一郡守贪墨，诏下狱鞫问。', qinglian: 2, minxin: 1 },
  { t: '岁除赐百官宴，乐作达旦。', kuaile: 3, treasury: -16 },
  { t: '有献古鼎者，铭文漫漶，命博士释之。', wenxue: 4 },
  { t: '边将以捷书至，斩获若干，诏核实。', huangwei: 2 },
  { t: '畿内蝗不为灾，农人稍安。', minxin: 2, treasury: 8 },
  { t: '内库盘点得旧籍散佚，令重编目录。', treasury: 6 },
  { t: '宫人误触更鼓，举朝以为笑谈。', kuaile: 1 },
  { t: '有星孛于东方，钦天监密奏。', huangwei: -1 },
  { t: '重修先帝实录成，藏于秘阁。', wenxue: 2, huangwei: 2 },
  { t: '诸郡贡士集于京师，邸舍为满。', idleAdd: 1 }
];

const POSTHUMOUS = [
  { name: '熙皇帝', note: '四海熙洽，文治武功并举。' },
  { name: '宁皇帝', note: '与民休息，境内安堵。' },
  { name: '昭皇帝', note: '明察庶政，惜乎未竟其功。' },
  { name: '厉皇帝', note: '赋敛烦苛，舆情多怨。' },
  { name: '哀皇帝', note: '国步多艰，赍志而殁。' }
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pick = a => a[Math.floor(Math.random() * a.length)];

function note(s, msg, cls) {
  s.log.push({ t: stamp(s), msg, cls: cls || '' });
  if (s.log.length > 240) s.log.shift();
}

export function init(s) {
  s.sys = s.sys || {};
  s.sys.events = {
    seen: [],        // 已触发事件索引
    history: [],     // 纪事档：{t, msg, cls}
    hall: [],        // 谥号榜：{era, year, title, score, reason}
    page: 0,
    lastMonth: -1
  };
}

/* 旧档（尚无 s.sys）按需补齐，避免纪事永久空转 */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.events) init(s);
  return s.sys.events;
}

export function tick(s) {
  const e = ensure(s);
  const cur = s.year * 12 + s.month;
  if (e.lastMonth === cur) return;
  e.lastMonth = cur;

  /* 记录驾崩结局到谥号榜 */
  if (s.over && !e.hall.some(h => h.era === s.era && h.year === s.year && h.title === s.over.title)) {
    e.hall.push({
      era: s.era, year: s.year, title: s.over.title,
      score: s.over.score || 0, reason: s.over.reason || ''
    });
    if (e.hall.length > 20) e.hall.shift();
  }

  /* 每月约六成概率触发一条纪事 */
  if (s.over || Math.random() > 0.6) return;
  const idx = Math.floor(Math.random() * CHRONICLES.length);
  const c = CHRONICLES[idx];
  if (c.treasury) s.treasury = Math.max(0, s.treasury + c.treasury);
  if (c.minxin) s.minxin = clamp(s.minxin + c.minxin, 0, 100);
  if (c.huangwei) s.huangwei = clamp(s.huangwei + c.huangwei, 0, 999);
  if (c.jiankang) s.vitals.jiankang = clamp(s.vitals.jiankang + c.jiankang, 0, 100);
  if (c.kuaile) s.vitals.kuaile = clamp(s.vitals.kuaile + c.kuaile, 0, 100);
  if (c.wenxue) s.attrs.wenxue = clamp(s.attrs.wenxue + c.wenxue, 0, 1000);
  if (c.training) s.army.training = clamp(s.army.training + c.training, 0, 100);
  if (c.qinglian) Object.keys(s.officials || {}).forEach(p => {
    s.officials[p].qinglian = clamp(s.officials[p].qinglian + c.qinglian, 1, 100);
  });
  if (c.idleAdd && s.idle && s.idle.length < 24) {
    s.idle.push({
      id: Date.now() % 100000 + Math.floor(Math.random() * 9999),
      name: pick(['晏', '祁', '陆', '沈', '谢', '崔']) + pick(['承霄', '望舒', '砚舟', '知微', '怀瑾', '景行']),
      zhongcheng: 40 + Math.floor(Math.random() * 40),
      yexin: 15 + Math.floor(Math.random() * 40),
      qinglian: 35 + Math.floor(Math.random() * 45),
      zhihui: 30 + Math.floor(Math.random() * 50),
      wuli: 25 + Math.floor(Math.random() * 50)
    });
  }
  e.seen.push(idx);
  if (e.seen.length > 60) e.seen.shift();
  e.history.push({ t: stamp(s), msg: c.t, cls: c.minxin < 0 ? 'bad' : (c.treasury > 0 ? 'good' : '') });
  if (e.history.length > 80) e.history.shift();
  note(s, c.t, c.minxin < 0 ? 'bad' : '');
}

export function panel(s) {
  const e = ensure(s);
  const pageSize = 8;
  const total = Math.max(1, Math.ceil(e.history.length / pageSize));
  const page = Math.min(e.page || 0, total - 1);
  const rows = e.history.slice(page * pageSize, page * pageSize + pageSize);
  let h = '<div class="sys-block"><div class="sys-title">本月纪事 · 旧档</div>' +
    '<p class="sys-desc">已触发 ' + e.seen.length + ' 条纪事，每月随机增删国情；以下为第 ' +
    (page + 1) + ' / ' + total + ' 页。</p>';
  h += '<div class="sys-scroll">';
  if (!rows.length) h += '<p class="sys-empty">尚无纪事，待下月再看。</p>';
  else rows.forEach(r => {
    h += '<div class="sys-row ' + (r.cls || '') + '"><span class="sys-row-t">' + r.t +
      '</span><span>' + r.msg + '</span></div>';
  });
  h += '</div><div class="sys-actions">' +
    '<button class="btn small" data-sys="events|prev|1">上一页</button>' +
    '<button class="btn small" data-sys="events|next|1">下一页</button>' +
    '<button class="btn small ghost" data-sys="events|recall|1">追录一条</button></div></div>';

  h += '<div class="sys-block"><div class="sys-title">历代谥号榜</div>' +
    '<p class="sys-desc">驾崩后按一生功过入榜。</p><div class="sys-scroll">';
  if (!e.hall.length) h += '<p class="sys-empty">榜上暂无名录。</p>';
  else e.hall.forEach(x => {
    h += '<div class="sys-row"><span class="sys-row-t">' + x.era + x.year + '年</span><span>' +
      x.title + ' · 评分 ' + x.score + ' · ' + x.reason + '</span></div>';
  });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">谥号释义</div><div class="sys-tags">' +
    POSTHUMOUS.map(p => '<span class="sys-tag"><b>' + p.name + '</b> ' + p.note + '</span>').join('') +
    '</div></div>';
  return h;
}

export function handle(s, action, payload) {
  const e = ensure(s);
  const pageSize = 8;
  const total = Math.max(1, Math.ceil(e.history.length / pageSize));
  if (action === 'next') { e.page = Math.min(total - 1, (e.page || 0) + 1); return { ok: true }; }
  if (action === 'prev') { e.page = Math.max(0, (e.page || 0) - 1); return { ok: true }; }
  if (action === 'recall') {
    const c = pick(CHRONICLES);
    e.history.push({ t: stamp(s), msg: c.t, cls: '' });
    if (e.history.length > 80) e.history.shift();
    note(s, '追录旧档：' + c.t);
    return { ok: true };
  }
  return { ok: false, msg: '未知纪事指令。' };
}
