// 反制阵容搜索器（给定敌方布阵，搜我方 16 英雄 + 1 神兽，使净胜差最大）
// 设计要点：
//  1) 依赖注入 calcAll/makeSlots/heroCard/petCard/heroesMap，避免与页面文件循环依赖；
//  2) 计算按 step(budgetMs) 分片执行，调用方用 setTimeout 驱动，避免卡住小程序 UI；
//  3) 算法：多种子骨架（数值/削弱/阵营/羁绊）→ 逐格局部精修。
//     骨架补位顺序为 后排 → 前排 → 中排：后排先挑高智力（决定军师技归属），再挑前排武力，
//     否则高智英雄会被中排先抢走，导致军师技打不过对面。
// 协同口径：评估（全量模拟）已计入羁绊/阵营加成，短名单排序与羁绊骨架负责把
// 「协同强但面板数值平平」的英雄带进候选，避免搜索一味堆单体战力总和。
const teamBuffData = require('../data/teamBuff.js')
const eraSkillData = require('../data/eraSkill.js')
// 号位规则沿用客户端：前排[1,4,7,10,13,16] 中排[2,5,8,11,14,17] 后排[3,6,9,12,15,18]
// 进化卡前缀（2026-12-08 补赛博·）：四种前缀共 108 张，基础卡带 evolve 字段指向进化形态 id。
// 同一基础英雄只保留一张（品质最高）——游戏规则：拥有进化形态后基础形态从卡池消失，
// 赛博·蚩尤与蚩尤同阵是不可能实现的阵容（用户实测反馈）
const EVO_RE = /^(飞仙|戏魂|黄金甲|赛博)·/
const ROWS = { back: [0, 1, 2, 3, 4, 5], mid: [6, 7, 8, 9, 10, 11], front: [12, 13, 14, 15, 16, 17] }
const ROW_OF = {}
Object.keys(ROWS).forEach((r) => ROWS[r].forEach((i) => { ROW_OF[i] = r }))
const QUOTA = { back: 5, front: 6, mid: 5 } // 5+6+5=16 英雄，后排第 6 格留空
const PET_SLOT = 11 // 17 号位：中排第 6 列
const MAX_HEROES = 16
// 神兽只有一只（面板单选），但放在哪个号位仍然影响出手顺序与三排战力，
// 所以收尾固定做一轮「1 只 × 18 格」精扫；若将来恢复多兽候选，候选过多时先粗筛。
const PET_SCREEN_MIN = 12
const PET_SCREEN_TOP = 10

function baseName(n) {
  return String(n || '').replace(EVO_RE, '')
}
// 固定种子 PRNG（mulberry32）：动态评估时把 Math.random 临时替换，
// 让「同一套阵容」的战斗结果可复现——否则爬山/退火会因采样噪声反复横跳。
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function hashSlots(slots) {
  let h = 2166136261
  slots.forEach((u, i) => {
    const s = u ? (u.name || String(u.id || 'p')) + '#' + i : '-'
    for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619) }
  })
  return h >>> 0
}
function avg(v) {
  return v && v.length ? (v[0] + v[1]) / 2 : 0
}
// 区间对象（{min,max}）取均值
function avgR(x) {
  return x && x.min !== undefined ? (x.min + x.max) / 2 : 0
}
// 英雄技能文案是否直接作用于某一排（削弱敌方该排 +2 / 增益我方该排 +1）
const ZH_ROW = { front: '前排', mid: '中排', back: '后排' }
function rowHit(h, row) {
  const zh = ZH_ROW[row]
  if (!zh) return 0
  const d = (h.skill && h.skill.desc) || ''
  let s = 0
  if (new RegExp('(敌军|敌方)[^。；]{0,24}' + zh).test(d)) s += 2
  if (new RegExp('(我军|我方)[^。；]{0,24}' + zh).test(d)) s += 1
  return s
}

