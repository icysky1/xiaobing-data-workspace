// 61 场唯一战斗（replay_battles* 系列按 reportId 去重）的最终战力全面对账
// 口径：众生平等（英雄 1 级基础），神兽等级按真值 preparePower 逐场二分反解（不拉平）
// 对比：真值 finalPower 三排 vs 模拟 roll=0.05 的最终三排分布（中位/区间）
// 重点：最终战力「回落区间」= 最终总战力 / 进场总战力，比较真值与模拟是否一致
// 用法: node tools/final-range-61.js [N]
const fs = require('fs')
const path = require('path')
const Module = require('module')

const ROOT = process.cwd()
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm

const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const PET_MIN = L.formationCode.PET_MIN

const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })

const FRONT = [1, 4, 7, 10, 13, 16], MID = [2, 5, 8, 11, 14, 17], BACK = [3, 6, 9, 12, 15, 18]

// ---------- 1. 收集去重 ----------
function walk(d, out) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/^replay_battles.*\.json$/.test(e.name)) out.push(p)
  }
}
const files = []; walk(path.join(ROOT, 'tools/captures'), files)
const byRid = {}
for (const f of files) {
  const arr = JSON.parse(fs.readFileSync(f, 'utf8'))
  for (const r of arr) {
    const rid = String(r.reportId)
    const flow = r.attackFlow || (r.detail && r.detail.attackFlow)
    const hasFlow = !!(flow && r.defenseFlow || (r.detail && r.detail.attackFlow))
    const rec = { r, flow: r.attackFlow || (r.detail && r.detail.attackFlow), dflow: r.defenseFlow || (r.detail && r.detail.defenseFlow), hasFlow, src: f }
    if (!byRid[rid] || (!byRid[rid].hasFlow && hasFlow)) byRid[rid] = rec
  }
}
const records = Object.values(byRid).filter(x => x.hasFlow)

// ---------- 2. helpers ----------
function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup || {}).forEach(k => {
    const hid = lineup[k]; if (!hid) return
    const idx = noToIdx[+k]; if (idx === undefined) return
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } }
  })
  return s
}
function truthPrep(pp) {
  let f = 0, mi = 0, b = 0
  ;(pp || []).forEach((e, i) => {
    if (!e) return
    const n = i + 1
    if (FRONT.includes(n)) f += (e.force || 0) * 1.5
    else if (MID.includes(n)) mi += (e.force || 0) + (e.iQ || 0)
    else b += (e.iQ || 0)
  })
  return [Math.round(f), Math.round(mi), Math.round(b)]
}
function simPrep(units) {
  let f = 0, mi = 0, b = 0
  units.forEach(u => {
    if (u.row === 'front') f += (u.f0 || 0) * 1.5
    else if (u.row === 'mid') mi += (u.f0 || 0) + (u.i0 || 0)
    else b += (u.i0 || 0)
  })
  return [Math.round(f), Math.round(mi), Math.round(b)]
}
function petOf(lineup) {
  for (const k of Object.keys(lineup || {})) {
    const hid = lineup[k]
    if (typeof hid === 'number' && hid >= PET_MIN) {
      const p = L.petsData.filter(x => x.id === hid)[0]
      return { slot: +k, id: hid, name: p ? p.name : 'pet' + hid }
    }
  }
  return null
}
// 二分反解神兽等级：固定另一侧=1 级，只让本侧等级变化
function solveLv(oSlots, eSlots, pet, side, targetF) {
  const probe = lv => {
    const lvO = side === 'ours' ? lv : 1
    const lvE = side === 'ours' ? 1 : lv
    const sides = L.buildBattleSides(oSlots, eSlots, lvO, lvE, 0, 0)
    const r = battle.runOnce(sides.ours, sides.enemy, { roll: 0, noise: 0, debug: 1, instant: false })
    const units = side === 'ours' ? r.units.ours : r.units.enemy
    const u = units.find(x => x.name === pet.name)
    return u ? u.f0 : 0
  }
  let lo = 1, hi = 160
  for (let k = 0; k < 9; k++) {
    const mid = (lo + hi) >> 1
    if (probe(mid) < targetF) lo = mid + 1; else hi = mid
  }
  let bestLv = Math.max(1, Math.min(160, lo)), bestErr = Infinity
  for (const lv of [bestLv - 2, bestLv - 1, bestLv, bestLv + 1, bestLv + 2]) {
    if (lv < 1 || lv > 160) continue
    const err = Math.abs(probe(lv) - targetF) / Math.max(1e-6, targetF)
    if (err < bestErr) { bestErr = err; bestLv = lv }
  }
  return { lv: bestLv, err: bestErr }
}

// 秒杀判定：最终≈进场（回落比<1.06，技能整段被跳过，正常战斗会被技能放大到 1.2~3 倍）
function isKillSide(flow, prep, fin) {
  const r = (fin[0] + fin[1] + fin[2]) / Math.max(1, prep[0] + prep[1] + prep[2])
  return r < 1.06
}

