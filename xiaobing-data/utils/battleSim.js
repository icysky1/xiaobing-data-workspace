// 实战推演（实战流程版）
// ---------------------------------------------------------------------------
// 流程口径来自解包客户端 game.js 的 battleDetail 回放（attack() 编排）：
//   0) 先手判定：attackFlow.power >= defenseFlow.power → 攻方先手
//      （power = 不含技能、含羁绊的基础战力；相等/更高的一方先手）
//   0.5) 秒杀判定 checkQuick：min(power)/max(power) <= InstantKillRatio/1000
//        （游戏内说明：一方战力是对方 2 倍 → 秒杀，直接结算）
//   1) 被动：阵营效果 + 英雄羁绊，进场即生效（不占号位、不可被沉默）
//      → 结束后快照「进场值」f0/i0（客户端 preparePower 口径）
//   2) 重置技能（钉选类：必定取最大/最小值）：号位 1→18 交替，先手方同号位先放
//   3) 普通技能（增减益/控制）：号位 1→18 交替，先手方同号位先放
//      增量 = 目标进场值 ×pct（314458 实测定案：吴刚/花蕊夫人同为+20% → 增量完全相同）
//   4) 阵营技能（时代技能）：先手方按号位顺序全部放完 → 后手方全部放
//      增量 = 阶段开始快照 ×pct（同阶段互不叠加：破军40%×2003、骁勇13%×2003）
//   5) 军师技：比较双方后排智力（技能结算后），只有胜方发动（档位按倍率，见 lineup.js）
//      增量 = 发动时当前值 ×pct（历史修正 -306 = 10%×3062）
//   6) 单挑：50% 概率触发，双方前排武力最高者对决，败者武力 -50%
//   7) 终局：三排最终战力之和直接比较，数值高者胜（和值完全相等时按小幅浮动裁决）
//
// 增量总口径：进场态 = (底数+被动固定值)×(1+羁绊加算)×阵营乘算；战斗技能 = 绝对增量叠加。
//
// 不建模项（众生平等口径，经玩家实测确认）：
//   - 兵书（TeamCounter/MilitaryBook，日志中显示为「阵营克制」）：普通称王战计入，
//     众生平等模式不计入 → 本引擎一律不模拟。
//   - 助战 gatherPower：不在众生平等战场，不参与推演。
//   - 守方王座（势力/防守）加成：2026-12-05 按口径定案彻底剔除——客户端考证
//     throneDefenseAdd 只有玩家本人参将占据守城槽位时才取且当前配置为 0，
//     助战/系统守城一律不加；引擎不做该计算，也不再提供手动填入口。
//   - 主战/防守 +100%（×2）已去掉：battleDetail.finalPower 为结算原值，finalMult=1。
//
// 连携（replaceSkill，赛博系）：带 rs 的英雄与进化英雄号位相邻（同行±3 / 同列±1）
// → 技能替换为强化版（1.5 倍），由 lineup.js sidePackets 预先缩放报文增量（lx 标记）。
//
// 输入 side 结构（由 lineup.js 的 buildBattleSides 构造）：
//   {
//     label, finalMult,
//     power: 基础战力（不含技能、含羁绊）——先手/秒杀判定用，
//     units: [{ name, row, slot, baseFmin..baseImax }],
//     skills: [{
//       from: unitIndex | -1, slot, kind: 'buff'|'silence'|'pin',
//       phase: 'passive'|'reset'|'slot'|'era'|'scheme',   // 缺省按 from/kind 推断
//       p, own[], foe[], hits[], tag
//     }]
//   }
// ---------------------------------------------------------------------------

const DEFAULTS = {
  noise: 0.02, // 终局和值完全相等（镜像等）时的战斗内浮动（±2%），正常分胜负时不用
  finalMult: 1, // 2026-12-03 去掉「主战/防守 +100%」全局 ×2，按结算原值（1 倍）
  instantRatio: 0.5, // 秒杀线：弱方 power / 强方 power ≤ 0.5（2 倍）即秒杀
  // 单场数值浮动（roll）：每个单位进场武力/智力按 ±roll 均匀抽样。
  // 依据 2026-12-10 回放实测：同一套阵容连打 12 场，逐号位进场武/智波动 9~13%、
  // 三排和波动 4.1%，而模拟器用区间中点时几乎不动（±0.25%）——缺的就是这一层 roll。
  roll: 0.05,
}

function rnd() {
  return Math.random()
}

// 钉选：取最大值 → 下限抬到上限附近；取最小值反之（与静态结算同一公式）
function pinRange(lo0, hi0, mode, p) {
  const t = p === undefined ? 1 : Math.max(0, Math.min(1, p))
  if (mode === 'max') return [lo0 + (hi0 - lo0) * t, hi0]
  if (mode === 'min') return [lo0, hi0 - (hi0 - lo0) * t]
  return [lo0, hi0]
}

function unitPower(u, fm) {
  const fr = pinRange(u.baseFmin, u.baseFmax, u.pinF, u.pinFp)
  const ir = pinRange(u.baseImin, u.baseImax, u.pinI, u.pinIp)
  // 进场态 = (钉选区间中值+被动固定值)×被动层（羁绊加算×阵营乘算×被动减益乘算）
  // 战斗技能增量 = 绝对增量（参考值×pct + 固定值），直接加在进场态之上（314458 全技能日志定案）
  const dfm = u.dfm === undefined ? 1 : u.dfm
  const dim = u.dim === undefined ? 1 : u.dim
  const pfm = u.pfm === undefined ? 1 : u.pfm
  const pim = u.pim === undefined ? 1 : u.pim
  const rf = u.rf === undefined ? 1 : u.rf
  const ri = u.ri === undefined ? 1 : u.ri
  let f = Math.max(0, ((fr[0] + fr[1]) / 2 * rf + u.df) * (1 + u.pf) * pfm * dfm + (u.addF || 0))
  let i = Math.max(0, ((ir[0] + ir[1]) / 2 * ri + u.di) * (1 + u.pi) * pim * dim + (u.addI || 0))
  if (u.halfF) f *= 0.5 // 单挑败者：武力 -50%
  const p = u.row === 'front' ? f * 1.5 : u.row === 'mid' ? f + i : i
  return Math.max(0, p) * fm
}