function createJob(opts) {
  const calcAll = opts.calcAll
  const makeSlots = opts.makeSlots
  const heroCard = opts.heroCard
  const petCard = opts.petCard
  const heroesMap = opts.heroesMap
  const enemySlots = opts.enemySlots
  const pet = opts.pet || null
  // 神兽候选（用户勾选已解锁的那些）：英雄搜完后统一择优「换哪只 + 放哪个格」
  const petList = (opts.pets && opts.pets.length ? opts.pets.slice() : (pet ? [pet] : []))
  if (pet && petList.indexOf(pet) < 0) petList.unshift(pet)
  const isPet = (u) => !!u && petList.indexOf(u) >= 0
  // 搜索路径专用随机流（独立于战斗采样的种子）：
  // evaluate 里的 Math.random 只在战斗模拟期间被临时替换（保护采样可复现），
  // 而 randomMove/退火用的全局 Math.random 从未固定 → 每次生成阵容都不同、
  // 胜率在 47%~92% 剧烈波动，运气差就掉到 50% 以下被误判「找不到可胜阵容」。
  // 这里用「敌方阵容 + 选定神兽」派生固定种子，让整次生成完全可复现。
  const searchSeed = hashSlots((enemySlots || []).concat(pet ? [pet] : []))
  const rng = mulberry32(searchSeed)
  let budgetBonus = 0
  const allowEvo = opts.allowEvolution !== false
  // 共鸣英雄（cf=1，全库 13 张均为戏魂前缀）限制开关（2026-12-08 用户定案）：
  // 共鸣是「不需要搭档、全羁绊自动激活」的稀缺资源，普通玩家拥有极少，
  // 优先级应低于阵营+普通羁绊；两级生成时第 1 级传 allowResonance:false 排除，
  // 打不赢再回退全池把共鸣当补充。
  const allowResonance = opts.allowResonance !== false
  // 用户屏蔽的英雄：按精确卡名屏蔽（如「黄金甲·精卫」），不影响同武将的其他卡（如基础「精卫」）
  const bannedNames = {}
  ;(opts.bannedNames || []).forEach((n) => { if (n) bannedNames[n] = 1 })
  // 自动排除敌方在阵英雄（默认开启，供旧镜像基准等场景用）。
  // 2026-12-06 用户定案：生成克制阵容时【不启用】此排除（页面传 excludeEnemyHeroes:false）——
  // 镜像是被允许的，只是不要一味镜像；一刀切排除会把「用敌方同款英雄拼更强组合」的正解也禁掉
  // （Z37 敌方：排除后仅 53% 临界被判找不到，放开后 85%）。动态评估会择优，实测同号位仅 8~13/16，
  // 并非逐号位照抄。保留此开关仅供回归基准测试用，默认行为不变。
  if (opts.excludeEnemyHeroes !== false && enemySlots) {
    enemySlots.forEach((s) => {
      const u = s && s.unit
      if (u && u.kind !== 'pet' && u.name) bannedNames[u.name] = 1
    })
  }
  const maxEvals = opts.maxEvals || 1100
  const maxPasses = opts.maxPasses || 3
  // 羁绊/阵营偏好（2026-12-08 用户定案）：生成时优先考虑羁绊、阵营加成，降低对高单体进化英雄的依赖。
  // 纯动态分裁决下「面板硬但零羁绊」的进化英雄堆总是赢——实战里用户未必养得起这些高级形态；
  // 羁绊/阵营阵容用基础英雄也能发挥。两处注入：
  //   ① 候选排序加 syn 加分 → 羁绊/阵营英雄能进短名单（退火 80% 换人都从短名单抽）；
  //   ② evaluate 加偏好项 → 同等战力下偏向羁绊多的组合（tie-break 量级，不淹没碾压差）。
  // 最终胜负仍由动态模拟裁决 + 生成后 400 场验证兜底；fetterBias=0 可关掉回到纯战力口径。
  const fetterBias = opts.fetterBias === undefined ? 1 : opts.fetterBias
  // 量级实验（tools/test-fetter-bias.js）：unit=8 时雷兽胜率 32.8%→6.3%（bias 反噬战力），
  // 降到 2：syn 差 200 点 ≈ 400 分 tie-break，只影响势均力敌的候选，不淹没碾压差
  const SYN_EVAL_UNIT = 2
  const SYN_SORT = 2000   // 排序键：syn=1.0 ≈ +2000 面板点，够把「数值平庸但凑羁绊」的英雄拉进短名单

  const enemyModel = { slots: enemySlots }
  const cardCache = {}

  // ---------- 敌方三排战力分析 → 重点排 ----------
  // 敌方战力最高的一排是它的"输出核心"，克制生成围绕该排优先落子：
  // 填位顺序让该排提前、短名单把技能直接作用于该排的英雄排到最前。
  // 最终好坏仍由全量模拟的净胜差裁决，这里只是搜索引导。
  let focusRow = null
  let enemyRows = null
  try {
    const er = calcAll({ ours: { slots: makeSlots() }, enemy: enemyModel }).enemy.rows
    enemyRows = [
      { row: 'front', label: '前排', v: Math.round(avgR(er.front)) },
      { row: 'mid', label: '中排', v: Math.round(avgR(er.mid)) },
      { row: 'back', label: '后排', v: Math.round(avgR(er.back)) },
    ].sort((a, b) => b.v - a.v)
    if (enemyRows[0].v > 0) focusRow = enemyRows[0].row
  } catch (e) {
    focusRow = null
  }
  // 敌方各排战力（均值）：减益价值折算的基数——削敌方一排 N% ≈ 等效 N%×该排战力的净差收益
  const enemyRowVal = { front: 0, mid: 0, back: 0 }
  if (enemyRows) enemyRows.forEach((x) => { enemyRowVal[x.row] = x.v })
  const enemyRowSum = enemyRowVal.front + enemyRowVal.mid + enemyRowVal.back
  // 军师技（2026-11-01 客户端 animalAdviser 破译 + 2026-12-08 用户定案）：
  // 不是「持有者」技能——双方比较后排智力总和（技能结算后），更强一方发动；
  // 等级 = 敌方后排智力/己方后排智力（千分比）：≥1000(均势)→L1 万箭齐发，714-833→L2，
  // 526-714→L3，400-526→L4 昆阳陨星，333-400→L5，250-333→L6，200-250→L7，<200(碾压5倍+)→L8。
  // 效果为对敌减益：L1-3 前排武力-4/5/6%，L4-8 全体武智-7/10/15/20/30%。
  // 「我方军师技:效果+X%」等元效果只是发动后的百分点修正（伏羲+3%等），排序中只作小项。
  const SCHEME_LV = [
    // [比值上限(敌/我)，是否削全体，削减百分点]
    [1000, false, 4], [833, false, 5], [714, false, 6], [526, true, 7],
    [400, true, 10], [333, true, 15], [250, true, 20], [0, true, 30],
  ]
  const schemeLvOf = (ratio) => {
    for (let k = 0; k < SCHEME_LV.length; k++) if (ratio >= SCHEME_LV[k][0]) return { all: SCHEME_LV[k][1], pts: SCHEME_LV[k][2] }
    return { all: true, pts: 30 }
  }
  const schemeMetaOf = (desc) => {
    const out = { boost: 0, weaken: 0, immune: 0 }
    String(desc || '').split(/[\n;；]/).forEach((line) => {
      const b = line.match(/我方军师技[::]?\s*效果\s*\+\s*(\d+(?:\.\d+)?)\s*%/)
      if (b) out.boost += parseFloat(b[1])
      const w = line.match(/敌[方军]的?军师技效果\s*-\s*(\d+(?:\.\d+)?)\s*%/)
      if (w) out.weaken += parseFloat(w[1])
      if (/无视敌军的?军师技/.test(line)) out.immune = 1
    })
    return out
  }
  // 敌方后排战力（=后排智力合计口径，与 poolBases 的 avg(iq) 同量纲）
  const enemyBackVal = enemyRowVal.back

  // ---------- 候选池：排除 NPC/神话系与被屏蔽英雄，同名（含进化卡）取品质最高的一张 ----------
  const bestByName = {}
  Object.keys(heroesMap).forEach((k) => {
    const h = heroesMap[k]
    if (!h || !h.name || !h.quality || h.quality <= 1) return
    if (h.era === '神话' || h.title === '妖魔鬼怪') return
    if (!allowEvo && EVO_RE.test(h.name)) return
    if (!allowResonance && h.cf === 1) return
    const bn = baseName(h.name)
    if (bannedNames[h.name]) return // 精确卡名命中才排除，进化版与基础版互不影响
    const prev = bestByName[bn]
    if (!prev || h.quality > prev.quality) bestByName[bn] = h
  })
  // ---------- 协同价值（羁绊 + 阵营）----------
  // 单体数值只是下限：羁绊搭档同池、阵营凑档的乘数加成同样左右净胜差。
  // 这里估算每个候选「入队后可激活的羁绊 pct + 阵营档位 pct」，反哺到短名单排序，
  // 并新增羁绊骨架种子；最终好坏仍由全量模拟裁决。
  const poolBases = Object.keys(bestByName)
  const poolQ5 = poolBases.filter((bn) => bestByName[bn].quality === 5)
  // 激活判定与页面口径一致：共鸣 cf=1 直接激活；指定搭档全在池内；或池内 5 品基础名数量达标
  function bondPctOf(h, bases) {
    let sum = 0
    const isIn = (p) => bases.indexOf(p) >= 0
    ;(h.fetters || []).forEach((ft) => {
      let ok = false
      if (h.cf) ok = true
      else if (ft.heroes && ft.heroes.length) ok = ft.heroes.every(isIn)
      else if (ft.number) {
        let cnt = 0
        poolQ5.forEach((b) => { if (b !== baseName(h.name) && isIn(b)) cnt++ })
        ok = cnt >= ft.number
      }
      if (!ok) return
      // 带符号提取：我方 +N%/−N% 原号计入；敌方 ±N% 反号（削敌方=收益）
      const eff = String(ft.effect || '')
      const foe = /(敌方|敌军)/.test(eff)
      const m = eff.match(/([+-]?\d+(?:\.\d+)?)%/g)
      if (m) m.forEach((s) => { const v = parseFloat(s); sum += foe ? -v : v })
    })
    return sum
  }
  // 阵营档位（teamBuff 表）：同阵营 n 人（巅峰并入最大阵营）→ 全体武智 +pct
  const BUFF = {}
  teamBuffData.forEach((t) => { BUFF[t.n] = t.pct / 10 })
  const eraCntPool = {}
  let peakPool = 0
  poolBases.forEach((bn) => {
    const e = bestByName[bn].era
    if (!e) return
    if (e === '巅峰') { peakPool++; return }
    eraCntPool[e] = (eraCntPool[e] || 0) + 1
  })
  function eraBuffPct(c) {
    if (c < 3) return 0
    return BUFF[Math.min(c, 10)] || 0
  }
  // 时代技能（阵营人数 3/6/10 档解锁）的价值：带符号、分敌我——
  // 我方 ±N% 原号、敌方 ±N% 反号（削敌方/防敌方增益都算收益）。
  // 阵营引导因此不只看 buff 档位，凑档解锁强减益技（破军/惑心类）同样有吸引力
  function eraSkillPts(era, c) {
    let sum = 0
    ;[3, 6, 10].forEach((tier) => {
      if (c < tier) return
      const sk = eraSkillData.filter((s) => s.era === era && s.tier === tier)[0]
      if (!sk) return
      String(sk.desc || '').split(/[\n;；]/).forEach((line) => {
        if (!/武力|智力/.test(line)) return
        const foe = /(敌方|敌军)/.test(line)
        const m = line.match(/([+-]?\d+(?:\.\d+)?)%/g)
        if (m) m.forEach((s) => { const v = parseFloat(s); sum += foe ? -v : v })
      })
    })
    return sum
  }
  function eraPctFor(era) {
    if (!era || era === '神话') return 0
    let c = eraCntPool[era] || 0
    const merged = (cnt) => {
      let cc = cnt
      if (peakPool) {
        let best = 0
        Object.keys(eraCntPool).forEach((e) => { if (eraCntPool[e] > best) best = eraCntPool[e] })
        if (cc === best) cc += peakPool
      }
      return cc
    }
    if (era === '巅峰') {
      let best = 0
      Object.keys(eraCntPool).forEach((e) => { if (eraCntPool[e] > best) best = eraCntPool[e] })
      const mc = best + peakPool
      return eraBuffPct(mc) + eraSkillPts(eraCntPool && Object.keys(eraCntPool).length ? Object.keys(eraCntPool).find((e) => eraCntPool[e] === best) || era : era, mc) / 100
    }
    const mc = merged(c)
    // 阵营 buff 是全队百分比（0.04~0.18 小数），时代技 pts 是百分数点（如 8=8%）：统一成小数
    return eraBuffPct(mc) + eraSkillPts(era, mc) / 100
  }
  // 英雄技能减益价值：敌方百分比削弱/钉底（必定取最小值）→ 折算等效战力点数。
  // 只做排序引导（目标就是拉大攻守净差，裁判仍是全量模拟）
  function debuffPtsOf(desc) {
    const pts = { front: 0, mid: 0, back: 0, all: 0 }
    String(desc || '').split(/[\n;；]/).forEach((line) => {
      if (!/(敌方|敌军)/.test(line) || !/武力|智力/.test(line)) return
      // 触发概率折算：「60%概率敌军后排智力-60%」按 0.6 计，且剔除概率数字本身
      let prob = 1
      let rest = line
      const pm = line.match(/(\d+(?:\.\d+)?)%概率/)
      if (pm) { prob = parseFloat(pm[1]) / 100; rest = line.replace(pm[0], '') }
      let row = null
      if (/前排/.test(rest)) row = 'front'
      else if (/中排/.test(rest)) row = 'mid'
      else if (/后排/.test(rest)) row = 'back'
      const base = row ? enemyRowVal[row] : enemyRowSum
      let gain = 0
      const m = rest.match(/([+-]?\d+(?:\.\d+)?)%/g)
      if (m) m.forEach((s) => { gain += prob * (-parseFloat(s)) / 100 * base })
      if (/必定取最小值/.test(rest)) gain += prob * 0.25 * base
      if (row) pts[row] += gain
      else pts.all += gain
    })
    return pts
  }
  // 军师技对轰估计（机制见 SCHEME_LV 注释）：我方可达后排智力 = 池内前 6 高智合计（骨架后排 6 人）。
  // 对轰胜负是池级估计——「后排智力高低」的价值已由 back 键的 i 排序 + 骨架后排先填高智承载；
  // 这里只把赢/输档位按真实档位表折算成削减点数，作为元效果（boost/immune/weaken）的计价基数：
  // 赢面才计 boost（发动后每 +1 百分点多削敌方），输面才计 immune/weaken（减免敌方发动）。
  const backRef = poolBases
    .map((bn) => avg(bestByName[bn].iq))
    .sort((a, b) => b - a)
    .slice(0, 6)
    .reduce((a, b) => a + b, 0)
  const weWinScheme = enemyBackVal > 0 && backRef > enemyBackVal
  let schemeWinBase = 0
  let schemeWinLv = 0
  let schemeLoseBase = 0
  let schemeLoseLv = 0
  if (enemyBackVal > 0 && backRef > 0) {
    if (backRef > enemyBackVal) {
      // 我方发动：比值 = 敌/我 < 1000，压得越狠档位越高（<200 → L8 智商碾压 -30% 全体）
      const lv = schemeLvOf(enemyBackVal / backRef)
      schemeWinBase = lv.all ? enemyRowSum : enemyRowVal.front
      schemeWinLv = lv.pts
    } else {
      // 敌方发动：比值 = 我/敌 < 1000，我方后排被压得越惨敌方档位越高
      // （损失基数以敌方排布量级近似——候选阶段无法预知我方最终排布，仅作排序引导）
      const lv = schemeLvOf(backRef / enemyBackVal)
      schemeLoseBase = lv.all ? enemyRowSum : enemyRowVal.front
      schemeLoseLv = lv.pts
    }
  }
  const scored = Object.keys(bestByName).map((bn) => {
    const h = bestByName[bn]
    const f = avg(h.force)
    const i = avg(h.iq)
    const desc = (h.skill && h.skill.desc) || ''
    // 协同乘数：可激活羁绊 pct + 阵营档位/时代技 pct（池内搭档视为可凑齐，搭档自身也会被同样放大）
    const syn = (bondPctOf(h, poolBases) + eraPctFor(h.era)) / 100
    // 减益价值：敌方削弱折算等效点数，按目标排加进对应排序键（每键封顶，避免淹没数值排序）
    const dp = debuffPtsOf(desc)
    // 军师技元效果小项（主货币是后排智力本身，元效果只是发动后的百分点修正）：
    // boost 只在赢面计价（我方发动，效果+X% → 多削敌方 base×X%）；immune/weaken 只在输面计价。
    // ÷2 折半保持 tie-break 量级，防止伏羲类低智持有者喧宾夺主挤掉高智英雄。
    const sm = schemeMetaOf(desc)
    const schemePts = weWinScheme
      ? (sm.boost * schemeWinBase) / 200
      : ((sm.immune * schemeLoseLv + sm.weaken) * schemeLoseBase) / 200
    const dpT = dp.front + dp.mid + dp.back + dp.all + schemePts
    return {
      h: h, f: f, i: i, syn: syn, dp: dp, dpT: dpT,
      // 站位敏感：技能价值依赖释放时机/所处号位（引擎按号位 1→18 交替结算，
      // 出手前被沉默者技能全废——孟姜女类「技能无效」放靠前位号才能封住敌方）
      ps: /技能无效|下一位置|同位置|同号位|号位|必定出战/.test(desc),
      // 减益价值不直接进排序键（会挤占数值型候选、消耗预算），
      // 通过 util 入围 + 重点排平手裁决 + 退火全库采样生效
      // syn 加分（fetterBias 偏好①）：乘算项 f*(1+syn) 不够拉动弱数值的羁绊核心，
      // 叠加固定加分让「凑羁绊/凑阵营档」的英雄与纯数值英雄在短名单里有一战之力
      front: f * (1 + syn) * 1.5 + syn * SYN_SORT,
      mid: (f + i) * (1 + syn) + syn * SYN_SORT,
      // 军师技元效果价值只进 back 键：归属由后排智力对轰决定，元效果持有者天然该往后排放
      back: i * (1 + syn) + syn * SYN_SORT + schemePts,
      // 军师技元效果描述多为「我方军师技…」不含「敌方」，需显式纳入 util 入围
      util: /(敌方|敌军)|军师技/.test(desc) ? 2 : 0,
    }
  })
  const sortBy = (key) => scored.slice().sort((a, b) => b[key] - a[key]).map((x) => x.h)
  const byFront = sortBy('front')
  const byMid = sortBy('mid')
  const byBack = sortBy('back')
  const utilList = scored.filter((x) => x.util).sort((a, b) => b.mid - a.mid).slice(0, 16).map((x) => x.h)
  function uniq(list) {
    const seen = {}
    const out = []
    list.forEach((h) => {
      if (!h || seen[h.id]) return
      seen[h.id] = 1
      out.push(h)
    })
    return out
  }
  const SHORT = {
    front: uniq(byFront.slice(0, 14).concat(utilList)),
    mid: uniq(byMid.slice(0, 14).concat(utilList)),
    back: uniq(byBack.slice(0, 14).concat(utilList)),
  }
  // 重点排短名单：技能直接作用于该排（压制敌排/增益我排）的英雄排到最前，
  // 并扩容短名单——骨架、精修、退火、随机换人都会用到这张表
  if (focusRow) {
    const focusFirst = scored
      .filter((x) => rowHit(x.h, focusRow) > 0)
      .sort((a, b) => (rowHit(b.h, focusRow) - rowHit(a.h, focusRow)) || ((b.f + b.i + b.dpT) - (a.f + a.i + a.dpT)))
      .slice(0, 12)
      .map((x) => x.h)
    SHORT[focusRow] = uniq(focusFirst.concat(SHORT[focusRow]))
  }
  // 站位敏感英雄 id 集（对位精修阶段用）
  const psIds = {}
  scored.forEach((x) => { if (x.ps) psIds[x.h.id] = 1 })

  // ---------- 评估 ----------
  const stats = { evals: 0, pass: 0, stage: '准备' }
  let truncated = false
  function toSlots(state) {
    const slots = makeSlots()
    state.forEach((u, i) => {
      if (!u) return
      let unit
      if (isPet(u)) unit = petCard(u)
      else {
        if (!cardCache[u.id]) cardCache[u.id] = heroCard(u)
        unit = cardCache[u.id]
      }
      slots[i] = Object.assign({}, slots[i], { unit: unit })
    })
    return slots
  }
  // 动态评估回调（可选）：注入后 evaluate 改用真实战斗模拟的净差作为目标。
  // 静态 calcAll 不算单挑腰斩，面对「敌方前排超高」的偏科阵容时与实战胜负严重脱节
  // （静态净差 +1974 却动态胜率 0%）。动态评估让搜索直接发现「弃前排堆中排」的克制策略。
  // 回调签名 dynEval(oursSlots, enemySlots) -> { score, ours, enemy }，由调用方按 sims 场次实现。
  const dynEval = opts.dynEval || null
  // 当前阵容的羁绊+阵营 pct 合计（setSynPct：逐持有者羁绊 + 阵营档位/时代技）。
  // function 声明提升可用；只对英雄算，神兽不参与羁绊
  function synOfState(st) {
    const bases = []
    st.forEach((u) => { if (u && !isPet(u)) bases.push(baseName(u.name)) })
    return setSynPct(bases)
  }
  // 有激活羁绊的英雄数（诊断/实验用：看生成结果是不是羁绊阵容）
  function bondCountOfState(st) {
    const bases = []
    st.forEach((u) => { if (u && !isPet(u)) bases.push(baseName(u.name)) })
    let n = 0
    bases.forEach((bn) => { const h = bestByName[bn]; if (h && bondPctOf(h, bases) > 0) n++ })
    return n
  }
  function evaluate(state) {
    stats.evals++
    if (stats.evals > maxEvals + budgetBonus) truncated = true
    let out
    if (dynEval) {
      const slots = toSlots(state)
      // 固定种子：同一阵容每次评估结果一致，避免采样噪声让搜索横跳
      const savedRandom = Math.random
      Math.random = mulberry32(hashSlots(slots))
      try {
        out = dynEval(slots, enemyModel)
      } finally {
        Math.random = savedRandom
      }
    } else {
      const r = calcAll({ ours: { slots: toSlots(state) }, enemy: enemyModel })
      const om = (r.ours.total.min + r.ours.total.max) / 2
      const em = (r.enemy.total.min + r.enemy.total.max) / 2
      // 胜负口径与 battleSim 终局一致：三排最终战力之和直接比较 → 评估目标 = 三排和净差
      out = { score: om - em, ours: om, enemy: em }
    }
    // 羁绊/阵营偏好（fetterBias 偏好②）：同等战力下偏向羁绊/阵营齐的组合。
    // 动态模拟里羁绊战力已真实计入，此项是搜索偏好不是战力真值——
    // 量级控制在 tie-break（几百到一千出头），不会为了凑羁绊牺牲碾压级战力差
    if (fetterBias) {
      const syn = synOfState(state)
      if (syn > 0) out.score += fetterBias * syn * SYN_EVAL_UNIT
    }
    return out
  }

  // ---------- 骨架构造：后排(智) → 重点排 → 其余 ----------
  // 后排仍最先（军师技归属靠后排智力）；敌方重点排紧随其后优先补强
  const ROW_SLOTS = {
    back: ROWS.back.slice(0, QUOTA.back),
    front: ROWS.front.slice(0, QUOTA.front),
    mid: ROWS.mid.filter((i) => i !== PET_SLOT).slice(0, QUOTA.mid),
  }
  const rowOrder = focusRow === 'mid' ? ['back', 'mid', 'front'] : ['back', 'front', 'mid']
  const FILL_ORDER = rowOrder.map((row) => [row, ROW_SLOTS[row]])
  const GREEDY_SLOTS = []
  FILL_ORDER.forEach((it) => it[1].forEach((slot) => GREEDY_SLOTS.push(slot)))

  function assemble(lists) {
    const st = new Array(18).fill(null)
    if (pet) st[PET_SLOT] = pet
    const used = {}
    let n = 0
    FILL_ORDER.forEach((it) => {
      const row = it[0]
      it[1].forEach((slot) => {
        if (n >= MAX_HEROES) return
        const list = lists[row] || []
        for (let k = 0; k < list.length; k++) {
          const h = list[k]
          const bn = baseName(h.name)
          if (used[bn]) continue
          used[bn] = 1
          st[slot] = h
          n++
          break
        }
      })
    })
    return st
  }

  // 阵营骨架：该阵营 + 巅峰（巅峰计入主流阵营人数）里综合最强的 10 人，按各自最强排落位；其余用全库最强补
  function eraSkeleton(era) {
    const st = new Array(18).fill(null)
    if (pet) st[PET_SLOT] = pet
    const free = { front: ROWS.front.slice(), mid: ROWS.mid.filter((i) => i !== PET_SLOT), back: ROWS.back.slice() }
    const cap = { back: QUOTA.back, front: QUOTA.front, mid: QUOTA.mid }
    const used = {}
    let n = 0
    const put = (h, row) => {
      if (!cap[row] || !free[row].length) return false
      st[free[row].shift()] = h
      cap[row]--
      used[baseName(h.name)] = 1
      n++
      return true
    }
    const scoreOf = (h, row) => (row === 'front' ? avg(h.force) * 1.5 : row === 'mid' ? avg(h.force) + avg(h.iq) : avg(h.iq))
    const core = scored
      .filter((x) => x.h.era === era || x.h.era === '巅峰')
      .sort((a, b) => (b.f + b.i) - (a.f + a.i))
      .slice(0, 10)
    core.forEach((x) => {
      const order = ['back', 'front', 'mid'].sort((a, b) => scoreOf(x.h, b) - scoreOf(x.h, a))
      for (let k = 0; k < order.length; k++) if (put(x.h, order[k])) return
    })
    const listOf = { front: byFront, mid: byMid, back: byBack }
    FILL_ORDER.forEach((it) => {
      it[1].forEach((slot) => {
        if (st[slot] || n >= MAX_HEROES) return
        const list = listOf[it[0]]
        for (let k = 0; k < list.length; k++) {
          const h = list[k]
          if (used[baseName(h.name)]) continue
          used[baseName(h.name)] = 1
          st[slot] = h
          n++
          break
        }
      })
    })
    return st
  }

  const utilLists = {
    back: byBack,
    front: uniq(utilList.concat(byFront)),
    mid: uniq(utilList.concat(byMid)),
  }

  // 整套阵容的协同合计（百分点口径，2026-12-08 修正）：逐持有者羁绊 + 阵营档位buff（4%~18%全队）
  // + 阵营时代技价值。此前阵营 buff 用小数（0.04~0.18）混入百分数点求和，被低估百倍，
  // 导致排序/骨架竞赛几乎无视阵营堆——这正是「生成结果阵营散布、只堆数值」的根因之一
  function setEraPct(bases) {
    const cnt = {}
    let peak = 0
    bases.forEach((bn) => {
      const h = bestByName[bn]
      if (!h || !h.era) return
      if (h.era === '巅峰') { peak++; return }
      cnt[h.era] = (cnt[h.era] || 0) + 1
    })
    let best = 0
    Object.keys(cnt).forEach((e) => { if (cnt[e] > best) best = cnt[e] })
    let sum = 0
    Object.keys(cnt).forEach((e) => {
      let c = cnt[e]
      if (peak && c === best) c += peak
      // eraBuffPct 是小数（0.04=4%），×100 统一成百分点；时代技 pts 本身就是百分点
      sum += eraBuffPct(c) * 100 + eraSkillPts(e, c)
    })
    return sum
  }
  function setSynPct(bases) {
    let sum = setEraPct(bases)
    bases.forEach((bn) => {
      const h = bestByName[bn]
      if (h) sum += bondPctOf(h, bases)
    })
    return sum
  }
  // 羁绊骨架：贪心凑「新增羁绊 + 新增阵营档位」价值最高的组合，数值仅作平手裁决
  // ——与 eraSkeleton（阵营凑档）互补，保证纯数值排序漏掉的搭档组合有出场机会
  function bondSkeleton() {
    const st = new Array(18).fill(null)
    if (pet) st[PET_SLOT] = pet
    const free = { front: ROWS.front.slice(), mid: ROWS.mid.filter((i) => i !== PET_SLOT), back: ROWS.back.slice() }
    const cap = { back: QUOTA.back, front: QUOTA.front, mid: QUOTA.mid }
    const used = {}
    let n = 0
    const put = (h, row) => {
      if (!cap[row] || !free[row].length) return false
      st[free[row].shift()] = h
      cap[row]--
      used[baseName(h.name)] = 1
      n++
      return true
    }
    const scoreOf = (h, row) => (row === 'front' ? avg(h.force) * 1.5 : row === 'mid' ? avg(h.force) + avg(h.iq) : avg(h.iq))
    const chosen = []
    while (chosen.length < 10) {
      const bases = chosen.map((h) => baseName(h.name))
      const baseSyn = setSynPct(bases)
      let bestX = null
      let bestVal = -Infinity
      scored.forEach((x) => {
        const bn = baseName(x.h.name)
        if (used[bn]) return
        const gainPct = setSynPct(bases.concat(bn)) - baseSyn
        const v = gainPct * 1.5 + (x.f + x.i) * 0.15
        if (v > bestVal) { bestVal = v; bestX = x }
      })
      if (!bestX) break
      chosen.push(bestX.h)
      used[baseName(bestX.h.name)] = 1
    }
    chosen.forEach((h) => {
      const order = ['back', 'front', 'mid'].sort((a, b) => scoreOf(h, b) - scoreOf(h, a))
      for (let k = 0; k < order.length; k++) if (put(h, order[k])) return
    })
    const listOf = { front: byFront, mid: byMid, back: byBack }
    FILL_ORDER.forEach((it) => {
      it[1].forEach((slot) => {
        if (st[slot] || n >= MAX_HEROES) return
        const list = listOf[it[0]]
        for (let k = 0; k < list.length; k++) {
          const h = list[k]
          if (used[baseName(h.name)]) continue
          used[baseName(h.name)] = 1
          st[slot] = h
          n++
          break
        }
      })
    })
    return st
  }

  const skeletons = [assemble({ back: byBack, front: byFront, mid: byMid }), assemble(utilLists)]
  const eras = {}
  scored.forEach((x) => {
    if (x.h.era && x.h.era !== '神话') eras[x.h.era] = 1
  })
  Object.keys(eras).forEach((era) => skeletons.push(eraSkeleton(era)))
  skeletons.push(bondSkeleton())
  // 镜像骨架：众生平等把英雄拉平后，敌方摆出来的阵容本身就是一套经过验证的强阵；
  // 用同款英雄反打（我方兽换成自己的、站位照抄）是稳定的强起点。
  // 兽放敌方兽的同一格（前排为主），16 名英雄一个不少地照抄
  {
    const mir = new Array(18).fill(null)
    let mirN = 0
    const seenM = {}
    let foePetIdx = -1
    enemySlots.forEach((s, i) => {
      const u = s.unit
      if (!u) return
      if (u.kind === 'pet') { foePetIdx = i; return }
      const h = heroesMap[u.id]
      if (!h || seenM[baseName(h.name)]) return
      if (bannedNames[h.name]) return
      seenM[baseName(h.name)] = 1
      mir[i] = h
      mirN++
    })
    if (pet && mirN >= 8) {
      // 敌方兽位通常空着（就是兽摆的格），直接占用；被占时退回骨架默认兽位
      const pi = foePetIdx >= 0 && !mir[foePetIdx] ? foePetIdx : PET_SLOT
      mir[pi] = pet
      skeletons.unshift(mir)
    }
  }

  // ---------- 状态 ----------
  let phase = 'seeds'
  let state = new Array(18).fill(null)
  if (pet) state[PET_SLOT] = pet
  let cur = null
  let bestState = null
  let bestVal = null
  let ski = 0
  let gi = 0
  let cands = null
  let ci = 0
  let candBest = null
  let candBestUnit = null
  let pass = 0
  let moves = []
  let mi = 0
  let moveBest = null
  let moveBestState = null
  let finished = false
  let temp = 200
  let noMove = 0
  // 神兽择优：英雄阵容定型后，对每只候选兽 × 18 个格子各试一次
  let psPet = 0
  let psSlot = 0
  let bestPetVal = null
  let bestPetState = null
  let bestPet = null
  // 神兽粗筛：每只候选兽只在当前神兽格试 1 次，取前 N 名进精扫
  let psScreenIdx = 0
  let psScored = []
  let psScreened = false
  let sweepPets = petList
  // 对位精修：站位敏感英雄逐个换位（含与空位互换），评估取最优
  let prMoves = []
  let prIdx = 0
  let prBestVal = null
  let prBestState = null

  // 当前状态里神兽所在的格子（没有就返回第一个空格）
  function petSlotOf(st) {
    for (let i = 0; i < 18; i++) if (isPet(st[i])) return i
    return st.indexOf(null)
  }

  // 退火随机动作：换人（80% 用短名单、20% 全库） / 两格互换 / 挪神兽 / 挪空位
  function randomMove() {
    const used = usedNames()
    const occupied = []
    for (let i = 0; i < 18; i++) if (state[i] && !isPet(state[i])) occupied.push(i)
    if (!occupied.length) return null
    const r = rng()
    if (r < 0.7) {
      const i = occupied[(rng() * occupied.length) | 0]
      const row = ROW_OF[i]
      const wide = rng() < 0.2
      const list = wide ? (row === 'front' ? byFront : row === 'mid' ? byMid : byBack) : (SHORT[row] || [])
      const pool = list.filter((h) => !used[baseName(h.name)])
      if (!pool.length) return null
      return { type: 'hero', i: i, unit: pool[(rng() * pool.length) | 0] }
    }
    if (r < 0.85) {
      const a = occupied[(rng() * occupied.length) | 0]
      const b = occupied[(rng() * occupied.length) | 0]
      if (a === b) return null
      const st = state.slice()
      const tmp = st[a]
      st[a] = st[b]
      st[b] = tmp
      return { type: 'swap', a: a, b: b }
    }
    if (r < 0.93 && pet) {
      return { type: 'pet', j: (rng() * 18) | 0 }
    }
    const nullIdx = state.indexOf(null)
    if (nullIdx < 0) return null
    return { type: 'null', j: (rng() * 18) | 0 }
  }

  function usedNames() {
    const used = {}
    state.forEach((u) => { if (u && !isPet(u)) used[baseName(u.name)] = 1 })
    return used
  }
  function buildMoves() {
    const used = usedNames()
    const list = []
    for (let i = 0; i < 18; i++) {
      const u = state[i]
      if (!u || isPet(u)) continue
      const cands = SHORT[ROW_OF[i]] || []
      for (let k = 0; k < cands.length; k++) {
        const h = cands[k]
        if (used[baseName(h.name)]) continue
        list.push({ type: 'hero', i: i, unit: h })
      }
    }
    if (pet) {
      const curPet = petSlotOf(state)
      for (let j = 0; j < 18; j++) if (j !== curPet) list.push({ type: 'pet', j: j })
    }
    const nullIdx = state.indexOf(null)
    if (nullIdx >= 0) {
      for (let j = 0; j < 18; j++) if (j !== nullIdx) list.push({ type: 'null', j: j })
    }
    return list
  }
  function applyMove(mv) {
    const st = state.slice()
    if (mv.type === 'hero') st[mv.i] = mv.unit
    else if (mv.type === 'pet') {
      const curPet = petSlotOf(state)
      if (curPet < 0) return null
      st[curPet] = st[mv.j]
      st[mv.j] = pet
    } else if (mv.type === 'null') {
      const curNull = state.indexOf(null)
      if (mv.j === curNull) return null
      st[curNull] = st[mv.j]
      st[mv.j] = null
    } else if (mv.type === 'swap') {
      const tmp = st[mv.a]
      st[mv.a] = st[mv.b]
      st[mv.b] = tmp
    }
    return st
  }

  function enterPetSweep() {
    // 单兽也要精扫：骨架把兽固定在 PET_SLOT（中排），而继承型兽（同排英雄武智和×系数）
    // 往往放前排收益最大（武力×1.5）——不放扫就永远锁死在骨架格，只能靠退火 8% 的随机挪兽碰运气
    if (!bestState || !sweepPets.length) {
      finished = true
      return
    }
    phase = 'petsweep'
    psPet = 0
    psSlot = 0
    bestPetVal = null
    bestPetState = null
    bestPet = null
    budgetBonus = sweepPets.length * 18 + 40
    // 神兽由用户选定，这里只是为它挑最优格位（不换兽），文案避免误解成在搜神兽
    stats.stage = sweepPets.length === 1 ? '神兽定位' : '神兽择优'
  }

  // 对位精修：站位敏感英雄（技能无效/下一位置/同位置/号位/必定出战）逐个换位评估。
  // 引擎按号位 1→18 交替结算、出手前被沉默者技能全废——同一英雄放不同号位价值不同
  // （孟姜女类「技能无效」放靠前位号才能在敌方出手前封锁；下一位置/同位置类要抢对位格）
  function enterPosRefine() {
    if (!bestState) {
      finished = true
      return
    }
    prMoves = []
    const psPos = []
    for (let i = 0; i < 18; i++) {
      const u = bestState[i]
      if (u && !isPet(u) && psIds[u.id]) psPos.push(i)
    }
    psPos.forEach((i) => {
      for (let j = 0; j < 18; j++) {
        if (j === i || isPet(bestState[j])) continue
        prMoves.push({ a: i, b: j })
      }
    })
    if (!prMoves.length) {
      enterPetPhase()
      return
    }
    prIdx = 0
    prBestVal = null
    prBestState = null
    budgetBonus += prMoves.length + 10
    phase = 'posrefine'
    stats.stage = '对位精修'
  }

  // 进入神兽阶段：候选过多先粗筛（每只 1 次评估），否则直接全格精扫
  function enterPetPhase() {
    if (!bestState) {
      finished = true
      return
    }
    if (petList.length > PET_SCREEN_MIN && !psScreened) {
      phase = 'petscreen'
      psScreenIdx = 0
      psScored = []
      sweepPets = petList
      budgetBonus = petList.length + PET_SCREEN_TOP * 18 + 20
      stats.stage = '神兽粗筛'
      return
    }
    enterPetSweep()
  }

  // 收尾：精扫里已试出的更好神兽配置即使被预算截断也不能丢
  function doneResult() {
    if (bestPetState && bestPetVal && (!bestVal || bestPetVal.score > bestVal.score)) {
      bestState = bestPetState.slice()
      bestVal = bestPetVal
    }
    state = bestState || state
    return { done: true, best: bestVal, state: bestState, stats: stats, pet: bestPet || pet }
  }

  function step(budgetMs) {
    const t0 = Date.now()
    if (finished) return doneResult()
    while (!finished && Date.now() - t0 < budgetMs) {
      if (truncated) { finished = true; break }

      // 骨架竞赛：先评估全部种子骨架（镜像/数值贪心/协同/各阵营/羁绊），最好的作为
      // bestVal 起跑——贪心逐格填出的解只有在超过它时才会接管 bestState。
      // 兽位是骨架胜负手：继承型兽放前排常远优于骨架默认位（前排武力×1.5），
      // 每副骨架额外评「兽@前排12」「兽@后排5」两个变体，取最优入赛
      if (phase === 'seeds') {
        if (ski >= skeletons.length) { phase = 'greedy'; continue }
        const st = skeletons[ski]
        ski++
        let bv = evaluate(st)
        let bs = st
        const pi = pet ? st.indexOf(pet) : -1
        if (pi > 0) {
          ;[12, 5].forEach((j) => {
            if (j === pi) return
            const st2 = st.slice()
            st2[pi] = st2[j]
            st2[j] = pet
            const v2 = evaluate(st2)
            if (v2.score > bv.score) { bv = v2; bs = st2 }
          })
        }
        if (!bestVal || bv.score > bestVal.score) {
          bestVal = bv
          bestState = bs.slice()
        }
        continue
      }

      if (phase === 'greedy') {
        if (gi >= GREEDY_SLOTS.length) {
          state = bestState.slice()
          cur = bestVal
          phase = 'anneal'
          temp = Math.max(80, Math.abs(bestVal.score) * 0.3)
          continue
        }
        const slot = GREEDY_SLOTS[gi]
        const row = ROW_OF[slot]
        stats.stage = '组建 ' + (gi + 1) + '/' + GREEDY_SLOTS.length
        if (!cands) {
          const used = usedNames()
          cands = (SHORT[row] || []).filter((h) => !used[baseName(h.name)])
          ci = 0
          candBest = null
          candBestUnit = null
          if (!cands.length) { gi++; cands = null; continue }
        }
        if (ci < cands.length) {
          const st = state.slice()
          st[slot] = cands[ci]
          const v = evaluate(st)
          if (!candBest || v.score > candBest.score) {
            candBest = v
            candBestUnit = cands[ci]
          }
          ci++
          continue
        }
        const st = state.slice()
        if (candBestUnit) st[slot] = candBestUnit
        state = st
        if (!bestVal || (candBest && candBest.score > bestVal.score)) {
          bestVal = candBest || evaluate(st)
          bestState = st.slice()
        }
        gi++
        cands = null
        ci = 0
        continue
      }

      if (phase === 'local') {
        if (mi >= moves.length) {
          if (moveBest && moveBest.score > cur.score && pass < maxPasses) {
            state = moveBestState
            cur = moveBest
            if (cur.score > bestVal.score) {
              bestVal = cur
              bestState = state.slice()
            }
            pass++
            stats.pass = pass
            moves = buildMoves()
            mi = 0
            moveBest = null
            moveBestState = null
            continue
          }
          // 局部精修收敛 → 转入退火
          phase = 'anneal'
          state = bestState.slice()
          cur = bestVal
          temp = Math.max(80, Math.abs(bestVal.score) * 0.3)
          continue
        }
        stats.stage = '精修 ' + (pass + 1) + '/' + maxPasses
        const st = applyMove(moves[mi++])
        const v = evaluate(st)
        if (!moveBest || v.score > moveBest.score) {
          moveBest = v
          moveBestState = st
        }
        continue
      }

      if (phase === 'anneal') {
        stats.stage = '退火寻优'
        const mv = randomMove()
        if (!mv) {
          noMove++
          if (noMove > 300) enterPosRefine()
          continue
        }
        noMove = 0
        const st = applyMove(mv)
        if (!st) continue
        const v = evaluate(st)
        const delta = v.score - cur.score
        if (delta >= 0 || rng() < Math.exp(delta / temp)) {
          state = st
          cur = v
          if (v.score > bestVal.score) {
            bestVal = v
            bestState = st.slice()
          }
        }
        temp = Math.max(1, temp * 0.996)
        if (stats.evals >= maxEvals * 0.98) enterPosRefine()
        continue
      }

      // 对位精修：站位敏感英雄逐个换位（与占用格/空位互换），评估取最优后进入神兽阶段
      if (phase === 'posrefine') {
        if (prIdx >= prMoves.length) {
          if (prBestState && prBestVal && prBestVal.score > bestVal.score) {
            bestVal = prBestVal
            bestState = prBestState.slice()
          }
          state = bestState.slice()
          cur = bestVal
          enterPetPhase()
          continue
        }
        stats.stage = '对位精修 ' + prIdx + '/' + prMoves.length
        const mv = prMoves[prIdx++]
        const st = bestState.slice()
        const tmp = st[mv.a]
        st[mv.a] = st[mv.b]
        st[mv.b] = tmp
        const v = evaluate(st)
        if (!prBestVal || v.score > prBestVal.score) {
          prBestVal = v
          prBestState = st
        }
        continue
      }

      // 神兽粗筛：每只候选兽只在当前神兽格试 1 次，取前 N 名进精扫
      if (phase === 'petscreen') {
        if (psScreenIdx >= petList.length) {
          const top = psScored
            .slice()
            .sort((a, b) => b.score - a.score)
            .slice(0, PET_SCREEN_TOP)
            .map((x) => x.pet)
          psScreened = true
          sweepPets = top.length ? top : petList.slice(0, PET_SCREEN_TOP)
          enterPetSweep()
          continue
        }
        stats.stage = '神兽粗筛 ' + (psScreenIdx + 1) + '/' + petList.length
        const candPet = petList[psScreenIdx]
        const st = bestState.slice()
        const pi = petSlotOf(st)
        if (pi >= 0) st[pi] = candPet
        const v = evaluate(st)
        psScored.push({ pet: candPet, score: v.score })
        psScreenIdx++
        continue
      }

      if (phase === 'petsweep') {
        if (psPet >= sweepPets.length) {
          if (bestPetState) {
            bestState = bestPetState.slice()
            bestVal = bestPetVal
          }
          state = bestState.slice()
          finished = true
          continue
        }
        const candPet = sweepPets[psPet]
        if (psSlot >= 18) {
          psPet++
          psSlot = 0
          continue
        }
        stats.stage = (sweepPets.length === 1 ? '神兽定位' : '神兽择优') + ' ' + (psPet + 1) + '/' + sweepPets.length
        const st = bestState.slice()
        const petIdx = petSlotOf(st)
        if (petIdx >= 0 && petIdx !== psSlot) {
          const tmp = st[petIdx]
          st[petIdx] = st[psSlot]
          st[psSlot] = tmp
        }
        st[psSlot] = candPet
        const v = evaluate(st)
        if (!bestPetVal || v.score > bestPetVal.score) {
          bestPetVal = v
          bestPetState = st
          bestPet = candPet
        }
        psSlot++
        continue
      }
    }
    return finished
      ? doneResult()
      : { done: false, best: bestVal, state: bestState, stats: stats, pet: bestPet || pet }
  }

  return {
    step: step,
    stats: stats,
    toSlots: toSlots,
    poolSize: scored.length,
    candidateCount: Object.keys(bestByName).length,
    candidateCards: Object.keys(bestByName).map((bn) => bestByName[bn].name),
    focusRow: focusRow,
    enemyRows: enemyRows,
    // 诊断/实验：查某个 state 的羁绊+阵营 pct 与激活羁绊英雄数
    synOfState: synOfState,
    bondCountOfState: bondCountOfState,
    isTruncated: function () { return truncated },
  }
}

module.exports = { createJob, baseName, EVO_RE }