const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))] }
const med = a => q(a, 0.5)
const avg = a => a.reduce((x, y) => x + y, 0) / a.length
const sum3 = a => (a[0] || 0) + (a[1] || 0) + (a[2] || 0)
const fmt = a => '[' + a.map(x => Math.round(x)).join('/') + ']'

const N = +(process.argv[2] || 60)
console.log('='.repeat(118))
console.log(`61 场唯一战斗 · 最终战力对账   模拟 ${N} 次/场 (roll=0.05)   三排口径 前=ΣF×1.5 中=Σ(F+I) 后=ΣI`)
console.log('='.repeat(118))

const recs = []
const ratioTotalC = []      // 模拟最终总/真值最终总
const ratioBackC = []       // 模拟回落比 / 真值回落比
const coverP5P95 = { hit: 0, n: 0 }
const ratioNoKill = []      // 剔除秒杀侧后的 模拟最终总/真值最终总
const coverNoKill = { hit: 0, n: 0 }
const killList = []
const covRows = []

for (const rec of records) {
  const r = rec.r
  const oLu = (r.attacker && r.attacker.lineup) || {}
  const dLu = (r.defender && r.defender.lineup) || {}
  const oSlots = slotsOf(oLu), eSlots = slotsOf(dLu)
  const aPet = petOf(oLu), dPet = petOf(dLu)
  const flowA = rec.flow, flowD = rec.dflow

  // 反解双方神兽等级
  let lvA = 1, lvD = 1, errA = 0, errD = 0
  if (aPet) {
    const pp = (flowA.preparePower || [])[aPet.slot - 1]
    const tf = pp ? pp.force : 0
    const s = solveLv(oSlots, eSlots, aPet, 'ours', tf); lvA = s.lv; errA = s.err
  }
  if (dPet) {
    const pp = (flowD.preparePower || [])[dPet.slot - 1]
    const tf = pp ? pp.force : 0
    const s = solveLv(oSlots, eSlots, dPet, 'enemy', tf); lvD = s.lv; errD = s.err
  }

  // 真值进场/最终
  const prepA = truthPrep(flowA.preparePower), prepD = truthPrep(flowD.preparePower)
  const finA = (flowA.finalPower || [0, 0, 0]).slice(0, 3)
  const finD = (flowD.finalPower || [0, 0, 0]).slice(0, 3)
  const killA = isKillSide(flowA, prepA, finA)
  const killD = isKillSide(flowD, prepD, finD)

  const sides = L.buildBattleSides(oSlots, eSlots, lvA, lvD, 0, 0)
  // 进场模拟（roll:0 确定）
  const r0 = battle.runOnce(sides.ours, sides.enemy, { roll: 0, noise: 0, debug: 1, instant: false })
  const simPrepA = simPrep(r0.units.ours), simPrepD = simPrep(r0.units.enemy)

  // 最终模拟分布
  const simA = [], simD = [], simAf = [[], [], []], simDf = [[], [], []]
  for (let i = 0; i < N; i++) {
    const res = battle.runOnce(sides.ours, sides.enemy, { roll: 0.05, noise: 0 })
    simA.push(res.ours.total); simD.push(res.enemy.total)
    simAf[0].push(res.ours.front); simAf[1].push(res.ours.mid); simAf[2].push(res.ours.back)
    simDf[0].push(res.enemy.front); simDf[1].push(res.enemy.mid); simDf[2].push(res.enemy.back)
  }
  const simFinA = simAf.map(a => Math.round(med(a))), simFinD = simDf.map(a => Math.round(med(a)))

  // 回落比
  const truRA = sum3(finA) / Math.max(1, sum3(prepA)), simRA = med(simA) / Math.max(1, sum3(simPrepA))
  const truRD = sum3(finD) / Math.max(1, sum3(prepD)), simRD = med(simD) / Math.max(1, sum3(simPrepD))

  const row = { rid: r.reportId, frame: r._frame, time: (r._time || '').slice(0, 19), src: path.basename(rec.src),
    lvA: aPet ? lvA : null, lvD: dPet ? lvD : null, errA, errD, killA, killD,
    prepA, prepD, finA, finD, simPrepA, simPrepD, simFinA, simFinD,
    truRA, simRA, truRD, simRD, petA: aPet && aPet.name, petD: dPet && dPet.name }
  recs.push(row)
  if (killA) killList.push('f' + r._frame + ' 攻')
  if (killD) killList.push('f' + r._frame + ' 守')

  // 比值 & 覆盖（按总战力）
  for (const [lbl, sim, tru, truR, simR, isK] of [['攻', simA, sum3(finA), truRA, simRA, killA], ['守', simD, sum3(finD), truRD, simRD, killD]]) {
    if (tru <= 0) continue
    const p5 = q(sim, .05), p95 = q(sim, .95)
    const rc = med(sim) / tru
    ratioTotalC.push(rc)
    ratioBackC.push(simR / Math.max(1e-6, truR))
    coverP5P95.n++; if (tru >= p5 && tru <= p95) coverP5P95.hit++
    if (!isK) { ratioNoKill.push(rc); coverNoKill.n++; if (tru >= p5 && tru <= p95) coverNoKill.hit++ }
    covRows.push({ rid: r.reportId, frame: r._frame, side: lbl, tru, p50: med(sim), p5, p95, rc, kill: isK, cover: (tru >= p5 && tru <= p95) ? '内' : (tru < p5 ? '低' : '高') })
  }
}