function curForce(u) {
  const fr = pinRange(u.baseFmin, u.baseFmax, u.pinF, u.pinFp)
  const dfm = u.dfm === undefined ? 1 : u.dfm
  const pfm = u.pfm === undefined ? 1 : u.pfm
  const rf = u.rf === undefined ? 1 : u.rf
  let f = Math.max(0, ((fr[0] + fr[1]) / 2 * rf + u.df) * (1 + u.pf) * pfm * dfm + (u.addF || 0))
  if (u.halfF) f *= 0.5
  return f
}

function rowsOf(side, fm) {
  const acc = { front: 0, mid: 0, back: 0 }
  for (let i = 0; i < side.units.length; i++) {
    const u = side.units[i]
    acc[u.row] += unitPower(u, fm)
  }
  return {
    front: Math.round(acc.front),
    mid: Math.round(acc.mid),
    back: Math.round(acc.back),
    total: Math.round(acc.front + acc.mid + acc.back),
  }
}

function totalOf(side, fm) {
  let s = 0
  for (let i = 0; i < side.units.length; i++) s += unitPower(side.units[i], fm)
  return s
}

// ---------- 预处理（每套阵容只做一次） ----------
function phaseOf(sk, from) {
  if (sk.phase) return sk.phase
  if (from < 0) return 'passive' // 阵营效果 / 羁绊等开场被动
  if (sk.kind === 'pin') return 'reset' // 钉选类 = 客户端的「重置技能」
  return 'slot' // 普通技能
}

function prepare(side) {
  const units = (side.units || []).map((u) => ({
    name: u.name,
    kind: u.kind,
    row: u.row,
    slot: u.slot,
    baseFmin: u.baseFmin,
    baseFmax: u.baseFmax,
    baseImin: u.baseImin,
    baseImax: u.baseImax,
    inheritF: u.inheritF || 0,
    inheritI: u.inheritI || 0,
    selfF: u.selfF || 0, // 神兽自身基础（图鉴最大值 × 等级成长倍率，updatePets 直接用）
    selfI: u.selfI || 0,
    selfMult: u.selfMult || 1,
    schemeImmune: u.schemeImmune || 0, // 无视敌军军师技效果的覆盖比例
    negResist: u.negResist || 0,
    dfm: 1,
    dim: 1,
    pfm: 1,
    pim: 1,
  }))
  const bySlot = {}
  units.forEach((u, i) => {
    if (u.slot >= 1 && u.slot <= 18) bySlot[u.slot] = i
  })
  const byUnit = [] // reset/slot 阶段：按持有者分组
  const eras = [] // 阵容技能：先手方全放 → 后手方全放（按号位升序）
  const passives = [] // 阵营效果 + 羁绊
  const schemes = [] // 军师技（只有胜方有一条）
  const soloBoosts = [] // 单挑触发概率加成（穷奇·背水一战）
  ;(side.skills || []).forEach((sk) => {
    const from = sk.from
    // 单挑触发概率类（穷奇·背水一战）不进释放阶段，单挑阶段按持有者是否被沉默取值
    if (sk.kind === 'soloBoost') {
      soloBoosts.push(sk)
      return
    }
    const phase = phaseOf(sk, from === undefined || from === null ? -1 : from)
    const item = { sk: sk, slot: sk.slot || 0 }
    if (phase === 'passive') passives.push(item)
    else if (phase === 'era') eras.push(item)
    else if (phase === 'scheme') schemes.push(item)
    else {
      if (!byUnit[from]) byUnit[from] = []
      byUnit[from].push({ sk: sk, phase: phase })
    }
  })
  eras.sort((a, b) => a.slot - b.slot)
  return {
    label: side.label || '',
    units,
    bySlot,
    byUnit,
    passives,
    eras,
    schemes,
    power: side.power || 0, // 基础战力（先手/秒杀判定），缺省用场上底子合计
    finalMult: side.finalMult,
    soloBoosts: soloBoosts,
    scheme: side.schemeSpec || null, // 军师技规格：{ table:[{lo,hi,f,i,name,lv}], add:百分点 }
  }
}

// 每场的可变状态
function cloneState(p, roll) {
  const units = []
  for (let i = 0; i < p.units.length; i++) {
    const u = p.units[i]
    units.push({
      name: u.name,
      kind: u.kind,
      row: u.row,
      slot: u.slot,
      baseFmin: u.baseFmin,
      baseFmax: u.baseFmax,
      baseImin: u.baseImin,
      baseImax: u.baseImax,
      inheritF: u.inheritF || 0,
      inheritI: u.inheritI || 0,
      selfF: u.selfF || 0,
      selfI: u.selfI || 0,
      selfMult: u.selfMult || 1,
      schemeImmune: u.schemeImmune || 0,
      negResist: u.negResist || 0,
      df: 0,
      di: 0,
      pf: 0,
      pi: 0,
      dfm: 1,
      dim: 1,
      pfm: 1,
      pim: 1,
      addF: 0, // 战斗技能绝对增量（参考值×pct + 固定值）
      addI: 0,
      f0: 0, // 进场值快照（被动结算后、钉选前），英雄/神兽技能增量的参考值
      i0: 0,
      pinF: undefined,
      pinFp: undefined,
      pinI: undefined,
      pinIp: undefined,
      rf: roll ? 1 + (rnd() * 2 - 1) * roll : 1, // 单场武力浮动
      ri: roll ? 1 + (rnd() * 2 - 1) * roll : 1, // 单场智力浮动
      halfF: false,
      silenced: false,
      negImmune: false,
    })
  }
  return { label: p.label, units, bySlot: p.bySlot, byUnit: p.byUnit }
}

