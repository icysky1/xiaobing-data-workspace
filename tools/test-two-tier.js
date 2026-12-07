// 两级生成端到端验证：低门槛池(基础卡) → 400场验证 → 胜率<50%回退全形态池
// 预期：能赢的敌方给出基础卡阵容（进化卡=0），赢不了的回退全形态并如实报胜率
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides,rankPctOf}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const opt = require(path.join(ROOT, 'xiaobing-data/utils/lineupOptimizer.js'))

const ENEMIES = {
  实战1守方UAU: 'Z3_f_UAUGyGkAeEGEIO4GwPuOSO0RCGqQmQAG7vLqgCsoE',
  Z3f强敌: 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV',
  帝江镜像: 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmObvLpA_qV3',
}
const PET_MIN = L.formationCode.PET_MIN
const LV = 110
function slotsOf(code) {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const petByName = {}; Object.values(L.petsData).forEach((p) => { petByName[p.name] = p })

function makeDynEval(enemy) {
  return (oursSlots, enemySlotsForEval) => {
    const foeSlots = enemySlotsForEval && enemySlotsForEval.slots ? enemySlotsForEval.slots : enemySlotsForEval
    const sides = L.buildBattleSides(oursSlots, foeSlots, LV, LV, 0, 0)
    const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 4, opt: {} })
    let rr; do { rr = job.step(100) } while (!rr.done)
    const st = rr.stats
    return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
  }
}
function verify(slots, enemy) {
  const sides = L.buildBattleSides(slots, enemy, LV, LV, 0, 0)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 400, opt: {} })
  let rr; do { rr = job.step(200) } while (!rr.done)
  return rr.stats
}
function runGen(enemy, pet, allowEvo) {
  const job = opt.createJob({
    calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
    heroesMap: L.heroesMap, enemySlots: enemy, pet: pet, pets: [pet],
    bannedNames: [], dynEval: makeDynEval(enemy), allowEvolution: allowEvo, maxEvals: 600, maxPasses: 2,
  })
  let r; do { r = job.step(300) } while (!r.done)
  return { job, r, slots: job.toSlots(r.state) }
}
function comp(slots, petName) {
  let evo = 0; const qCnt = {}; const eraCnt = {}
  for (let i = 0; i < 18; i++) {
    const u = slots[i] && slots[i].unit
    if (!u || u.kind === 'pet' || u.name === petName) continue
    const h = L.heroesMap[u.id] || u
    qCnt[h.quality || '?'] = (qCnt[h.quality || '?'] || 0) + 1
    eraCnt[h.era || '无'] = (eraCnt[h.era || '无'] || 0) + 1
    if (/^(飞仙|戏魂|黄金甲)·/.test(h.name)) evo++
  }
  return { evo, qCnt, eraCnt }
}

async function main() {
  const petName = process.argv[2] || '雷兽'
  const pet = petByName[petName]
  let pass = 0, total = 0
  for (const [name, code] of Object.entries(ENEMIES)) {
    total++
    const enemy = slotsOf(code)
    const t0 = Date.now()
    // 第1级：低门槛池
    const low = runGen(enemy, pet, false)
    const lowSt = verify(low.slots, enemy)
    const lowComp = comp(low.slots, petName)
    console.log('[' + name + '/' + petName + '] 低门槛池: 胜率' + (lowSt.winRate * 100).toFixed(1) + '% 进化卡=' + lowComp.evo + ' syn=' + Math.round(low.job.synOfState(low.r.state)) + ' 时代Top=' + JSON.stringify(Object.entries(lowComp.eraCnt).sort((a, b) => b[1] - a[1]).slice(0, 3)))
    let final
    if (lowSt.winRate >= 0.5) {
      final = { tier: 'low', st: lowSt, comp: lowComp }
    } else {
      // 第2级：回退全形态
      const full = runGen(enemy, pet, true)
      const fullSt = verify(full.slots, enemy)
      final = { tier: 'full', st: fullSt, comp: comp(full.slots, petName) }
      console.log('[' + name + '/' + petName + '] 低门槛不足 → 回退顶级: 胜率' + (fullSt.winRate * 100).toFixed(1) + '%')
    }
    const dt = (Date.now() - t0) / 1000
    // 判定：低门槛成功时必须 0 进化卡且胜率≥50%；回退时如实报（不强求≥50%）
    const ok = final.tier === 'low'
      ? (final.st.winRate >= 0.5 && final.comp.evo === 0)
      : (dt < 20)
    if (ok) pass++
    console.log('  → 采用 ' + (final.tier === 'low' ? '低门槛✅' : '顶级形态') + ' 胜率' + (final.st.winRate * 100).toFixed(1) + '% (' + dt.toFixed(1) + 's) ' + (ok ? '✅' : '❌'))
  }
  console.log('\n通过 ' + pass + '/' + total)
  if (pass < total) process.exit(1)
}
main().catch((e) => { console.error(e); process.exit(1) })
