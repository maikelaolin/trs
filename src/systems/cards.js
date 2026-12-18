/* 御极录 · 卡牌系统（本仓库原创实现，架空卡面，无外部依赖）
 * 数据一律存于 s.sys.cards 命名空间：
 *   pool     剩余可抽取卡（完整卡对象）
 *   owned    已持有、尚未使用的卡
 *   active   施行中的策卡（含 left 剩余月数）
 *   equipped 已装备、每月提供被动的卡
 */
export const meta = {
  id: 'cards',
  name: '卡牌',
  desc: '抽卡启策、装备帝臣妃卡，以机要之力佐理朝政。'
};

/* ---------- 卡池定义（名称、文案均为架空自撰） ---------- */
const KIND = { di: '帝卡', chen: '臣卡', fei: '妃卡', ce: '策卡' };
const EFF_NAME = {
  treasury: '库银', minxin: '民心', huangwei: '皇威', training: '训练',
  tili: '精力', jiankang: '康健', kuaile: '欢愉',
  wenxue: '文学', wuyi: '武艺', caiyi: '才艺', daode: '德行', tineng: '体能'
};

/* 每张：id / name / kind / desc / eff / turns(策卡持续月数) */
const DEFS = [
  { id:'di1', name:'承天御极', kind:'di', desc:'践阼之初，正名定分，威仪自生。', eff:{ huangwei:6, daode:1 } },
  { id:'di2', name:'宵旰勤政', kind:'di', desc:'日理万几，不敢自逸，学问日进。', eff:{ wenxue:2, tili:2 } },
  { id:'di3', name:'尚武讲兵', kind:'di', desc:'亲阅京营，弓马之事未尝稍辍。', eff:{ wuyi:2, training:1 } },
  { id:'di4', name:'虚怀纳谏', kind:'di', desc:'广开言路，容受直言，民情得上达。', eff:{ minxin:1, daode:2 } },
  { id:'di5', name:'游艺翰墨', kind:'di', desc:'万几之暇，寄情书画以养性。', eff:{ caiyi:2, kuaile:1 } },
  { id:'di6', name:'强基固本', kind:'di', desc:'节用爱人，培植邦本于无形。', eff:{ tineng:2, treasury:2 } },

  { id:'chen1', name:'理财政使', kind:'chen', desc:'善榷算、核簿籍，府库渐以充。', eff:{ treasury:4 } },
  { id:'chen2', name:'循良郡守', kind:'chen', desc:'所至劝课农桑，百姓安其教化。', eff:{ minxin:2 } },
  { id:'chen3', name:'治军都尉', kind:'chen', desc:'严明部伍，勤于校阅而不扰民。', eff:{ training:2 } },
  { id:'chen4', name:'督造将作', kind:'chen', desc:'亲核工程，杜绝侵冒之弊。', eff:{ treasury:2, daode:1 } },
  { id:'chen5', name:'绣衣直指', kind:'chen', desc:'持法绳下，纲纪由是肃然。', eff:{ huangwei:3, minxin:1 } },
  { id:'chen6', name:'鸿胪典客', kind:'chen', desc:'通四夷之好，柔远人以来归。', eff:{ minxin:1, treasury:2 } },

  { id:'fei1', name:'椒房解语', kind:'fei', desc:'婉娈善伺意，足慰此宵旰之劳。', eff:{ kuaile:2 } },
  { id:'fei2', name:'调膳尚食', kind:'fei', desc:'亲调汤药，颐养身体于起居间。', eff:{ jiankang:2 } },
  { id:'fei3', name:'承欢侍宴', kind:'fei', desc:'一觞一咏之间，暂忘万几之烦。', eff:{ kuaile:1, tili:2 } },
  { id:'fei4', name:'内治有方', kind:'fei', desc:'宫闱肃睦，人主无内顾之忧。', eff:{ daode:1, kuaile:1 } },
  { id:'fei5', name:'静好宜家', kind:'fei', desc:'安神养性，劝以起居有节。', eff:{ jiankang:1, tili:1 } },
  { id:'fei6', name:'解忧清谈', kind:'fei', desc:'相对忘忧，心神俱为之畅。', eff:{ kuaile:1, minxin:1 } },

  { id:'ce1', name:'轻徭薄赋', kind:'ce', desc:'数月之内减赋，与民休息。', eff:{ minxin:4, treasury:-2 }, turns:4 },
  { id:'ce2', name:'通商惠工', kind:'ce', desc:'弛关禁、平物价，百货流通。', eff:{ treasury:8 }, turns:3 },
  { id:'ce3', name:'大阅京营', kind:'ce', desc:'犒军校武，旌旗所指士气大振。', eff:{ training:5, huangwei:2 }, turns:3 },
  { id:'ce4', name:'尊儒崇学', kind:'ce', desc:'广设讲席，令文风蔚然兴起。', eff:{ wenxue:3, daode:2 }, turns:4 },
  { id:'ce5', name:'颁诏安民', kind:'ce', desc:'遣使宣慰州郡，抚循疮痍。', eff:{ minxin:3, huangwei:2 }, turns:3 },
  { id:'ce6', name:'整饬武备', kind:'ce', desc:'缮甲兵、实边储，以备不虞。', eff:{ wuyi:2, training:3 }, turns:4 },
  { id:'ce7', name:'广求直言', kind:'ce', desc:'下诏求言，藉以察民间之隐。', eff:{ minxin:2, daode:2, kuaile:1 }, turns:3 },
  { id:'ce8', name:'均输平准', kind:'ce', desc:'官为斡旋，调剂有无而抑兼并。', eff:{ treasury:6, minxin:1 }, turns:5 }
];