// 神兽底数 = 自身基础 + 同排英雄【基础+羁绊（不含阵营层）】× 继承系数，整体再吃阵营乘算。
// 12-07 客户端源码定案（unpacked/107/scripts.dec.bin caculateHeroInheritBattleNum）：
//   神兽 = baseFightPower(自身基础) + Σ(同排英雄 caulatePetInheritBattleNum=基础+羁绊+强化)×petInherit‰
//          → 再过 eraAddition(阵营) 等统一乘算层
//   用户极限实验实锤：中排英雄全拿下+神器全卸下，鸣蛇(93级含成长)仍有武/智≈7000 → 神兽有自身基础。
// ★ 2026-12-11 抓包定案（众生平等 5 场纯兽，精确到小数位）：自身基础 = 图鉴 fp/sp 最大值 × 等级成长倍率
//   （1 + petLevel[lv].addAttribute[品质档]/1000），见 utils/petBase.js。
//   花谜引 lv1 = 11/32、鸵鼠 lv1 = 8/22、琴虫 lv39 = 45.782/133.184（倍率 4.162，与实测完全一致）。
//   → 旧的 17.5 系数作废（它等价于「SSSS 100 级」，对 SS 会高估近 60%）；1.87 只是面板展示层倍率。
// 12-05 实战定案（战斗2逐帧截图反推）：客户端所有英雄/神兽技能的百分比增量都作用于「进场底数」
//   —— 涸泽之咒+41%→黄帝+148（148/0.41≈361=进场武）、律动+29%→+103（≈355）、掠影+60%→+212（≈353），
//   全部落在进场态 350~370，而非被技能滚雪球放大后的当前值。
// 若继承当前值(curForce，含累积 addF)，神兽会随每轮增益反复放大 → 中排虚高到 22700+（实战仅 15550）。
// 故每次技能结算后按同排英雄的进场快照 f0/i0 重设神兽底数；f0 尚未记录的被动阶段退化用当前值
// （此时 addF=0，当前值即进场裸值）。覆盖式，神兽自身的 df/pfm 等仍作用在其上。
function updatePets(state) {
  if (!state || !state.units) return
  for (let i = 0; i < state.units.length; i++) {
    const pet = state.units[i]
    if (pet.kind !== 'pet' || (!pet.inheritF && !pet.inheritI)) continue
    let sF = 0, sI = 0
    for (let j = 0; j < state.units.length; j++) {
      const h = state.units[j]
      if (h.row !== pet.row || h.kind === 'pet') continue
      // 继承基数不含阵营层（客户端继承基数=基础+羁绊）：f0 含 pfm，除回去；
      // 被动阶段 f0/i0 尚未记录（=0），退化用当前值；之后一律锁定进场快照
      sF += (h.f0 || curForce(h)) / (h.pfm || 1)
      sI += (h.i0 || curIntel(h)) / (h.pim || 1)
    }
    pet.baseFmin = pet.baseFmax = (pet.selfF || 0) + (sF * pet.inheritF) / 100
    pet.baseImin = pet.baseImax = (pet.selfI || 0) + (sI * pet.inheritI) / 100
  }
}

function curIntel(u) {
  const ir = pinRange(u.baseImin, u.baseImax, u.pinI, u.pinIp)
  const dim = u.dim === undefined ? 1 : u.dim
  const pim = u.pim === undefined ? 1 : u.pim
  const ri = u.ri === undefined ? 1 : u.ri
  return Math.max(0, ((ir[0] + ir[1]) / 2 * ri + u.di) * (1 + u.pi) * pim * dim + (u.addI || 0))
}

// ---------- 军师技判定值（客户端 getBackBattleNum 口径） ----------
// 客户端源码（unpacked/107/scripts/scripts.dec.bin game.js:310351）：
//   getBackBattleNum(t){ 遍历 F.inst.backPostion=[3,6,9,12,15,18]（= 后排 6 个号位），
//     state>=skill 时取 hero.data.skill_intelligence（技能结算后的智力），累加 }
// 双方各自得到「后排智力之和」，比值 = 弱方/强方（千分比）→ SCHEME_TABLE 定档，强方发动。
// 注意：判定时刻在「阵容技后、军师技前」——军师技自身的削减不计入分母。
function backIntelSum(state) {
  let s = 0
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i]
    if (u.row !== 'back') continue
    s += Math.round(curIntel(u))
  }
  return s
}

// 把一条技能结算到场上（side = 释放方，foe = 对方）
// ctx：{ own: refSpec, foe: refSpec }，refSpec 指定增量参考值：
//   { mode:'entry' } 目标进场值（英雄/神兽技能，314458 实测：吴刚/花蕊同+20%→同+125）
//   { mode:'snap', F:[], I:[] } 阶段开始快照（阵营技能：破军40%×2003、骁勇13%×2003 互不叠加）
//   { mode:'cur' } 当前值（军师技：-306 = 10%×3062）
//   ctx 为 null → 被动路径（层叠加：pf/pi/df/di/dfm/dim），用于复现进场态
function isNegDelta(d) {
  return d.df < 0 || d.di < 0 || d.pf < 0 || d.pi < 0 || (d.dfm !== undefined && d.dfm < 1) || (d.dim !== undefined && d.dim < 1) ||
    (d.apF !== undefined && d.apF < 0) || (d.apI !== undefined && d.apI < 0) ||
    (d.afF !== undefined && d.afF < 0) || (d.afI !== undefined && d.afI < 0)
}

function refSpecVal(spec, u, t, intel) {
  if (!spec || spec.mode === 'cur') return intel ? curIntel(u) : curForce(u)
  if (spec.mode === 'snap') return (intel ? spec.I : spec.F)[t]
  return intel ? u.i0 : u.f0 // entry
}

