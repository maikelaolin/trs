/* 御极录 · 东厂与派系（本仓库原创）
 * 契约：meta / init(s) / tick(s) / panel(s) / handle(s, action, payload)
 * 持久化数据只落在 s.sys.factions；对外效果另及国库、民心、皇威、在任官员野心等既有字段，
 * 不新增任何顶层字段，亦不删改 s.officials 的键。
 * 面板按钮统一写作 data-sys="factions|动作|参数"，参数为党号或数字，不含引号、竖线、尖括号。
 */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[rnd(0, a.length - 1)];
const chance = p => Math.random() < p;
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const meta = {
  id: 'factions',
  name: '东厂与派系',
  desc: '遣密探侦伺朝中诸党，积把柄、布眼线，于查办与安抚之间制衡朝局。'
};

/* 四党名号、职志、把柄名目皆本作自撰，不取用任何现成作品设定 */
const STOCK = [
  { id: 'qingjian', name: '青简盟', tag: '翰苑文臣，执清议文衡' },
  { id: 'xungui', name: '铁券堂', tag: '世勋贵胄，恃旧功自固' },
  { id: 'neishu', name: '内署党', tag: '内廷近侍，通传禁中' },
  { id: 'shuoyuan', name: '朔垣盟', tag: '边镇将门，握兵符自重' }
];
const CLUE_TEXT = [
  '私蓄甲士的名籍', '暗通藩邸的书札', '挪移官帑的暗账', '结党夜宴的密帖',
  '逾制僭造的舆服', '阴结言官的供状', '私放漕粮的凭据', '擅调边戍的符檄'
];
const XING = ['萧', '沈', '崔', '卢', '郑', '陆', '谢', '顾', '裴', '苏'];
const MING = ['珩', '昀', '琮', '翊', '瞻', '瑄', '衡', '珣', '昭', '璟'];
const fullName = () => pick(XING) + pick(MING);

export function init(s) {
  s.sys = s.sys || {};
  s.sys.factions = {
    list: STOCK.map(d => ({
      id: d.id, name: d.name, tag: d.tag,
      power: rnd(32, 56), members: rnd(10, 26),
      loyalty: rnd(38, 68), suspicion: rnd(8, 28)
    })),
    clues: [],   /* { id, fid, text } 在册把柄 */
    cells: [],   /* { id, name, post, fid, reason } 天牢系囚 */
    eyes: {},    /* fid -> 眼线数，提升侦得把柄之机 */
    seq: 1,      /* 把柄与系囚共用自增号 */
    journal: ['东厂初立，密探四出，专司侦伺百官、访拿奸党。']
  };
}

/* 兼容旧档：未初始化过时按新局补齐 */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.factions) init(s);
  return s.sys.factions;
}

function nameOf(f, fid) {
  const g = f.list.find(x => x.id === fid);
  return g ? g.name : '某党';
}
function jot(f, msg) {
  f.journal.unshift(msg);
  if (f.journal.length > 6) f.journal.pop();
}
function clueCount(f, fid) {
  return f.clues.filter(c => c.fid === fid).length;
}
function addClue(f, fid) {
  const g = f.list.find(x => x.id === fid) || pick(f.list);
  const clue = { id: f.seq++, fid: g.id, text: pick(CLUE_TEXT) };
  f.clues.push(clue);
  return clue;
}
function btn(action, arg, label) {
  return '<button class="btn small" data-sys="factions|' + action + '|' + arg + '">' + label + '</button>';
}

function doInvestigate(s, f, fid) {
  const g = f.list.find(x => x.id === fid);
  if (!g) return { ok: false, msg: '朝中并无此党。' };
  if (s.treasury < 10) return { ok: false, msg: '府库不足，侦事需 10 万两。' };
  s.treasury -= 10;
  const eyes = f.eyes[fid] || 0;
  const p = clamp(0.42 + eyes * 0.12 + Math.floor(g.suspicion / 40) * 0.05, 0, 0.92);
  g.suspicion = clamp(g.suspicion + rnd(3, 7), 0, 100);
  if (chance(p)) {
    const c = addClue(f, fid);
    jot(f, '密探侦『' + g.name + '』，得把柄：' + c.text + '，疑忌稍升。');
  } else {
    jot(f, '密探侦『' + g.name + '』，未得实据，风声已泄。');
  }
  return { ok: true };
}