/* ---------- 内部工具 ---------- */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
const ok = msg => ({ ok: true, msg });
const fail = msg => ({ ok: false, msg });
const effText = eff => Object.keys(eff)
  .map(k => (EFF_NAME[k] || k) + (eff[k] >= 0 ? '+' : '') + eff[k]).join(' · ');

function log(s, msg, cls) {
  s.log.push({
    t: (s.era || '') + (s.year || 0) + '年' + (s.month || 1) + '月',
    msg: '［卡牌］' + msg, cls: cls || ''
  });
  if (s.log.length > 240) s.log.shift();
}

/* 按 eff 对主状态做简单加减，并逐项做上下限保护 */
function applyEff(s, eff) {
  const A = s.attrs, V = s.vitals;
  for (const k in eff) {
    const v = eff[k];
    switch (k) {
      case 'treasury': s.treasury = Math.max(0, Math.round(s.treasury + v)); break;
      case 'minxin': s.minxin = clamp(s.minxin + v, 0, 100); break;
      case 'huangwei': s.huangwei = clamp(s.huangwei + v, 0, 999); break;
      case 'training': s.army.training = clamp(s.army.training + v, 0, 100); break;
      case 'tili': V.tili = clamp(V.tili + v, 0, 999); break;
      case 'jiankang': V.jiankang = clamp(V.jiankang + v, 0, 100); break;
      case 'kuaile': V.kuaile = clamp(V.kuaile + v, 0, 100); break;
      default: if (k in A) A[k] = clamp(A[k] + v, 0, 1000);
    }
  }
}

/* ---------- 生命周期 ---------- */
export function init(s) {
  s.sys = s.sys || {};
  const pool = DEFS.map(c => ({ ...c, eff: { ...c.eff } }));
  const owned = [];
  const give = (kind, n) => {
    const cand = pool.filter(c => c.kind === kind).map(c => c.id);
    for (let k = 0; k < n && cand.length; k++) {
      const id = cand.splice(Math.floor(Math.random() * cand.length), 1)[0];
      const pi = pool.findIndex(c => c.id === id);
      owned.push(pool.splice(pi, 1)[0]);
    }
  };
  give('di', 1);   // 开局发 1 张帝卡
  give('chen', 2); // 开局发 2 张臣卡
  s.sys.cards = { pool, owned, active: [], equipped: [], turn: 0 };
}

/* 旧档（尚无 s.sys）按需补齐，避免月结永久空转 */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.cards) init(s);
  return s.sys.cards;
}

/* 每月结算：装备被动逐月叠加；策卡逐月生效、递减、到期移除 */
export function tick(s) {
  const C = ensure(s);
  C.turn = (C.turn || 0) + 1;
  C.equipped.forEach(c => applyEff(s, c.eff));
  for (let i = C.active.length - 1; i >= 0; i--) {
    const a = C.active[i];
    applyEff(s, a.eff);
    a.left--;
    if (a.left <= 0) {
      log(s, '策「' + a.name + '」施行期满，已撤。');
      C.active.splice(i, 1);
    }
  }
}