function applyActiveDelta(u, d, spec) {
  // 受到所有技能加成/负面效果 ±X%（2026-12-05 实战4截图定案）：
  // 命中单位后续收到的技能增量按系数放大——正增量 ×buffAmp、负增量 ×negAmp
  // （实战证据：陈胜E被+50%后 统业17/翻云/御世652/涅槃131 全部精确×1.5；惊鸿-12=0.04×297 负面无增幅）
  // 仅作用于主动路径；被动路径（复现进场态）与 f0/i0 进场底数不受影响
  const ba = u.buffAmp === undefined ? 1 : u.buffAmp
  const na = u.negAmp === undefined ? 1 : u.negAmp
  if (d.df) u.df += d.df * (d.df > 0 ? ba : na)
  if (d.di) u.di += d.di * (d.di > 0 ? ba : na)
  if (d.apF) { const r = refSpecVal(spec, u, d.t, false) * d.apF; u.addF += r > 0 ? r * ba : r * na }
  if (d.apI) { const r = refSpecVal(spec, u, d.t, true) * d.apI; u.addI += r > 0 ? r * ba : r * na }
  if (d.afF) u.addF += d.afF * (d.afF > 0 ? ba : na)
  if (d.afI) u.addI += d.afI * (d.afI > 0 ? ba : na)
}

function fireRaw(sk, side, foe, tally, ctx) {
  if (sk.kind === 'immune') {
    // 免负面（大音希声类）：命中后不受「英雄技能」负面效果影响（神兽技能负面不挡）
    const hits = sk.hits || []
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]
      const u = (h.side === 'foe' ? foe : side).units[h.t]
      if (!u || u.negImmune) continue
      if (rnd() > (h.p === undefined ? 1 : h.p)) continue
      u.negImmune = true
      tally.immune++
    }
    return
  }
  if (sk.kind === 'silence') {
    const hits = sk.hits || []
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]
      const u = foe.units[h.t]
      if (!u || u.silenced) continue
      // 免负面单位不吃「英雄技能」的沉默（神兽技能的技能无效不挡）
      if (u.negImmune && sk.srcKind === 'hero') continue
      if (rnd() > h.p) continue
      u.silenced = true
      tally.silencedFoe++
    }
    return
  }
  if (sk.kind === 'pin') {
    const hits = sk.hits || []
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]
      const u = (h.side === 'foe' ? foe : side).units[h.t]
      if (!u) continue
      if (rnd() > (h.p === undefined ? 1 : h.p)) continue
      if (h.attr !== 'i') { u.pinF = h.mode; u.pinFp = 1 }
      if (h.attr !== 'f') { u.pinI = h.mode; u.pinIp = 1 }
    }
    return
  }
  if (sk.kind === 'amp') {
    // 受到所有技能加成/负面效果 ±X%：命中单位挂增幅系数，后续主动增量在 applyActiveDelta 放大
    const hits = sk.hits || []
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]
      const u = (h.side === 'foe' ? foe : side).units[h.t]
      if (!u) continue
      if (rnd() > (h.p === undefined ? 1 : h.p)) continue
      const key = sk.amp === 'neg' ? 'negAmp' : 'buffAmp'
      u[key] = (u[key] === undefined ? 1 : u[key]) + (sk.v || 0)
      tally.amp = (tally.amp || 0) + 1
    }
    return
  }
  // 常规 buff / debuff：整条技能按概率 roll 一次
  if (sk.p !== undefined && sk.p < 1 && rnd() > sk.p) return
  tally.fired++
  if (ctx) {
    // 「武力/智力最高N名」动态重选目标（客户端 100506 勇魂 2026-12-10 实锤：
    //   按技能结算后的当前武力取 Top2，不是基础武力区间中点）。
    // 静态报文的 d.t 是按基础武力定死的 TopN；这里在同一候选池内按施放时当前值重排，
    // 再按位置把 d.t 映射到新目标。增量数值（apF/apI 百分比）不动，结算时按新目标当前值折算。
    let tmap = null
    if (sk.dynSel && sk.dynPool && sk.dynPool.length && ctx.mode !== 'snap') {
      const sel = sk.dynSel
      const tgtSide = sk.dynSide === 'foe' ? foe : side
      const keyOf = (u) => {
        const f = curForce(u), i = curIntel(u)
        return sel.attr === 'f' ? f : sel.attr === 'i' ? i : f + i
      }
      const ranked = sk.dynPool.slice().sort((a, b) => {
        const ua = tgtSide.units[a], ub = tgtSide.units[b]
        if (!ua || !ub) return 0
        const ka = keyOf(ua), kb = keyOf(ub)
        return sel.low ? ka - kb : kb - ka
      })
      const picked = ranked.slice(0, sel.n || 1)
      const deltas = sk.dynSide === 'foe' ? (sk.foe || []) : (sk.own || [])
      const staticOrder = []
      deltas.forEach((d) => { if (staticOrder.indexOf(d.t) < 0) staticOrder.push(d.t) })
      tmap = {}
      staticOrder.forEach((st, k) => { if (picked[k] !== undefined) tmap[st] = picked[k] })
    }
    const mapT = (t) => (tmap && tmap[t] !== undefined) ? tmap[t] : t
    // 战斗技能：绝对增量（参考值×pct + 固定值）
    const own = sk.own || []
    for (let i = 0; i < own.length; i++) {
      const d = own[i]
      const u = side.units[mapT(d.t)]
      if (!u) continue
      applyActiveDelta(u, d, ctx.own)
    }
    const foeD = sk.foe || []
    for (let i = 0; i < foeD.length; i++) {
      const d = foeD[i]
      const u = foe.units[mapT(d.t)]
      if (!u) continue
      // 免负面：英雄技能的负面增量不生效（阵营/神兽来源不挡）
      if (u.negImmune && sk.srcKind === 'hero' && isNegDelta(d)) continue
      applyActiveDelta(u, d, ctx.foe)
    }
    return
  }
  // 被动路径（阵营效果 + 羁绊）：层叠加，复现进场态
  const own = sk.own || []
  for (let i = 0; i < own.length; i++) {
    const d = own[i]
    const u = side.units[d.t]
    if (!u) continue
    u.df += d.df
    u.di += d.di
    u.pf += d.pf
    u.pi += d.pi
    if (d.dfm && d.dfm !== 1) u.dfm = (u.dfm === undefined ? 1 : u.dfm) * d.dfm
    if (d.dim && d.dim !== 1) u.dim = (u.dim === undefined ? 1 : u.dim) * d.dim
    if (d.pfm && d.pfm !== 1) u.pfm = (u.pfm === undefined ? 1 : u.pfm) * d.pfm
    if (d.pim && d.pim !== 1) u.pim = (u.pim === undefined ? 1 : u.pim) * d.pim
  }
  const foeD = sk.foe || []
  for (let i = 0; i < foeD.length; i++) {
    const d = foeD[i]
    const u = foe.units[d.t]
    if (!u) continue
    // 免负面：英雄技能的负面增量不生效（阵营/神兽来源不挡）
    if (u.negImmune && sk.srcKind === 'hero' && isNegDelta(d)) continue
    u.df += d.df
    u.di += d.di
    u.pf += d.pf
    u.pi += d.pi
    if (d.dfm && d.dfm !== 1) u.dfm = (u.dfm === undefined ? 1 : u.dfm) * d.dfm
    if (d.dim && d.dim !== 1) u.dim = (u.dim === undefined ? 1 : u.dim) * d.dim
    if (d.pfm && d.pfm !== 1) u.pfm = (u.pfm === undefined ? 1 : u.pfm) * d.pfm
    if (d.pim && d.pim !== 1) u.pim = (u.pim === undefined ? 1 : u.pim) * d.pim
  }
}