// ---------- 3. 明细 ----------
console.log('\n逐场（总战力 = 三排和；比值 = 模拟中位/真值；回落 = 最终/进场）')
console.log('-'.repeat(118))
for (const x of recs) {
  const rc = (med([x.simFinA ? sum3(x.simFinA) : 0]) / Math.max(1, sum3(x.finA))).toFixed(2)
  const dA = (sum3(x.simFinA) / Math.max(1, sum3(x.finA))).toFixed(2)
  const dD = (sum3(x.simFinD) / Math.max(1, sum3(x.finD))).toFixed(2)
  const flag = (Math.abs(dA - 1) > 0.15 || Math.abs(dD - 1) > 0.15) ? ' ⚠' : ''
  const kill = (x.killA ? '攻秒杀 ' : '') + (x.killD ? '守秒杀' : '')
  console.log(`f${String(x.frame).padEnd(5)} ${x.time.slice(5)} 兽[${(x.petA || '-')}/${x.lvA || '-'} ${(x.petD || '-')}/${x.lvD || '-'}]  攻 真${String(Math.round(sum3(x.finA))).padStart(6)} 模${String(Math.round(sum3(x.simFinA))).padStart(6)} 比${dA} 回落 真${x.truRA.toFixed(2)}/模${x.simRA.toFixed(2)}   守 比${dD}${flag} ${kill}`)
}

// ---------- 4. 汇总 ----------
console.log('\n' + '='.repeat(118))
console.log(`【最终总战力 模拟中位/真值】n=${ratioTotalC.length}  平均 ${avg(ratioTotalC).toFixed(3)}  中位 ${med(ratioTotalC).toFixed(3)}  min ${Math.min(...ratioTotalC).toFixed(2)}  max ${Math.max(...ratioTotalC).toFixed(2)}`)
console.log(`【真值落在模拟 p5~p95】${coverP5P95.hit}/${coverP5P95.n} (${(coverP5P95.hit / coverP5P95.n * 100).toFixed(0)}%)`)
console.log(`【剔除秒杀侧后】n=${ratioNoKill.length}  平均 ${avg(ratioNoKill).toFixed(3)}  中位 ${med(ratioNoKill).toFixed(3)}  真值落 p5~p95: ${coverNoKill.hit}/${coverNoKill.n} (${(coverNoKill.hit / coverNoKill.n * 100).toFixed(0)}%)`)
console.log(`  秒杀侧(${killList.length}): ${killList.join('  ')}`)

const truR = recs.flatMap(x => [x.truRA, x.truRD]); const simR = recs.flatMap(x => [x.simRA, x.simRD])
truR.sort((a, b) => a - b); simR.sort((a, b) => a - b)
console.log(`\n【回落比 最终/进场】`)
console.log(`  真值: 中位 ${med(truR).toFixed(2)}  均值 ${avg(truR).toFixed(2)}  区间 [${truR[0].toFixed(2)} ~ ${truR[truR.length - 1].toFixed(2)}]  p10~p90 [${q(truR, .1).toFixed(2)} ~ ${q(truR, .9).toFixed(2)}]`)
console.log(`  模拟: 中位 ${med(simR).toFixed(2)}  均值 ${avg(simR).toFixed(2)}  区间 [${simR[0].toFixed(2)} ~ ${simR[simR.length - 1].toFixed(2)}]  p10~p90 [${q(simR, .1).toFixed(2)} ~ ${q(simR, .9).toFixed(2)}]`)
console.log(`  比值(模拟回落/真值回落): 平均 ${avg(ratioBackC).toFixed(3)}  中位 ${med(ratioBackC).toFixed(3)}  min ${Math.min(...ratioBackC).toFixed(2)}  max ${Math.max(...ratioBackC).toFixed(2)}`)

// 偏离最大的 8 场
console.log('\n【最终总战力偏离最大的场次】')
for (const x of [...covRows].sort((a, b) => Math.abs(b.rc - 1) - Math.abs(a.rc - 1)).slice(0, 8)) {
  console.log(`  f${x.frame} ${x.side} 比${x.rc.toFixed(2)} 真${Math.round(x.tru)} 模${Math.round(x.p50)} p5~p95[${Math.round(x.p5)}~${Math.round(x.p95)}] ${x.cover}${x.kill ? ' [秒杀]' : ''}`)
}

fs.writeFileSync(path.join(ROOT, 'tools/captures/final_range_61.json'), JSON.stringify({ summary: { ratioTotal: ratioTotalC, ratioBack: ratioBackC, cover: coverP5P95, ratioNoKill, coverNoKill, killList, truR, simR }, records: recs }, null, 2))
console.log('\n已导出 tools/captures/final_range_61.json')
