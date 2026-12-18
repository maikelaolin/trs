/* 御极录 · 皇嗣养成（本仓库原创实现，原生 ES Modules，无外部依赖）
 * 数据仅存于 s.sys.children 命名空间；不新增其它顶层字段。
 */
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[rnd(0, a.length - 1)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const esc = v => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const OK = () => ({ ok: true });
const fail = msg => ({ ok: false, msg });

const ADULT = 16;         // 成年（可婚配）
const ABDICATE_AGE = 18;  // 冠龄（可禅让）
const COST = { tutor: 20, train: 15, marry: 40, pray: 25 };

const SPEC_LABEL = { wen: '文学', wu: '武艺', de: '德行', charm: '仪范' };
const SPECS = ['wen', 'wu', 'de', 'charm'];
const SPEC_NOTE = {
  wen: '通经史，善讲春秋大义',
  wu: '谙韬略，尝掌京营教习',
  de: '持身端方，动循礼法',
  charm: '博雅善容，长于典章'
};
const SUR = ['祁', '慕容', '闻人', '钟离', '澹台', '公孙', '令狐', '上官', '轩辕', '百里'];
const GIVEN = ['砚', '珩', '瞻', '邃', '霁', '岫', '濯', '骞', '珣', '翊', '颉', '邈'];
const CHILD_NAMES = ['昭', '琮', '璟', '昀', '翊', '霁', '瑶', '琬', '珩', '瑄', '祯', '宁', '琳', '珂', '璠', '昶'];

export const meta = {
  id: 'children',
  name: '皇嗣养成',
  desc: '延太傅、遣历练、议婚配、立储君，育宗枝以承大统，倦勤则可退位。'
};

/* ---------- 命名空间与档案 ---------- */
function makeTutors() {
  const n = 4 + rnd(0, 2); // 4-6 位候选
  const used = {};
  const list = [];
  for (let i = 0; i < n; i++) {
    let nm;
    do { nm = pick(SUR) + pick(GIVEN); } while (used[nm]);
    used[nm] = 1;
    const specialty = SPECS[i % SPECS.length];
    list.push({ id: i + 1, name: nm, skill: rnd(45, 92), specialty, desc: SPEC_NOTE[specialty] });
  }
  return list;
}

function makeProfile(age) {
  return {
    wen: rnd(20, 45), wu: rnd(15, 40), de: rnd(20, 45), charm: rnd(20, 45),
    age: age || 0, m: 0, tutor: null, trained: 0, married: false
  };
}

function db(s) {
  s.sys = s.sys || {};
  if (!s.sys.children) s.sys.children = { profiles: {}, tutors: makeTutors() };
  const d = s.sys.children;
  if (!d.profiles) d.profiles = {};
  if (!d.tutors || !d.tutors.length) d.tutors = makeTutors();
  return d;
}

/* 为尚未建档的皇嗣（含他处新添者）补档，视作新生 */
function sync(s) {
  const d = db(s);
  (s.children || []).forEach(c => {
    if (!d.profiles[c.id]) d.profiles[c.id] = makeProfile(0);
  });
  return d;
}

function log(s, msg, cls) {
  const t = (s.era || '') + (s.year || 1) + '年' + (s.month || 1) + '月';
  (s.log || (s.log = [])).push({ t, msg, cls: cls || '' });
  if (s.log.length > 240) s.log.shift();
}

function newId(s) {
  let mx = 0;
  [].concat(s.children || [], s.idle || [], s.harem || [], s.pregnant || [])
    .forEach(x => { const n = Number(x && x.id) || 0; if (n > mx) mx = n; });
  return mx + 1;
}

const btn = (action, param, label) =>
  '<button class="btn small" data-sys="children|' + action + '|' + param + '">' + label + '</button>';

/* ---------- 生命周期 ---------- */
export function init(s) {
  s.sys = s.sys || {};
  s.sys.children = Object.assign({ profiles: {}, tutors: [] }, s.sys.children || {});
  const d = s.sys.children;
  if (!d.profiles) d.profiles = {};
  if (!d.tutors || !d.tutors.length) d.tutors = makeTutors();
  sync(s);
}

export function tick(s) {
  if (s.over) return;
  const d = sync(s);
  const grown = [];
  let unrest = 0;
  (s.children || []).forEach(c => {
    const p = d.profiles[c.id];
    if (!p) return;
    p.m = (p.m || 0) + 1;                 // 每 12 月 +1 岁
    if (p.m >= 12) {
      p.m = 0;
      p.age = (p.age || 0) + 1;
      grown.push({ c, p });
      if (p.age === ADULT) log(s, '皇嗣' + esc(c.name) + '年届' + ADULT + '，宗人府奏请议婚。', 'important');
    }
    if (p.tutor) {                        // 属性随太傅才学小幅增长
      const t = d.tutors.find(x => x.id === p.tutor);
      if (t) p[t.specialty] = clamp(p[t.specialty] + Math.max(1, Math.round(t.skill / 30)), 0, 100);
    }
    if (p.age >= ADULT && !p.married) unrest += 1;
  });
  if (unrest > 1) {
    /* 两位以上皇嗣年长未议婚才有物议，且隔月一次：单月最多 -1，不会长期单向抽干民心 */
    const cur = s.year * 12 + s.month;
    if (cur % 2 === 0 && d.lastUnrest !== cur) {
      d.lastUnrest = cur;
      s.minxin = clamp((s.minxin || 0) - 1, 0, 100);
      log(s, '宗人府奏：皇嗣' + unrest + '人年长未议婚，市井颇有物议。', 'important');
    }
  }
  grown.forEach(({ c, p }) => {
    if (p.age !== ADULT) log(s, '皇嗣' + esc(c.name) + '齿长一岁，今 ' + p.age + ' 岁。');
  });
}

/* ---------- 面板 ---------- */
export function panel(s) {
  const d = sync(s);
  const T = d.tutors;
  const findT = id => T.find(t => t.id === Number(id));
  const bars = p => [
    ['文学', p.wen], ['武艺', p.wu], ['德行', p.de], ['仪范', p.charm]
  ].map(x => '<span class="tag">' + x[0] + ' ' + x[1] + '</span>').join(' ');

  let h = '';
  h += '<div class="card"><div class="card-hd">皇嗣养成 · 宗人府</div>';
  h += '<p class="muted">延太傅以育其才，遣历练以砺其志；及年而婚，择贤而立。储君既冠，可禅大统。</p></div>';

  if (!(s.children || []).length) {
    h += '<div class="card"><p>宫中尚无皇嗣，宗枝未蕃。可祷于高禖，以祈诞育。</p>';
    h += btn('pray', 0, '祈嗣 · ' + COST.pray + '万');
    h += ' <span class="muted">（府库 ' + Math.round(s.treasury || 0) + ' 万）</span></div>';
  } else {
    s.children.forEach(c => {
      const p = d.profiles[c.id] || makeProfile(0);
      const t = p.tutor ? findT(p.tutor) : null;
      h += '<div class="card">';
      h += '<div class="row"><b>' + esc(c.name) + '</b> <span class="muted">' +
        esc(c.gender) + ' · ' + p.age + '岁</span>' + (c.heir ? ' <span class="tag">储君</span>' : '') + '</div>';
      h += '<div>四维：' + bars(p) + '</div>';
      h += '<div class="muted">太傅：' +
        (t ? esc(t.name) + '（' + SPEC_LABEL[t.specialty] + '·才学 ' + t.skill + '）' : '未延师') +
        ' ｜ 婚配：' + (p.married ? '已成礼' : '未婚') + '</div>';
      h += '<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:6px">';
      T.forEach(x => { h += btn('tutor', c.id + '_' + x.id, '延' + esc(x.name)); });
      h += btn('train', c.id, '历练');
      h += btn('marry', c.id, '婚配');
      h += btn('heir', c.id, '立储');
      h += '</div></div>';
    });
  }

  h += '<div class="card"><div class="card-hd">太傅候选</div>';
  T.forEach(t => {
    h += '<div class="row"><span>' + esc(t.name) + '</span> <span class="muted">专' +
      SPEC_LABEL[t.specialty] + ' · 才学 ' + t.skill + '</span> <span class="muted">' + esc(t.desc) + '</span></div>';
  });
  h += '</div>';

  const heir = (s.children || []).find(c => c.heir);
  if (heir) {
    const p = d.profiles[heir.id] || makeProfile(0);
    h += '<div class="card"><div class="row"><span>储君 ' + esc(heir.name) + '（' + p.age + '岁）</span> ';
    h += p.age >= ABDICATE_AGE
      ? btn('abdicate', heir.id, '禅让 · 传位储君')
      : '<span class="muted">年未及冠（需 ' + ABDICATE_AGE + ' 岁），暂不可禅。</span>';
    h += '</div></div>';
  }
  if ((s.children || []).length) {
    h += '<div class="card row">' + btn('pray', 0, '祈嗣 · ' + COST.pray + '万') +
      ' <span class="muted">（府库 ' + Math.round(s.treasury || 0) + ' 万）</span></div>';
  }
  return h;
}

/* ---------- 动作 ---------- */
export function handle(s, action, payload) {
  const d = sync(s);
  const T = d.tutors;
  const findT = id => T.find(t => t.id === Number(id));
  const findC = id => (s.children || []).find(c => c.id === Number(id));

  switch (action) {
    case 'tutor': {
      const parts = String(payload).split('_');
      const c = findC(parts[0]);
      const t = findT(parts[1]);
      if (!c) return fail('宫中无此皇嗣。');
      if (!t) return fail('无此太傅候选。');
      if ((s.treasury || 0) < COST.tutor) return fail('府库不足，延师需 ' + COST.tutor + ' 万。');
      s.treasury -= COST.tutor;
      const p = d.profiles[c.id];
      p.tutor = t.id;
      const gain = Math.max(3, Math.round(t.skill / 8));
      p[t.specialty] = clamp(p[t.specialty] + gain, 0, 100);
      log(s, '延' + t.name + '为' + c.name + '太傅，授' + SPEC_LABEL[t.specialty] +
        '，' + SPEC_LABEL[t.specialty] + '进 ' + gain + '。', 'good');
      return OK();
    }
    case 'train': {
      const c = findC(payload);
      if (!c) return fail('宫中无此皇嗣。');
      if ((s.treasury || 0) < COST.train) return fail('府库不足，历练需 ' + COST.train + ' 万。');
      if (((s.vitals && s.vitals.tili) || 0) < 6) return fail('身体精力不济，难督历练。');
      s.treasury -= COST.train;
      s.vitals.tili = clamp(s.vitals.tili - rnd(4, 8), 0, 999);
      const p = d.profiles[c.id];
      const up = Math.random() < 0.5 ? 'wu' : 'wen';
      const g = rnd(3, 7);
      p[up] = clamp(p[up] + g, 0, 100);
      p.trained = (p.trained || 0) + 1;
      log(s, c.name + (up === 'wu' ? '赴校场习射' : '入书阁问学') + '，' +
        SPEC_LABEL[up] + '进 ' + g + '。', 'good');
      if (Math.random() < 0.18) {
        p.de = clamp(p.de - rnd(2, 5), 0, 100);
        log(s, c.name + '历练染恙，恃才稍骄，德行略损。', 'bad');
      }
      return OK();
    }
    case 'marry': {
      const c = findC(payload);
      if (!c) return fail('宫中无此皇嗣。');
      const p = d.profiles[c.id];
      if (p.married) return fail('此嗣已成礼。');
      if (p.age < ADULT) return fail('年未及岁，不宜婚配。');
      if ((s.treasury || 0) < COST.marry) return fail('府库不足，婚配需 ' + COST.marry + ' 万。');
      s.treasury -= COST.marry;
      p.married = true;
      s.huangwei = clamp((s.huangwei || 0) + 6, 0, 999);
      s.minxin = clamp((s.minxin || 0) + 4, 0, 100);
      log(s, '为' + c.name + '行纳徵之礼，六礼告成，朝野称贺。皇威、民心咸增。', 'good');
      return OK();
    }
    case 'heir': {
      const c = findC(payload);
      if (!c) return fail('宫中无此皇嗣。');
      (s.children || []).forEach(x => { x.heir = (x.id === c.id); });
      log(s, '册立' + c.name + '为储君，布告中外。', 'important');
      return OK();
    }
    case 'abdicate': {
      const heir = (s.children || []).find(c => c.heir);
      if (!heir) return fail('尚未册立储君，不可退位。');
      const p = d.profiles[heir.id];
      if (!p) return fail('储君无档，宗人府未备。');
      if (p.age < ABDICATE_AGE) return fail('储君年未及冠，未堪大统。');
      const score = Math.round(
        (p.wen + p.wu + p.de + p.charm) * 0.4 +
        (s.huangwei || 0) * 0.3 + (s.minxin || 0) * 0.3 +
        Math.min(s.treasury || 0, 3000) * 0.02 + (s.year || 1) * 2
      );
      const title = score >= 120 ? '熙朝禅圣' : score >= 80 ? '承明令主' :
        score >= 45 ? '守成之君' : '冲龄践祚';
      s.over = {
        reason: '君上倦勤，退位于储君' + heir.name + '，颐养天年。',
        title: title,
        score: score,
        desc: '在位 ' + (s.year || 1) + ' 载，择' + heir.gender + heir.name +
          '而授大统。储君四维：文学 ' + p.wen + '、武艺 ' + p.wu + '、德行 ' + p.de +
          '、仪范 ' + p.charm + '；府库余 ' + Math.round(s.treasury || 0) +
          ' 万，民心 ' + Math.round(s.minxin || 0) + '。史官赞其知人善让，拟号如上。'
      };
      log(s, '【禅让大典】' + s.over.reason + '新君' + heir.name +
        '践阼，史拟尊号：' + title + '。', 'important');
      return OK();
    }
    case 'pray': {
      if ((s.treasury || 0) < COST.pray) return fail('府库不足，祈嗣需 ' + COST.pray + ' 万。');
      s.treasury -= COST.pray;
      const id = newId(s);
      const gender = Math.random() < 0.52 ? '皇子' : '公主';
      const name = pick(CHILD_NAMES);
      s.children = s.children || [];
      s.children.push({ id: id, gender: gender, name: name, heir: false });
      d.profiles[id] = makeProfile(0);
      s.minxin = clamp((s.minxin || 0) + 2, 0, 100);
      log(s, '祷于高禖，宫中添嗣：' + gender + name + '，宗人府具籍。民心稍慰。', 'good');
      return OK();
    }
    default:
      return fail('未知动作：' + action + '。');
  }
}