// fire 后刷新神兽继承底数（同排英雄当前值变化会同步传导给神兽）
function fire(sk, side, foe, tally, ctx) {
  fireRaw(sk, side, foe, tally, ctx)
  updatePets(side)
  updatePets(foe)
}

// 某阶段：号位 1→18 交替，先手方同号位先放；出手前已被控制的单位技能全废
function fireSlotPhase(pA, pB, A, B, order, phase, tally) {
  const sides = [A, B]
  const preps = [pA, pB]
  for (let no = 1; no <= 18; no++) {
    for (let k = 0; k < 2; k++) {
      const s = order[k]
      const side = sides[s]
      const idx = side.bySlot[no]
      if (idx === undefined) continue
      const u = side.units[idx]
      if (u.silenced) continue
      const list = side.byUnit[idx]
      if (!list) continue
      const foe = sides[1 - s]
      for (let i = 0; i < list.length; i++) {
        if (list[i].phase !== phase) continue
        fire(list[i].sk, side, foe, tally, phase === 'passive' ? null : { own: ENTRY_REF, foe: ENTRY_REF })
      }
    }
  }
}

const ENTRY_REF = { mode: 'entry' }
const CUR_REF = { mode: 'cur' }

// 军师技结算（客户端口径，2026-12-10 定案）
//   判定值 = 双方「后排 6 个号位(3,6,9,12,15,18) 技能结算后的智力」之和（game.js getBackBattleNum）
//   强方发动；档位 = 弱/强 千分比落入 spec.table 的区间（[833,1000]=1级 … [0,200)=8级）
//   效果 = 削减对方（L1-3 仅前排武力，L4-8 全体武力智力）「发动时当前值 × 百分点」
//   “无视敌军的军师技效果”按单位覆盖比例折掉（与静态 (1-schemeImmune) 同口径）
function fireScheme(spec, caster, foe, tally) {
  if (!spec || !spec.table || !spec.table.length) return null
  const own = backIntelSum(caster)
  const opp = backIntelSum(foe)
  if (own <= 0) return null
  const lo = Math.min(own, opp)
  const hi = Math.max(own, opp)
  const ratio = hi > 0 ? Math.max(0, Math.round((lo / hi) * 1000)) : 0
  const t = spec.table
  let tier = null
  for (let i = 0; i < t.length; i++) if (ratio >= t[i].lo && ratio < t[i].hi) { tier = t[i]; break }
  if (!tier) tier = ratio >= t[0].hi ? t[0] : t[t.length - 1]
  const pf = Math.max(0, (tier.f || 0) + (spec.add || 0))
  const pi = Math.max(0, (tier.i || 0) + (spec.add || 0))
  const info = { lv: tier.lv, name: tier.name, ratio: ratio, pf: pf, pi: pi, all: !!(tier.i > 0), ownBack: own, oppBack: opp }
  if (pf <= 0 && pi <= 0) return info // 加成被完全抵消
  for (let i = 0; i < foe.units.length; i++) {
    const u = foe.units[i]
    if (!info.all && u.row !== 'front') continue
    const cut = (1 - (u.schemeImmune || 0)) * (1 - (u.negResist || 0))
    if (cut <= 0) continue
    const d = {}
    if (pf > 0) d.apF = -(pf / 100) * cut
    if (pi > 0 && info.all) d.apI = -(pi / 100) * cut
    applyActiveDelta(u, d, CUR_REF)
  }
  tally.scheme = (tally.scheme || 0) + 1
  return info
}

// 前排武力最高者（单挑选手）。神兽不参与单挑：规则原文是「前排武力最高英雄」；
// 且神兽继承同排英雄武力后常成为前排最高值（如帝江站前排1号位继承 2793），
// 会霸占单挑位并把镜像对撞打成「神兽 vs 神兽平手→攻方恒胜」。
function topFront(S) {
  let best = null
  for (let i = 0; i < S.units.length; i++) {
    const u = S.units[i]
    if (u.row !== 'front') continue
    if (u.kind === 'pet') continue
    const f = curForce(u)
    if (!best || f > best.f) best = { u: u, f: f }
  }
  return best
}

