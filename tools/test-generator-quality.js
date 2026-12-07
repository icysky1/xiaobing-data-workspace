// 克制阵容生成质量回归（2026-12-08 用户定案口径）：
//   ① 全形态池单次搜索（进化英雄可用，配合羁绊/阵营更强）——弱敌必须能搜到 ≥50% 胜率阵容
//   ② 同基础英雄不得同阵（游戏规则：拥有进化形态后基础形态消失；
//      赛博·蚩尤与蚩尤同时出现是用户实测报的 bug）——4 前缀归一检测重复数必须 = 0
//   ③ 生成不卡（<10s）、兽不被换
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
  UAU弱敌: 'Z3_f_UAUGyGkAeEGEIO4GwPuOSO0RCGqQmQAG7vLqgCsoE',
  帝江镜像: 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmObvLpA_qV3',
}
const EVO_RE = opt.EVO_RE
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

async function main() {
  const petName = process.argv[2] || '雷兽'
  const pet = petByName[petName]
  let pass = 0, total = 0
  for (const [name, code] of Object.entries(ENEMIES)) {
    total++
    const enemy = slotsOf(code)
    const t0 = Date.now()
    const job = opt.createJob({
      calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
      heroesMap: L.heroesMap, enemySlots: enemy, pet: pet, pets: [pet],
      bannedNames: [], dynEval: makeDynEval(enemy), allowEvolution: true, maxEvals: 600, maxPasses: 2,
    })
    let r; do { r = job.step(300) } while (!r.done)
    const slots = job.toSlots(r.state)
    const st = verify(slots, enemy)
    const dt = (Date.now() - t0) / 1000
    // 同基础英雄重复检测（4 前缀归一）
    const seen = {}
    let dup = 0
    for (let i = 0; i < 18; i++) {
      const u = slots[i] && slots[i].unit
      if (!u || u.kind === 'pet') continue
      const bn = u.name.replace(EVO_RE, '')
      if (seen[bn]) dup++
      seen[bn] = 1
    }
    const petOK = r.pet && r.pet.name === petName
    // 胜率门槛只对强兽（雷兽）成立：胜率随用户所选兽本身强弱，生成器不换兽（2026-12-06 定案）
    const needWin = petName === '雷兽'
    const ok = dup === 0 && petOK && dt < 10 && (!needWin || st.winRate >= 0.5)
    if (ok) pass++
    const syn = Math.round(job.synOfState(r.state))
    console.log('[' + name + '/' + petName + '] 胜率' + (st.winRate * 100).toFixed(1) + '% syn=' + syn + ' 重复=' + dup + ' 兽=' + (r.pet ? r.pet.name : '?') + ' (' + dt.toFixed(1) + 's) ' + (ok ? '✅' : '❌ ' + [dup > 0 ? '重复' : '', !petOK ? '换兽' : '', dt >= 10 ? '慢' : '', (needWin && st.winRate < 0.5) ? '弱敌未胜' : ''].filter(Boolean).join('/')))
  }
  console.log('\n通过 ' + pass + '/' + total)
  if (pass < total) process.exit(1)
}
main().catch((e) => { console.error(e); process.exit(1) })
