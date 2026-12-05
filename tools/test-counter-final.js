// 完整复现：镜像净差 + 搜索器能否找到战胜敌方（帝江）的阵容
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode}', LP)
const L = m.exports
const opt = require(path.join(ROOT, 'xiaobing-data/utils/lineupOptimizer.js'))

const CODE = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmObvLpA_qV3'
const d = L.formationCode.decode(CODE)
const mid = (r) => Math.round((r.min + r.max) / 2)
const PET_MIN = L.formationCode.PET_MIN
const slotsOf = (dec, petOverride) => {
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) {
      const p = petOverride || L.petsData.filter((x) => x.id === e.heroId)[0]
      slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) })
    } else {
      slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(L.heroesMap[e.heroId]) })
    }
  })
  return slots
}
const LV = 110
const yj = L.petsData.filter((p) => p.name === '九婴')[0]
const enemySlots = slotsOf(d) // 帝江 @1号位
const oursMirror = slotsOf(d, yj) // 同阵容换九婴
const rM = L.calcAll({ ours: { slots: oursMirror }, enemy: { slots: enemySlots } }, LV, LV)
console.log('== 镜像静态净差 ==  我方', mid(rM.ours.total), '敌方', mid(rM.enemy.total), '净差', mid(rM.ours.total) - mid(rM.enemy.total))

const job = opt.createJob({
  calcAll: (model) => L.calcAll(model, LV, LV),
  makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
  heroesMap: L.heroesMap, enemySlots: enemySlots,
  pet: yj, pets: [yj], maxEvals: 1200, maxPasses: 2,
  // 本脚本测「镜像基准」（允许照抄敌方），保留旧语义；页面克制生成默认排除敌方英雄
  excludeEnemyHeroes: false,
})
console.log('敌方三排：', job.enemyRows.map((x) => x.label + '=' + x.v).join(' '), '→ 重点排', job.focusRow)
const t0 = Date.now()
let r
do { r = job.step(200) } while (!r.done && Date.now() - t0 < 90000)
const st = job.toSlots(r.state)
console.log('搜索完成：', Date.now() - t0, 'ms 评估', job.stats.evals, '截断', job.isTruncated())
;['back', 'mid', 'front'].forEach((row) => {
  const base = row === 'back' ? 0 : row === 'mid' ? 6 : 12
  const cells = []
  for (let i = 0; i < 6; i++) cells.push(st[base + i].unit ? st[base + i].unit.name : '空')
  console.log('  ' + row + ' ' + cells.join(' | '))
})
const best = L.calcAll({ ours: { slots: st }, enemy: { slots: enemySlots } }, LV, LV)
console.log('搜索器最优净差', mid(best.ours.total) - mid(best.enemy.total), '（我方', mid(best.ours.total), 'vs 敌方', mid(best.enemy.total) + '）')
const bd = best.ours.detail || {}
console.log('我方羁绊', (bd.fetters || []).length, '条 | petLabels', (bd.petLabels || []).length, '条 | eraBuffs', (bd.eraBuffs || []).length, '条')