// 单场推演
function runOnce(oursSide, enemySide, opt) {
  const pA = oursSide.bySlot ? oursSide : prepare(oursSide)
  const pB = enemySide.bySlot ? enemySide : prepare(enemySide)
  const o = opt || {}
  const noise = o.noise === undefined ? DEFAULTS.noise : o.noise
  const fm = o.finalMult === undefined ? (pA.finalMult || DEFAULTS.finalMult) : o.finalMult
  const roll = o.roll === undefined ? DEFAULTS.roll : o.roll
  const A = cloneState(pA, roll)
  const B = cloneState(pB, roll)
  const tally = { fired: 0, silencedFoe: 0, immune: 0 }
  const startOurs = totalOf(A, fm)
  const startEnemy = totalOf(B, fm)
  // 阶段追踪（o.trace=1）：逐阶段输出双方三排和，用于定位与实战的差异
  const trace = o.trace
    ? (tag) => {
        const ra = rowsOf(A, fm)
        const rb = rowsOf(B, fm)
        console.log('[trace]', tag, '攻 前/中/后', ra.front + '/' + ra.mid + '/' + ra.back, '和', ra.front + ra.mid + ra.back, '| 守', rb.front + '/' + rb.mid + '/' + rb.back, '和', rb.front + rb.mid + rb.back)
      }
    : null
  if (trace) trace('进场')

  // 1) 被动：阵营效果 + 羁绊
  for (let i = 0; i < pA.passives.length; i++) fire(pA.passives[i].sk, A, B, tally)
  for (let i = 0; i < pB.passives.length; i++) fire(pB.passives[i].sk, B, A, tally)
  if (trace) trace('被动后')

  // 进场值快照（客户端 preparePower 口径：被动后、钉选/技能前）
  // 英雄/神兽技能的百分比增量都以此为参考值（314458 实测：增量=进场值×pct，与释放时机无关）
  A.units.forEach((u) => { u.f0 = curForce(u); u.i0 = curIntel(u) })
  B.units.forEach((u) => { u.f0 = curForce(u); u.i0 = curIntel(u) })

  // 基础战力（不含主动技能、含阵营/羁绊被动口径）：调用方给值时以调用方为准
  const po = o.powerOurs || pA.power || powerWithPassives(pA, pB)
  const pe = o.powerEnemy || pB.power || powerWithPassives(pB, pA)

  // 0.5) 秒杀判定：一方是另一方 2 倍 → 直接秒杀结算
  if (o.instant !== false && po > 0 && pe > 0) {
    const weak = Math.min(po, pe)
    const strong = Math.max(po, pe)
    if (weak / strong <= DEFAULTS.instantRatio) {
      return packResult(A, B, {
        winner: po >= pe ? 'ours' : 'enemy',
        instantKill: true,
        startOurs: startOurs,
        startEnemy: startEnemy,
        fm: fm,
        o: o,
        fired: tally.fired,
      })
    }
  }

  // 0) 先手：基础战力高的一方（相等 → 我方 = 攻方先）
  const first = o.first || (po >= pe ? 'ours' : 'enemy')
  const order = first === 'enemy' ? [1, 0] : [0, 1]

  // 2) 重置技能（钉选类）
  fireSlotPhase(pA, pB, A, B, order, 'reset', tally)
  if (trace) trace('重置后')
  // 3) 普通技能（增减益/控制）
  fireSlotPhase(pA, pB, A, B, order, 'slot', tally)
  if (trace) trace('号位技后')

  // 4) 阵容技能：先手方按号位顺序全放 → 后手方全放
  //    增量参考值 = 累积后的当前值（用户 12-05 实战定案：阵列御世+45% 给黄帝+318
  //    → refF≈707=当前累积值，非阶段快照的458）。每条释放时按 curForce 即时取值，
  //    故同阶段先放的阵列技会被后放的纳入参考（累积高值口径）。
  const eraLists = [
    { side: A, foe: B, list: pA.eras },
    { side: B, foe: A, list: pB.eras },
  ]
  for (let k = 0; k < 2; k++) {
    const e = eraLists[order[k]]
    for (let i = 0; i < e.list.length; i++) {
      const sk = e.list[i].sk
      if (trace) {
        const ra = rowsOf(e.side, fm)
        const rb = rowsOf(e.foe, fm)
        fire(sk, e.side, e.foe, tally, { own: CUR_REF, foe: CUR_REF })
        const ra2 = rowsOf(e.side, fm)
        const rb2 = rowsOf(e.foe, fm)
        console.log('[era]', order[k] === 0 ? '攻' : '守', sk.tag || sk.raw || sk.name || '', '己方和', ra.front + ra.mid + ra.back, '→', ra2.front + ra2.mid + ra2.back, '敌方和', rb.front + rb.mid + rb.back, '→', rb2.front + rb2.mid + rb2.back)
        continue
      }
      fire(sk, e.side, e.foe, tally, { own: CUR_REF, foe: CUR_REF })
    }
  }
  if (trace) trace('阵容技后')

  // 军师技判定点：阵容技结算后、军师技释放前的双方后排智力之和（客户端 getBackBattleNum 口径）
  // 这个值就是回放里「我方后排 vs 敌方后排」那一组对比数，也是定档唯一依据。
  const backI = { ours: backIntelSum(A), enemy: backIntelSum(B) }
  if (o.onPreScheme) o.onPreScheme(A, B, backI)

  // 5) 军师技：后端排智力强的一方发动，档位按「弱/强」千分比当场定（客户端 getBackBattleNum 口径）
  //    增量参考值 = 发动时的当前值（314458 实测：历史修正 -306 = 10%×3062）
  let schemeInfo = null
  if (!o.skipScheme) {
    if (pA.scheme || pB.scheme) {
      // 严格比较；完全相等（镜像/贴脸）时掷硬币，不能固定判给我方——
      // 固定给我方会让镜像对局白送一个军师技（实测纯镜像胜率 53%→68% 的偏差来源）
      const casterIsOurs = backI.ours === backI.enemy ? rnd() < 0.5 : backI.ours > backI.enemy
      schemeInfo = casterIsOurs
        ? fireScheme(pA.scheme, A, B, tally)
        : fireScheme(pB.scheme, B, A, tally)
      if (schemeInfo) schemeInfo.caster = casterIsOurs ? 'ours' : 'enemy'
      updatePets(A)
      updatePets(B)
    } else {
      // 兼容旧报文路径（skills 里带 phase='scheme' 的静态档位）
      for (let i = 0; i < pA.schemes.length; i++) fire(pA.schemes[i].sk, A, B, tally, { own: CUR_REF, foe: CUR_REF })
      for (let i = 0; i < pB.schemes.length; i++) fire(pB.schemes[i].sk, B, A, tally, { own: CUR_REF, foe: CUR_REF })
    }
  }
  if (trace) trace('军师技后')

  // 6) 单挑：基础概率 50%（穷奇·背水一战类按持有者侧净加成调整，持有者被沉默则失效），
  //    双方前排武力最高者对决，败者武力 -50%（同武力攻方胜）
  const soloAddOf = (p, st) => {
    let a = 0
    ;(p.soloBoosts || []).forEach((sk) => {
      const h = sk.from >= 0 && sk.from < st.units.length ? st.units[sk.from] : null
      if (h && h.silenced) return
      a += (sk.v || 0) * (sk.p === undefined ? 1 : sk.p)
    })
    return a
  }
  const soloProb = Math.max(0, Math.min(1, 0.5 + soloAddOf(pA, A) - soloAddOf(pB, B)))
  let solo = null
  if (o.solo !== false && rnd() < soloProb) {
    const pa = topFront(A)
    const pb = topFront(B)
    if (pa && pb) {
      const oursWin = pa.f >= pb.f
      ;(oursWin ? pb : pa).u.halfF = true
      solo = { oursWin: oursWin }
    }
  }

  // 7) 终局：三排最终战力之和直接比较，数值高者胜（2026-12-05 用户定案口径）。
  //    实战复核：第4场攻方三排和 20191 > 守方 18953 → 攻胜；此前面板「总战力 26331 > 23191」
  //    之所以矛盾，是面板总值掺了防守×120%等参战系数，战场三排之和攻方本就更高。
  //    三排之和完全相等（镜像等）时按 ±noise 浮动裁决。
  const res = packResult(A, B, {
    winner: 'draw',
    startOurs: startOurs,
    startEnemy: startEnemy,
    fm: fm,
    o: o,
    fired: tally.fired,
  })
  res.solo = solo
  res.backI = backI
  res.scheme = schemeInfo
  const ro = res.ours
  const re = res.enemy
  let rowWin = 0
  let rowLose = 0
  if (ro.front > re.front) rowWin++
  else if (ro.front < re.front) rowLose++
  if (ro.mid > re.mid) rowWin++
  else if (ro.mid < re.mid) rowLose++
  if (ro.back > re.back) rowWin++
  else if (ro.back < re.back) rowLose++
  res.rowWin = rowWin
  res.rowLose = rowLose
  res.rowWins = {
    front: ro.front > re.front ? 1 : 0,
    mid: ro.mid > re.mid ? 1 : 0,
    back: ro.back > re.back ? 1 : 0,
  }
  if (ro.total > re.total) res.winner = 'ours'
  else if (re.total > ro.total) res.winner = 'enemy'
  else {
    const pa2 = ro.total * (1 + (rnd() * 2 - 1) * noise)
    const pb2 = re.total * (1 + (rnd() * 2 - 1) * noise)
    res.winner = pa2 > pb2 ? 'ours' : pb2 > pa2 ? 'enemy' : 'draw'
  }
  return res
}

