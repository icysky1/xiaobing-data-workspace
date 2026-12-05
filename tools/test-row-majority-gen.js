// 验证：三排多数制下「总战力落后仍可 100% 胜」+ 优化器新目标（多数排数优先）
// 敌方：Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV
// 生成：Z3v__GQMRIOaOWQKOSPQPuQORmPMOcMwRyRCPTvLogLrEA
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cloudPath = path.join(__dirname, '..', 'xiaobing-data/utils/cloud.js')
const cm = new Module(cloudPath)
cm.filename = cloudPath; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cloudPath] = cm
const ROOT = path.join(__dirname, '..')
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t')
m.filename = LP
m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const opt = require(path.join(ROOT, 'xiaobing-data/utils/lineupOptimizer.js'))

const CODE_ENEMY = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV'
const CODE_GEN = 'Z3v__GQMRIOaOWQKOSPQPuQORmPMOcMwRyRCPTvLogLrEA'
const LV = 110
const PET_MIN = L.formationCode.PET_MIN

const slotsOf = (code, petOverride) => {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) {
      const p = petOverride || L.petsData.filter((x) => x.id === e.heroId)[0]
      if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) })
    } else {
      const h = L.heroesMap[e.heroId]
      if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) })
    }
  })
  return slots
}
const mid = (x) => Math.round((x.min + x.max) / 2)

// 1) 生成的阵容 vs 敌方：静态 + 推演
const eSlots = slotsOf(CODE_ENEMY)
const gSlots = slotsOf(CODE_GEN)
const st0 = L.calcAll({ ours: { slots: gSlots }, enemy: { slots: eSlots } }, LV, LV)
console.log('== 生成的阵容 vs 敌方（静态） ==')
console.log('  我方三排', mid(st0.ours.rows.front) + '/' + mid(st0.ours.rows.mid) + '/' + mid(st0.ours.rows.back),
  '敌方三排', mid(st0.enemy.rows.front) + '/' + mid(st0.enemy.rows.mid) + '/' + mid(st0.enemy.rows.back))
console.log('  总净差', mid(st0.ours.total) - mid(st0.enemy.total),
  '| 我方羁绊', (st0.ours.detail.fetters || []).length, '条')
;['front', 'mid', 'back'].forEach((k) => {
  const w = mid(st0.ours.rows[k]) > mid(st0.enemy.rows[k])
  console.log('  ' + k, w ? '✓' : '✗')
})

const sides = L.buildBattleSides(gSlots, eSlots, LV, LV, 0, 0)
const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 2000, opt: {} })
let r
do { r = job.step(300) } while (!r.done)
const st = r.stats
console.log('== 推演 ==  我方胜率', (st.winRate * 100).toFixed(1) + '%',
  '| 三排胜率 前', Math.round(st.rowWinRates.front * 100) + '%', '中', Math.round(st.rowWinRates.mid * 100) + '%', '后', Math.round(st.rowWinRates.back * 100) + '%')
console.log('  三排均值 我方', st.ours.front + '/' + st.ours.mid + '/' + st.ours.back, '敌方', st.enemy.front + '/' + st.enemy.mid + '/' + st.enemy.back)

// 2) 优化器新目标：对该敌方搜克制阵容（九婴）
const yj = L.petsData.filter((p) => p.name === '九婴')[0]
const j2 = opt.createJob({
  calcAll: (model) => L.calcAll(model, LV, LV),
  makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
  heroesMap: L.heroesMap, enemySlots: eSlots,
  pet: yj, pets: [yj], maxEvals: 1200, maxPasses: 2,
})
const t0 = Date.now()
let r2
do { r2 = j2.step(200) } while (!r2.done && Date.now() - t0 < 90000)
const st2 = j2.toSlots(r2.state)
const r3 = L.calcAll({ ours: { slots: st2 }, enemy: { slots: eSlots } }, LV, LV)
let rw = 0
;['front', 'mid', 'back'].forEach((k) => { if (mid(r3.ours.rows[k]) > mid(r3.enemy.rows[k])) rw++ })
console.log('== 优化器（三排多数优先） ==  评估', j2.stats.evals, '次，', Date.now() - t0, 'ms')
console.log('  三排', mid(r3.ours.rows.front) + '/' + mid(r3.ours.rows.mid) + '/' + mid(r3.ours.rows.back),
  'vs 敌方', mid(r3.enemy.rows.front) + '/' + mid(r3.enemy.rows.mid) + '/' + mid(r3.enemy.rows.back))
console.log('  三排多数', rw + ':' + (3 - rw), rw >= 2 ? '✅ 可战胜' : '⚠️ 落后', '| 总净差', mid(r3.ours.total) - mid(r3.enemy.total),
  '| 羁绊', (r3.ours.detail.fetters || []).length, '条')