function doPurge(s, f, fid) {
  const g = f.list.find(x => x.id === fid);
  if (!g) return { ok: false, msg: '朝中并无此党。' };
  const idx = f.clues.findIndex(c => c.fid === fid);
  if (idx < 0) return { ok: false, msg: '查无实据，须先侦得该党把柄。' };
  f.clues.splice(idx, 1);
  g.power = clamp(g.power - rnd(18, 28), 0, 120);
  g.members = clamp(g.members - rnd(1, 4), 1, 99);
  g.suspicion = clamp(g.suspicion - rnd(4, 9), 0, 100);
  s.huangwei = clamp(s.huangwei + rnd(6, 12), 0, 999);
  jot(f, '据把柄查办『' + g.name + '』，削其党羽，朝野震悚，皇威稍振。');
  const posts = Object.keys(s.officials || {});
  if (posts.length) {
    const post = pick(posts);
    const o = s.officials[post];
    if (o) o.yexin = clamp((Number(o.yexin) || 50) - rnd(8, 16), 1, 100); /* 只挫野心，不夺官缺 */
    if (chance(0.6)) {
      const nm = (o && o.name) || fullName();
      f.cells.push({
        id: f.seq++, name: nm, post: post, fid: fid,
        reason: '坐' + g.name + '党案，暂拘天牢，职衔未夺'
      });
      jot(f, '牵连' + post + ' ' + nm + '，下狱鞫问，僚属野心稍戢。');
    }
  }
  return { ok: true };
}

function doAppease(s, f, fid) {
  const g = f.list.find(x => x.id === fid);
  if (!g) return { ok: false, msg: '朝中并无此党。' };
  if (s.treasury < 30) return { ok: false, msg: '府库不足，安抚需 30 万两。' };
  s.treasury -= 30;
  g.suspicion = clamp(g.suspicion - rnd(12, 20), 0, 100);
  g.loyalty = clamp(g.loyalty + rnd(3, 8), 0, 100);
  s.minxin = clamp(s.minxin + 3, 0, 100);
  jot(f, '赐宴抚『' + g.name + '』，疑忌稍纾，民心微安。');
  return { ok: true };
}

function doPlant(s, f, fid) {
  if (!f.list.some(x => x.id === fid)) return { ok: false, msg: '朝中并无此党。' };
  if (s.treasury < 15) return { ok: false, msg: '府库不足，布眼线需 15 万两。' };
  s.treasury -= 15;
  f.eyes[fid] = (f.eyes[fid] || 0) + 1;
  jot(f, '于『' + nameOf(f, fid) + '』布眼线一名，日后侦事更易得手。');
  return { ok: true };
}

function doRelease(s, f, payload) {
  const id = Number(payload);
  const idx = f.cells.findIndex(c => c.id === id);
  if (idx < 0) return { ok: false, msg: '天牢中并无此人。' };
  const c = f.cells.splice(idx, 1)[0];
  s.minxin = clamp(s.minxin + 1, 0, 100);
  jot(f, '开释' + (c.name || '系囚') + '，示以宽仁。');
  return { ok: true };
}

export function handle(s, action, payload) {
  const f = ensure(s);
  const fid = String(payload == null ? '' : payload);
  switch (action) {
    case 'investigate': return doInvestigate(s, f, fid);
    case 'purge': return doPurge(s, f, fid);
    case 'appease': return doAppease(s, f, fid);
    case 'plant': return doPlant(s, f, fid);
    case 'release': return doRelease(s, f, payload);
    default: return { ok: false, msg: '东厂不承此令。' };
  }
}