function powerWithPassives(p, foeP) {
  // 缺省 power 时：底子 + 被动（阵营效果 + 羁绊）后的战力
  const A2 = cloneState(p, 0)
  const B2 = cloneState(foeP, 0)
  const tally = { fired: 0, silencedFoe: 0, immune: 0 }
  for (let i = 0; i < p.passives.length; i++) fire(p.passives[i].sk, A2, B2, tally)
  return totalOf(A2, p.finalMult || DEFAULTS.finalMult)
}

function packResult(A, B, x) {
  const ours = rowsOf(A, x.fm)
  const enemy = rowsOf(B, x.fm)
  let silencedOurs = 0
  let silencedEnemy = 0
  for (let i = 0; i < A.units.length; i++) if (A.units[i].silenced) silencedOurs++
  for (let i = 0; i < B.units.length; i++) if (B.units[i].silenced) silencedEnemy++
  return {
    winner: x.winner,
    instantKill: !!x.instantKill,
    ours: ours,
    enemy: enemy,
    startOurs: Math.round(x.startOurs),
    startEnemy: Math.round(x.startEnemy),
    fired: x.fired || 0,
    silencedOurs: silencedOurs,
    silencedEnemy: silencedEnemy,
    units: x.o && x.o.debug ? { ours: A.units.map((u) => ({ name: u.name, slot: u.slot, row: u.row, f0: Math.round(u.f0), i0: Math.round(u.i0 || 0), addF: Math.round(u.addF || 0), addI: Math.round(u.addI || 0), df: u.df, pf: u.pf, halfF: u.halfF, silenced: u.silenced, negImmune: u.negImmune, buffAmp: u.buffAmp, negAmp: u.negAmp })), enemy: B.units.map((u) => ({ name: u.name, slot: u.slot, row: u.row, f0: Math.round(u.f0), i0: Math.round(u.i0 || 0), addF: Math.round(u.addF || 0), addI: Math.round(u.addI || 0), df: u.df, pf: u.pf, halfF: u.halfF, silenced: u.silenced, buffAmp: u.buffAmp, negAmp: u.negAmp })) } : undefined,
  }
}