/* ---------- 动作 ---------- */
export function handle(s, action, payload) {
  const C = ensure(s);
  const id = String(payload == null ? '' : payload);

  if (action === 'draw') {
    if (s.treasury < 20) return fail('府库不足，抽取需 20 万。');
    if (!C.pool.length) return fail('卡池已空，无可抽之卡。');
    s.treasury -= 20;
    const card = C.pool.splice(Math.floor(Math.random() * C.pool.length), 1)[0];
    C.owned.push(card);
    log(s, '耗费 20 万，抽得「' + card.name + '」（' + KIND[card.kind] + '）。', 'good');
    return ok('抽得「' + card.name + '」。');
  }

  if (action === 'equip') {
    const i = C.owned.findIndex(c => c.id === id);
    if (i < 0) return fail('未持有此卡，无法装备。');
    const card = C.owned[i];
    if (card.kind === 'ce') return fail('策卡须「启用」，不可装备。');
    if (C.equipped.length >= 3) return fail('装备位已满（至多 3 张），请先卸下。');
    C.owned.splice(i, 1);
    C.equipped.push(card);
    applyEff(s, card.eff); // 装备即时见效，作为开局加成
    log(s, '装备「' + card.name + '」，即时见效，此后每月持续。', 'good');
    return ok('已装备「' + card.name + '」。');
  }

  if (action === 'play') {
    const i = C.owned.findIndex(c => c.id === id);
    if (i < 0) return fail('未持有此策卡。');
    const card = C.owned[i];
    if (card.kind !== 'ce') return fail('仅策卡可启用。');
    if (C.active.some(a => a.id === card.id)) return fail('此策已在施行。');
    C.owned.splice(i, 1);
    C.active.push({ ...card, left: card.turns || 3 });
    applyEff(s, card.eff); // 启用即见效
    log(s, '启用策「' + card.name + '」，将施行 ' + (card.turns || 3) + ' 月。', 'good');
    return ok('策「' + card.name + '」已启用。');
  }

  if (action === 'giveup') {
    let list = C.owned, i = list.findIndex(c => c.id === id);
    if (i < 0) { list = C.equipped; i = list.findIndex(c => c.id === id); }
    if (i < 0) return fail('未持此卡，无法弃置。');
    const card = list.splice(i, 1)[0];
    C.pool.push(card); // 弃置归库，卡池回升
    log(s, '弃置「' + card.name + '」，归入卡池。');
    return ok('已弃置「' + card.name + '」。');
  }

  return fail('未知卡牌动作：' + action);
}

/* ---------- 面板 ---------- */
export function panel(s) {
  const C = ensure(s);
  const btn = (act, arg, label) =>
    '<button class="btn small" data-sys="cards|' + act + '|' + arg + '">' + label + '</button>';
  const box = (card, extra, actions) =>
    '<div style="border:1px solid var(--gold);background:var(--cream-2);padding:8px 10px;border-radius:2px">' +
      '<div style="font-family:var(--font-display);color:var(--red-deep);font-weight:700">' +
        card.name + ' <span class="chip" style="padding:1px 6px">' + (KIND[card.kind] || '') + '</span></div>' +
      '<div class="desc" style="margin:4px 0;font-size:12px">' + card.desc + '</div>' +
      '<div style="font-size:12px;color:var(--ink-dim)">' + effText(card.eff) + (extra || '') + '</div>' +
      '<div style="margin-top:6px">' + actions + '</div>' +
    '</div>';

  const ownedHtml = C.owned.length
    ? C.owned.map(c => {
        const acts = (c.kind === 'ce' ? btn('play', c.id, '启用') : btn('equip', c.id, '装备')) +
                     btn('giveup', c.id, '弃置');
        return box(c, c.kind === 'ce' ? ' · 持续 ' + (c.turns || 3) + ' 月' : '', acts);
      }).join('')
    : '<div class="desc">（暂无，可于右侧抽取）</div>';
  const equipHtml = C.equipped.length
    ? C.equipped.map(c => box(c, ' · 每月被动', btn('giveup', c.id, '卸下'))).join('')
    : '<div class="desc">（无）</div>';
  const activeHtml = C.active.length
    ? C.active.map(a => box(a, ' · 剩 ' + a.left + ' 月', '<span class="chip">施行中</span>')).join('')
    : '<div class="desc">（无施行中的策卡）</div>';

  const chips = '<div class="chips">' +
    '<span class="chip">库银 ' + Math.round(s.treasury) + ' 万</span>' +
    '<span class="chip">持有 ' + C.owned.length + '</span>' +
    '<span class="chip">装备 ' + C.equipped.length + '/3</span>' +
    '<span class="chip">施行 ' + C.active.length + '</span>' +
    '<span class="chip">卡池 ' + C.pool.length + ' 张</span>' +
    '<span class="chip">历经 ' + (C.turn || 0) + ' 月</span></div>';

  return '<h2>卡牌 · 御前机要</h2>' +
    '<div class="hint">抽取耗帑 20 万；帝卡、臣卡、妃卡可「装备」，即时见效并每月持续；' +
    '策卡须「启用」，按标注月数逐月生效，期满自撤；弃置之卡归入卡池。</div>' +
    chips +
    '<div style="margin:0 0 12px">' + btn('draw', '0', '抽取一张（耗 20 万）') + '</div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start">' +
      '<div style="flex:2;min-width:280px">' +
        '<h4>已持有（' + C.owned.length + '）</h4><div class="grid">' + ownedHtml + '</div>' +
      '</div>' +
      '<div style="flex:1;min-width:220px">' +
        '<h4>装备中（' + C.equipped.length + '）</h4><div class="grid">' + equipHtml + '</div>' +
        '<h4>施行中的策卡（' + C.active.length + '）</h4><div class="grid">' + activeHtml + '</div>' +
        '<h4>卡池</h4><div class="desc">尚余 ' + C.pool.length + ' 张可抽取。</div>' +
        btn('draw', '0', '抽取') +
      '</div>' +
    '</div>';
}