export function tick(s) {
  const f = ensure(s);
  let overMighty = 0;
  let disloyal = 0;
  f.list.forEach(g => {
    /* 盛极必衰：势力摸到天花板后会自然回落，不至于四党齐齐锁死在极值持续压民 */
    g.power = clamp(g.power + (g.power > 92 ? rnd(-5, -2) : rnd(-3, 4)), 0, 120);
    let ds = rnd(-2, 2);
    if (g.power > 70) ds += 2;
    if (g.loyalty < 40) ds += 2;
    g.suspicion = clamp(g.suspicion + ds, 0, 100);
    g.loyalty = clamp(g.loyalty + rnd(-1, 1) - (g.suspicion > 60 ? 1 : 0), 0, 100);
    if (chance(0.25)) g.members = clamp(g.members + rnd(-1, 2), 1, 99);
    if (g.power > 75) overMighty++;
    if (g.loyalty < 30) disloyal++;
  });
  /* 四党同盛不再叠加成每月 -4 的死局：本月合计最多 -2，且仍有回弹空间 */
  if (overMighty) s.minxin = clamp(s.minxin - Math.min(2, Math.ceil(overMighty / 2)), 0, 100);
  if (disloyal) s.huangwei = clamp(s.huangwei - Math.min(2, Math.ceil(disloyal / 2)), 0, 999);
  if (chance(0.28)) {
    const c = addClue(f, pick(f.list).id);
    jot(f, '密报：『' + nameOf(f, c.fid) + '』有隙，录得把柄——' + c.text + '。');
  }
}

export function panel(s) {
  const f = ensure(s);
  let html = '<h2>东厂 · 缉事厅</h2>';
  html += '<div class="hint">东厂掌侦伺、访拿、诏狱。查办须先积把柄，安抚可纾疑忌；' +
    '每布一眼线（15 万两）约增侦得把柄之机一成二。府库现银 <b>' + Math.round(s.treasury) + '</b> 万两。</div>';
  html += '<div class="hint">四党互为掣肘：势力过盛则压民心，忠诚过低则损皇威；每月或有密报自录把柄一纸。</div>';

  html += '<table class="tb"><tr><th>党名</th><th>职志</th><th>势力</th><th>忠诚</th><th>疑忌</th><th>把柄</th><th>眼线</th><th>处置</th></tr>';
  f.list.forEach(g => {
    html += '<tr>' +
      '<td><b>' + esc(g.name) + '</b></td><td>' + esc(g.tag) + '</td>' +
      '<td class="num">' + g.power + '</td><td class="num">' + g.loyalty + '</td>' +
      '<td class="num">' + g.suspicion + '</td><td class="num">' + clueCount(f, g.id) + '</td>' +
      '<td class="num">' + (f.eyes[g.id] || 0) + '</td><td>' +
      btn('investigate', g.id, '侦伺·10万') + ' ' +
      btn('purge', g.id, '查办') + ' ' +
      btn('appease', g.id, '安抚·30万') + ' ' +
      btn('plant', g.id, '布眼线·15万') +
      '</td></tr>';
  });
  html += '</table>';

  html += '<h4>在册把柄（' + f.clues.length + '）</h4>';
  html += f.clues.length
    ? '<div class="hint">' + f.clues.map(c => '· 『' + esc(nameOf(f, c.fid)) + '』' + esc(c.text)).join('<br>') + '</div>'
    : '<div class="hint">尚无实据，查办无从下手。</div>';

  html += '<h4>天牢 · 诏狱（' + f.cells.length + '）</h4>';
  if (!f.cells.length) html += '<div class="hint">狱中空虚，未有系囚。</div>';
  else {
    html += '<table class="tb"><tr><th>姓名</th><th>原职</th><th>案由</th><th></th></tr>';
    f.cells.forEach(c => {
      html += '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.post) + '</td>' +
        '<td>' + esc(c.reason) + '</td><td>' + btn('release', c.id, '开释') + '</td></tr>';
    });
    html += '</table>';
  }

  html += '<h4>缉事簿</h4><div class="hint">' +
    f.journal.map(j => '<div>· ' + esc(j) + '</div>').join('') + '</div>';
  return html;
}