// ---------- 分片任务：跑 N 次并累积统计 ----------
function createJob(opts) {
  const pA = prepare(opts.ours)
  const pB = prepare(opts.enemy)
  const total = opts.sims || 300
  const opt = opts.opt || {}

  // 先手/秒杀只取决于基础战力，整批一致
  const po = opt.powerOurs || pA.power || powerWithPassives(pA, pB)
  const pe = opt.powerEnemy || pB.power || powerWithPassives(pB, pA)
  const instant = opt.instant !== false && po > 0 && pe > 0 && Math.min(po, pe) / Math.max(po, pe) <= DEFAULTS.instantRatio
    ? (po >= pe ? 'ours' : 'enemy')
    : ''
  const first = opt.first || (po >= pe ? 'ours' : 'enemy')

  const acc = {
    n: 0, win: 0, lose: 0, draw: 0, fired: 0,
    solo: 0, soloOurs: 0,
    rowWinOurs: 0, rowWinEnemy: 0, rowDecided: 0,
    rowRate: { front: 0, mid: 0, back: 0 },
    silencedOurs: 0, silencedEnemy: 0,
    schemeN: 0, schemeLvSum: 0, schemeOurs: 0, schemeLvCnt: {}, schemeName: '', schemeLvName: {},
    startOurs: 0, startEnemy: 0,
    ours: { front: 0, mid: 0, back: 0, total: 0, min: Infinity, max: -Infinity },
    enemy: { front: 0, mid: 0, back: 0, total: 0, min: Infinity, max: -Infinity },
  }

  function summary() {
    const n = Math.max(1, acc.n)
    const schemeStat = () => {
      if (!acc.schemeN) return null
      let best = 0, bestN = 0
      Object.keys(acc.schemeLvCnt).forEach((k) => {
        if (acc.schemeLvCnt[k] > bestN) { bestN = acc.schemeLvCnt[k]; best = +k }
      })
      return {
        lv: best, // 出现最多的档位
        name: acc.schemeLvName[best] || acc.schemeName,
        lvShare: bestN / acc.schemeN,
        avgLv: Math.round((acc.schemeLvSum / acc.schemeN) * 10) / 10,
        oursRate: acc.schemeOurs / acc.schemeN, // 我方发动的比例
        tiers: acc.schemeLvCnt,
      }
    }
    const wrap = (o) => ({
      front: Math.round(o.front / n),
      mid: Math.round(o.mid / n),
      back: Math.round(o.back / n),
      total: Math.round(o.total / n),
      min: o.min === Infinity ? 0 : o.min,
      max: o.max === -Infinity ? 0 : o.max,
    })
    return {
      n: acc.n,
      total,
      winRate: acc.win / n,
      loseRate: acc.lose / n,
      drawRate: acc.draw / n,
      firstLabel: first === 'enemy' ? '敌方' : '我方',
      firstBy: opt.first ? '指定' : '基础战力',
      instantKill: instant,
      soloRate: acc.solo / n,
      soloOursWinRate: acc.soloOurs / n,
      avgRowWinOurs: Math.round((acc.rowWinOurs / n) * 100) / 100,
      avgRowWinEnemy: Math.round((acc.rowWinEnemy / n) * 100) / 100,
      rowDecidedRate: acc.rowDecided / n,
      rowWinRates: {
        front: acc.rowRate.front / n,
        mid: acc.rowRate.mid / n,
        back: acc.rowRate.back / n,
      },
      startOurs: Math.round(acc.startOurs / n),
      startEnemy: Math.round(acc.startEnemy / n),
      avgFired: Math.round((acc.fired / n) * 10) / 10,
      avgSilencedOurs: Math.round((acc.silencedOurs / n) * 10) / 10,
      avgSilencedEnemy: Math.round((acc.silencedEnemy / n) * 10) / 10,
      ours: wrap(acc.ours),
      enemy: wrap(acc.enemy),
      scheme: schemeStat(),
      stage: '被动 → 号位技能 → 阵容技能 → 军师技 → 单挑 → 三排和值（前中后战力之和直接比较）',
    }
  }

  function step(budgetMs) {
    const t0 = Date.now()
    while (acc.n < total) {
      const r = runOnce(pA, pB, opt)
      acc.n++
      if (r.winner === 'ours') acc.win++
      else if (r.winner === 'enemy') acc.lose++
      else acc.draw++
      if (r.scheme) {
        acc.schemeN++
        acc.schemeLvSum += r.scheme.lv || 0
        acc.schemeLvCnt[r.scheme.lv] = (acc.schemeLvCnt[r.scheme.lv] || 0) + 1
        acc.schemeName = r.scheme.name || acc.schemeName
        if (r.scheme.lv && r.scheme.name) acc.schemeLvName[r.scheme.lv] = r.scheme.name
        if (r.scheme.caster === 'ours') acc.schemeOurs++
      }
      if (r.solo) {
        acc.solo++
        if (r.solo.oursWin) acc.soloOurs++
      }
      acc.rowWinOurs += r.rowWin || 0
      acc.rowWinEnemy += r.rowLose || 0
      if (r.rowWins) {
        acc.rowRate.front += r.rowWins.front
        acc.rowRate.mid += r.rowWins.mid
        acc.rowRate.back += r.rowWins.back
      }
      if ((r.rowWin || 0) !== (r.rowLose || 0)) acc.rowDecided++
      acc.fired += r.fired
      acc.silencedOurs += r.silencedOurs
      acc.silencedEnemy += r.silencedEnemy
      acc.startOurs += r.startOurs
      acc.startEnemy += r.startEnemy
      ;['ours', 'enemy'].forEach((k) => {
        const a = acc[k]
        const v = r[k]
        a.front += v.front
        a.mid += v.mid
        a.back += v.back
        a.total += v.total
        if (v.total < a.min) a.min = v.total
        if (v.total > a.max) a.max = v.total
      })
      if (Date.now() - t0 > budgetMs) break
    }
    return { done: acc.n >= total, stats: summary() }
  }

  return { step, summary, stats: acc, first: first, instant: instant }
}

module.exports = { createJob, runOnce, prepare, backIntelSum, curIntel, curForce, DEFAULTS }
