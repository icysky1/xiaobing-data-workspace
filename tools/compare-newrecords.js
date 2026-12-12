// 针对 2026-12-11 众生平等记录（replay_battles.json 16 场）的逐场对账
// 关键：众生平等下神兽等级不拉平。先用真值 preparePower 反解每场双方神兽实际等级，
// 再用该等级跑模拟器，对比 进场态三排 / 最终态三排 / 胜负。
// 用法: node tools/compare-newrecords.js [sims]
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

function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup).forEach(k => {
    const hid = lineup[k]; if (!hid) return
    const idx = noToIdx[+k]; if (idx === undefined) return
    if (hid >= PET_MIN) {
      const p = L.petsData.filter(x => x.id === hid)[0]
      if (p) s[idx] = { ...s[idx], unit: L.petCard(p) }
    } else {
      const h = L.heroesMap[hid]
      if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) }
    }
  })
  return s
}

const FRONT = [1, 4, 7, 10, 13, 16], MID = [2, 5, 8, 11, 14, 17], BACK = [3, 6, 9, 12, 15, 18]

// 真值进场三排（preparePower 聚合，口径：前=ΣF×1.5 中=Σ(F+I) 后=ΣI）
function truthPrep(pp) {
  let f = 0, mi = 0, b = 0
  pp.forEach((e, i) => {
    if (!e) return
    const n = i + 1
    if (FRONT.includes(n)) f += (e.force || 0) * 1.5
    else if (MID.includes(n)) mi += (e.force || 0) + (e.iQ || 0)
    else b += (e.iQ || 0)
  })
  return [Math.round(f), Math.round(mi), Math.round(b)]
}

// 模拟器进场三排（debug units 的 f0/i0 快照，按 row 聚合）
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
  const out = []
  Object.keys(lineup).forEach(k => {
    const hid = lineup[k]
    if (typeof hid === 'number' && hid >= PET_MIN) {
      const p = L.petsData.filter(x => x.id === hid)[0]
      out.push({ slot: +k, id: hid, name: p ? p.name : 'pet' + hid })
    }
  })
  return out[0]
}

function petF0(oSlots, eSlots, lvO, lvE, petName, side) {
  const sides = L.buildBattleSides(oSlots, eSlots, lvO, lvE, 0, 0)
  const r = battle.runOnce(sides.ours, sides.enemy, { roll: 0, noise: 0, debug: 1, instant: false })
  const units = side === 'ours' ? r.units.ours : r.units.enemy
  const u = units.find(x => x.name === petName)
  return u ? { f: u.f0, i: u.i0 } : null
}

// 二分反解等级：兽 f0 随自身等级单调
function solveLv(oSlots, eSlots, pet, side, targetF) {
  const probe = lv => {
    const lvO = side === 'ours' ? lv : 1
    const lvE = side === 'ours' ? 1 : lv
    const e = petF0(oSlots, eSlots, lvO, lvE, pet.name, side)
    return e ? e.f : 0
  }
  let lo = 1, hi = 160
  for (let k = 0; k < 9; k++) {
    const mid = (lo + hi) >> 1
    const f = probe(mid)
    if (f < targetF) lo = mid + 1; else hi = mid
  }
  let bestLv = Math.max(1, Math.min(160, lo)), bestErr = Infinity
  for (const lv of [bestLv - 2, bestLv - 1, bestLv, bestLv + 1, bestLv + 2]) {
    if (lv < 1 || lv > 160) continue
    const f = probe(lv)
    const err = Math.abs(f - targetF) / Math.max(1e-6, targetF)
    if (err < bestErr) { bestErr = err; bestLv = lv }
  }
  return { lv: bestLv, err: bestErr }
}

const fmt = a => '[' + a.map(x => Math.round(x)).join('/') + ']'
const pct = (sim, tru) => tru ? ((sim - tru) / tru * 100).toFixed(1) + '%' : '—'
const absPct = (sim, tru) => tru ? Math.abs((sim - tru) / tru * 100) : 0

const rs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/replay_battles.json'), 'utf8'))

const prepErrs = [], finalErrs = []
let winOk = 0, winTotal = 0
const detail = []

console.log('='.repeat(104))
console.log('众生平等记录真值 vs 模拟器   [前/中/后]  口径: 前=ΣF×1.5 中=Σ(F+I) 后=ΣI')
console.log('='.repeat(104))

// 同侧同兽等级缓存（同一玩家同一只兽等级固定）
const lvCache = {}

