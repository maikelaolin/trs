/* 御极录 · 静态设定
 * 本文件为本仓库原创内容：架空年号、架空势力、自撰人名与事件文本。
 * 不依赖、也不复制任何第三方游戏的数据表。
 */
export const DATA = {
  periods: ['清晨', '晌午', '晚上', '深夜'],
  months: ['正月', '二月', '三月', '四月', '五月', '六月',
           '七月', '八月', '九月', '十月', '冬月', '腊月'],

  posts: ['丞相', '吏部尚书', '户部尚书', '礼部尚书',
          '兵部尚书', '刑部尚书', '工部尚书', '中央将军'],

  idleMax: 24,   // 候补人物上限，可反复张榜招贤

  taxOptions: [
    { name: '免除', rate: 0 },
    { name: '薄赋', rate: 0.08 },
    { name: '常制', rate: 0.15 },
    { name: '增输', rate: 0.22 },
    { name: '苛敛', rate: 0.30 }
  ],

  /* 营建项目：键名是技术标识，数值与文案为本仓库自定 */
  buildings: {
    jishi:    { name: '商市',   desc: '每级使岁入增益 +6%',        cost: 100, months: 3, max: 5 },
    simiao:   { name: '寺观',   desc: '每级安定 +2，灾异损耗减轻',   cost: 90,  months: 3, max: 5 },
    shuyuan:  { name: '书院',   desc: '每级提升贡举得士品第',       cost: 140, months: 4, max: 5 },
    jiaochang:{ name: '演武场', desc: '每级体能修习成效 +2',        cost: 110, months: 3, max: 5 },
    tiejiang: { name: '冶坊',   desc: '每级军备整备 +3',           cost: 160, months: 4, max: 5 },
    lingqin:  { name: '陵园',   desc: '每级延寿 +1',               cost: 220, months: 5, max: 3 }
  },

  /* 架空姓名库 */
  surnames: '晏祁陆沈谢崔裴萧顾苏温孟容纪闵傅殷阮卓闻霍虞'.split(''),
  givenNames: [
    '承霄', '望舒', '砚舟', '知微', '怀瑾', '清越', '景行', '云衢', '照野', '聿修',
    '临川', '思齐', '既明', '振鹭', '允执', '观澜', '枕石', '闻韶', '秉烛', '酌泉',
    '涉江', '停云', '寄北', '扶苏', '长庚', '玄同', '若木', '素履', '鹤鸣', '南枝'
  ],
  consortNames: [
    '晏清沅', '祁昭宁', '陆绾月', '沈蕴霜', '谢令姜', '崔明珰', '裴素商', '萧宛卿',
    '顾云绮', '苏若蘅', '温书岚', '孟妩', '容照', '纪柔嘉', '闵芷', '傅晚舟'
  ],
  childNames: [
    '承曜', '承安', '承宁', '承璧', '承璋', '承羽', '承筠', '承霁',
    '昭宁', '昭华', '昭容', '昭明', '昭和', '昭月', '昭宜', '昭音'
  ],

  /* 架空邻邦，按国力递进 */
  countries: [
    { name: '东夷', power: 40, desc: '滨海渔盐之邦，舟师轻捷。' },
    { name: '北朔', power: 62, desc: '草原骑部，秋冬常扰边塞。' },
    { name: '西戎', power: 84, desc: '据山谷要隘，甲兵精利。' },
    { name: '南越', power: 108, desc: '水网密布，瘴疠与象阵并存。' },
    { name: '瀚海', power: 136, desc: '跨漠商道之主，国力雄厚。' }
  ],

  /* 自撰每日纪事与随机事件文本 */
  chronicle: [
    '边庭无事，诸郡呈报如常。',
    '钦天监夜观天象，宜修文德。',
    '财政呈上岁计册，请御览。',
    '市井传言，南市来了一位游方策士。',
    '太后遣人问安，嘱保重身体。',
    '礼官奏：岁首当行祭天。',
    '将作监请修宫垣，以备秋霖。',
    '尚药局奏，今岁药材已齐。',
    '鸿胪寺报，远道使团将至。',
    '御史台言，诸郡考核已具。'
  ],
  events: [
    '各处仓廪渐实，民情稍安。',
    '秋雨连绵，道路泥泞，驿传迟缓。',
    '有司献瑞，然朕未以为喜。',
    '边郡奏报流民增多，宜加抚恤。',
    '太学诸生上书言事，言辞恳切。',
    '宫中旧籍散佚，令史官重辑。'
  ],

  /* 谥号与评断（自撰） */
  titles: {
    high: '熙皇帝', mid: '宁皇帝', low: '昭皇帝', bad: '厉皇帝', end: '哀皇帝'
  },

  /* 六部政务：每月每项可行一次，数值与文案均为本仓库自定 */
  decrees: {
    li: [
      { key: 'kaoke',    name: '考核百官', desc: '按籍核绩，黜陟有据',       cost: 8,  huangwei: 3, qinglian: 2 },
      { key: 'fengjue',  name: '封爵酬功', desc: '赐爵安众，群臣效力',       cost: 40, huangwei: 4, minxin: 1 },
      { key: 'waizhuan', name: '外调闲官', desc: '疏浚壅滞，量才器使',       cost: 0,  qinglian: 1, idleAdd: 1 },
      { key: 'rongji',   name: '清理冗籍', desc: '裁汰虚冒，岁出稍减',       cost: 0,  treasury: 18, minxin: -1 },
      { key: 'yixian',   name: '延揽遗贤', desc: '遣使访求草泽之士',         cost: 25, idleAdd: 1, huangwei: 1 },
      { key: 'fengzhi',  name: '核定俸秩', desc: '厘定等第，僚属无怨',       cost: 12, qinglian: 3, minxin: 1 },
      { key: 'xunan',    name: '巡按郡国', desc: '遣使分巡，察吏安民',       cost: 14, minxin: 2, qinglian: 1 },
      { key: 'biqin',    name: '避亲任官', desc: '杜请托之门，选途稍清',     cost: 0,  huangwei: 2, yexin: -3 }
    ],
    hu: [
      { key: 'junshu',   name: '均输平准', desc: '调剂物价，府库稍盈',       cost: 10, treasury: 32 },
      { key: 'changping',name: '常平积粟', desc: '丰年收储，以备凶岁',       cost: 30, minxin: 3 },
      { key: 'kuohu',    name: '清查户口增籍', desc: '重编版籍，赋源有自',       cost: 20, treasury: 20, minxin: -1 },
      { key: 'juanmian', name: '免除逋赋', desc: '宽免旧欠，民力得纾',       cost: 35, minxin: 5, huangwei: 1 },
      { key: 'jianfei',  name: '核减冗费', desc: '裁省浮支，岁计渐清',       cost: 0,  treasury: 24 },
      { key: 'quannong', name: '劝课农桑', desc: '遣官劝耕，仓廪渐实',       cost: 15, minxin: 2, treasury: 12 },
      { key: 'shuice',   name: '厘定税册', desc: '重造黄册，赋役均平',       cost: 12, treasury: 16, minxin: 1 },
      { key: 'cangchu',  name: '盘验仓储', desc: '稽核积贮，杜绝侵渔',       cost: 6,  qinglian: 2, treasury: 10 }
    ],
    li2: [
      { key: 'gongju',   name: '贡举取士', desc: '开榜选拔人才，以文取士',       cost: 20, huangwei: 2, idleAdd: 1 },
      { key: 'jiaosi',   name: '祭天天地', desc: '备礼告天，祈岁丰稔',       cost: 50, minxin: 4, huangwei: 4 },
      { key: 'banli',    name: '颁行新历', desc: '改正朔，授民以时',         cost: 18, huangwei: 3 },
      { key: 'yanqi',    name: '宴赐耆老', desc: '赐宴乡老，敦睦风化',       cost: 22, minxin: 3, kuaile: 2 },
      { key: 'tongshi',  name: '通市远邦', desc: '遣使互市，货殖流通',       cost: 30, treasury: 26 },
      { key: 'xiudian',  name: '修辑典章', desc: '命史官纂录旧制',           cost: 16, attr: { wenxue: 4 }, huangwei: 1 },
      { key: 'boshi',    name: '增置博士', desc: '广延师儒，讲明经术',       cost: 26, attr: { wenxue: 3 }, huangwei: 1 },
      { key: 'ciyan',    name: '赐宴使臣', desc: '柔远以礼，邦交益睦',       cost: 20, minxin: 1, huangwei: 2 }
    ],
    bing: [
      { key: 'jianyue',  name: '简阅京营', desc: '亲校卒伍，整备益精',       cost: 12, training: 5 },
      { key: 'xiujia',   name: '修缮甲械', desc: '补冶兵仗，军容一新',       cost: 28, training: 3, huangwei: 1 },
      { key: 'shubian',  name: '戍备边关', desc: '增置烽堠，以备不虞',       cost: 24, huangwei: 2, minxin: 1 },
      { key: 'fuxu',     name: '抚恤军眷', desc: '存问阵亡之家',             cost: 30, minxin: 3, kuaile: 1 },
      { key: 'kanyu',    name: '勘绘舆图', desc: '图写山川，用兵有据',       cost: 14, attr: { tineng: 2 }, huangwei: 1 },
      { key: 'kaoshang', name: '犒赏三军', desc: '赐帛劳军，士气稍振',       cost: 45, huangwei: 3, training: 2 },
      { key: 'tuntian',  name: '屯田实边', desc: '且耕且守，军食自给',       cost: 30, treasury: 14, minxin: 1 },
      { key: 'yizhan',   name: '整饬驿站', desc: '通达军报，缓急有恃',       cost: 16, huangwei: 1, training: 1 }
    ],
    xing: [
      { key: 'luqiu',    name: '录囚省狱', desc: '亲览狱辞，慎刑恤命',       cost: 8,  minxin: 2, huangwei: 1 },
      { key: 'dashe',    name: '大赦天下', desc: '宥过释囚，与民更始',       cost: 20, minxin: 4, huangwei: -1 },
      { key: 'anwen',    name: '按问贪墨', desc: '御史穷治，僚属知畏',       cost: 10, qinglian: 4, yexin: -6 },
      { key: 'ketiao',   name: '颁行科条', desc: '明定法守，狱讼有式',       cost: 12, huangwei: 2, minxin: 1 },
      { key: 'pingfan',  name: '平反冤滞', desc: '雪枉释诬，舆情称允',       cost: 6,  minxin: 3 },
      { key: 'sujing',   name: '肃清京畿', desc: '逻卒巡街，奸宄敛迹',       cost: 16, minxin: 2, huangwei: 2 },
      { key: 'jinsong',  name: '禁讼滋扰', desc: '抑豪右之讼，闾阎得安',     cost: 8,  minxin: 2 },
      { key: 'mingyuan', name: '鸣冤置鼓', desc: '设鼓于朝，民隐得达',       cost: 10, minxin: 3, huangwei: 1 }
    ],
    gong: [
      { key: 'junqu',    name: '浚治沟渠', desc: '疏通水道，免于潦旱',       cost: 35, minxin: 2, treasury: 10 },
      { key: 'chengyuan',name: '缮葺城垣', desc: '补筑倾圮，金汤益固',       cost: 40, huangwei: 2 },
      { key: 'xueshe',   name: '营建学舍', desc: '广置黉宇，以兴文教',       cost: 45, attr: { wenxue: 5 } },
      { key: 'zhouliang',name: '修造舟梁', desc: '以便行旅，商旅辐辏',       cost: 28, treasury: 18, minxin: 1 },
      { key: 'caimu',    name: '采办材木', desc: '储材待用，不夺农时',       cost: 20, treasury: 8, minxin: -1 },
      { key: 'jiangyi',  name: '均调匠役', desc: '更番轮作，民无偏累',       cost: 10, minxin: 2, jiankang: 1 },
      { key: 'guanxie',  name: '葺治官廨', desc: '修衙署以肃观瞻',           cost: 22, huangwei: 1, qinglian: 1 },
      { key: 'shuili',   name: '均平水利', desc: '分渠灌溉，农亩沾益',       cost: 32, minxin: 2, treasury: 12 }
    ]
  },

  help: [
    '《御极录》是一款架空的王朝养成模拟。你扮演一位初登大宝的君主，在一生之内治理邦国、经营宫闱、经纬四方。',
    '每月分清晨、晌午、晚上、深夜四个时段。清晨可上朝，晌午与晚上可往各处修习或游幸，深夜安寝后进入下一月。',
    '上朝时点六部官员出列奏事：吏部考核任免，户部调赋与普查，礼部贡举祭祀，兵部征募操练，刑部监察，工部营建。',
    '自身修习影响国政：文学关乎得士，武艺关乎安危，才艺关乎选侍，体能关乎精力，道德关乎史评。',
    '体力过低难以上朝，健康过低会染疾，快乐过低易生变故。三者互为牵动，须时时留意。',
    '宫闱之中可探望、选侍、抚育皇嗣并立储；四方邻邦按国力递进，须逐一平定。',
    '顶栏「万象」另有九类朝野诸务：卡牌、贡举名臣谱、军府边略、鸿胪邦交、东厂派系、皇嗣养成、内府珍玩、王朝鸿业、纪事谥榜，点页签切换，按月自行推演。',
    '清晨主界面的「御前急务」列出当下可办之事；右侧栏「史官评定」实时显示预测谥号与距下一等第还差多少分。',
    '寿终或病故之后，按一生功过评定谥号与评断。进度自动保存在本机，也可手动存读。',
    '【名词小抄】登基＝当上皇帝；年号＝朝代纪年的名号（本作「元熙」）；六部＝吏部(人事)、户部(财政)、礼部(礼乐科举)、兵部(军事)、刑部(司法)、工部(工程)；谥号＝身后依功过追赠的评价称号；史评＝史官给你的评分；鸿业＝王朝的宏大目标线；起居注＝皇帝的日常记录；皇嗣＝皇子；储君＝太子；配享太庙＝功臣牌位入祀皇家祖庙；贡举＝科举取士；禅位＝退位让贤。'
  ]
};