for (const r of rs) {
  const aLu = r.attacker.lineup || {}, dLu = r.defender.lineup || {}
  const oSlots = slotsOf(aLu), eSlots = slotsOf(dLu)
  const aPet = petOf(aLu), dPet = petOf(dLu)

  // 真值
  const prepA = truthPrep(r.attackFlow.preparePower || [])
  const prepD = truthPrep(r.defenseFlow.preparePower || [])
  const finA = r.attackFlow.finalPower, finD = r.defenseFlow.finalPower

  // 反解双方兽等级
  let lvA = 1, lvD = 1, lvAerr = 0, lvDerr = 0
  if (aPet) {
    const key = 'A:' + aPet.id
    const pp = (r.attackFlow.preparePower || [])[aPet.slot - 1]
    const tf = pp ? pp.force : 0
    if (lvCache[key] && Math.abs(lvCache[key].tf - tf) / Math.max(1, tf) < 0.02) {
      lvA = lvCache[key].lv; lvAerr = lvCache[key].err
    } else {
      const s = solveLv(oSlots, eSlots, aPet, 'ours', tf)
      lvA = s.lv; lvAerr = s.err; lvCache[key] = { lv: s.lv, err: s.err, tf }
    }
  }
  if (dPet) {
    const key = 'D:' + dPet.id
    const pp = (r.defenseFlow.preparePower || [])[dPet.slot - 1]
    const tf = pp ? pp.force : 0
    if (lvCache[key] && Math.abs(lvCache[key].tf - tf) / Math.max(1, tf) < 0.02) {
      lvD = lvCache[key].lv; lvDerr = lvCache[key].err
    } else {
      const s = solveLv(oSlots, eSlots, dPet, 'enemy', tf)
      lvD = s.lv; lvDerr = s.err; lvCache[key] = { lv: s.lv, err: s.err, tf }
    }
  }

  // 用反解等级跑（最终态取 sims 次平均，消除技能触发的随机性；进场态 roll:0 下被动必然触发，稳定）
  const sides = L.buildBattleSides(oSlots, eSlots, lvA, lvD, 0, 0)
  const sims = +(process.argv[2] || 12)
  let acA = [0, 0, 0], acD = [0, 0, 0], wOurs = 0
  let simPrepA, simPrepD, instantKill = false
  for (let s = 0; s < sims; s++) {
    const res = battle.runOnce(sides.ours, sides.enemy, { roll: 0, noise: 0, debug: 1 })
    if (s === 0) { simPrepA = simPrep(res.units.ours); simPrepD = simPrep(res.units.enemy); instantKill = res.instantKill }
    acA[0] += res.ours.front; acA[1] += res.ours.mid; acA[2] += res.ours.back
    acD[0] += res.enemy.front; acD[1] += res.enemy.mid; acD[2] += res.enemy.back
    if (res.winner === 'ours') wOurs++
  }
  const simFinA = acA.map(x => x / sims), simFinD = acD.map(x => x / sims)
  const res = { winner: wOurs * 2 >= sims ? 'ours' : 'enemy' }

  // 胜负（多数决）
  const truthWin = r.success ? '攻胜' : '攻负'
  const simWin = res.winner === 'ours' ? '攻胜' : '攻负'
  winTotal++; if (truthWin === simWin) winOk++

  // 误差统计（只统计 >5 的排，避免极小值放大）
  const collectErr = (arr, sim, tru) => {
    for (let k = 0; k < 3; k++) if (Math.abs(tru[k]) > 5) arr.push(absPct(sim[k], tru[k]))
  }
  collectErr(prepErrs, simPrepA, prepA); collectErr(prepErrs, simPrepD, prepD)
  collectErr(finalErrs, simFinA, finA); collectErr(finalErrs, simFinD, finD)

  const tag = instantKill ? ' [秒杀]' : ''
  console.log(`\n■ f${r._frame}  ${r._time.slice(11, 19)}  真值=${truthWin}  模拟=${simWin} ${truthWin === simWin ? '✓' : '✗'}${tag}`)
  console.log(`  兽等级: 攻 ${aPet ? aPet.name + '=Lv' + lvA + '(fit ' + (lvAerr * 100).toFixed(1) + '%)' : '无'}  守 ${dPet ? dPet.name + '=Lv' + lvD + '(fit ' + (lvDerr * 100).toFixed(1) + '%)' : '无'}`)
  console.log(`  攻 进场 真${fmt(prepA)} 模${fmt(simPrepA)} 误 ${pct(simPrepA[0], prepA[0])}/${pct(simPrepA[1], prepA[1])}/${pct(simPrepA[2], prepA[2])}`)
  console.log(`  守 进场 真${fmt(prepD)} 模${fmt(simPrepD)} 误 ${pct(simPrepD[0], prepD[0])}/${pct(simPrepD[1], prepD[1])}/${pct(simPrepD[2], prepD[2])}`)
  console.log(`  攻 最终 真${fmt(finA)} 模${fmt(simFinA)} 误 ${pct(simFinA[0], finA[0])}/${pct(simFinA[1], finA[1])}/${pct(simFinA[2], finA[2])}`)
  console.log(`  守 最终 真${fmt(finD)} 模${fmt(simFinD)} 误 ${pct(simFinD[0], finD[0])}/${pct(simFinD[1], finD[1])}/${pct(simFinD[2], finD[2])}`)

  detail.push({ frame: r._frame, truthWin, simWin, lvA, lvD, prepA, simPrepA, prepD, simPrepD, finA, simFinA, finD, simFinD })
}

function summarize(name, e) {
  if (!e.length) { console.log(`\n【${name}】无有效样本`); return }
  e.sort((a, b) => a - b)
  const avg = e.reduce((a, b) => a + b, 0) / e.length
  console.log(`\n【${name}】n=${e.length}  平均${avg.toFixed(1)}%  中位${e[e.length >> 1].toFixed(1)}%  最大${e[e.length - 1].toFixed(1)}%  ±10%内${e.filter(x => x <= 10).length}/${e.length}`)
}
summarize('进场态 误差', prepErrs)
summarize('最终态 误差', finalErrs)
console.log(`\n【胜负方向】${winOk}/${winTotal} 一致`)

fs.writeFileSync(path.join(ROOT, 'tools/captures/newrecords_compare.json'), JSON.stringify(detail, null, 2))
console.log('\n已导出 tools/captures/newrecords_compare.json')
