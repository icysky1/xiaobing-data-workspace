// 验证本轮神兽技能量化修复：雷兽（中排人数公式）/ 乘黄·马交（武智之和最高N名）/ 水灵（【】多技能名）/ 穷奇（军师技削弱+单挑概率）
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,petAll,formationCode,buildBattleSides,petSkillTiers,parseDesc}', LP)
const L = m.exports

const mid = (r) => Math.round((r.min + r.max) / 2)
const pet = (n) => L.petAll.filter((p) => p.name === n)[0]
const LV = 110

// 敌方阵：拿一个真实感阵型——手动摆 3 前 3 中 3 后 + 换待测神兽
const CODE = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmObvLpA_qV3'
const dec = L.formationCode.decode(CODE)
const PET_MIN = L.formationCode.PET_MIN
const slotsOf = (petP) => {
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) {
      slots[idx] = Object.assign({}, slots[idx], { unit: petP ? L.petCard(petP) : null })
    } else {
      slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(L.heroesMap[e.heroId]) })
    }
  })
  return slots
}
const enemyNoPet = slotsOf(null)
const model = (oursPet, enemyPet) => ({
  ours: { slots: slotsOf(oursPet) },
  enemy: { slots: enemyPet ? slotsOf(enemyPet) : enemyNoPet },
})

function report(label, oursPet, enemyPet) {
  const r = L.calcAll(model(oursPet, enemyPet), LV, LV)
  const od = r.ours.detail, ed = r.enemy.detail
  console.log('---- ' + label + ' ----')
  console.log('  我方', mid(r.ours.total), '敌方', mid(r.enemy.total), '净差', mid(r.ours.total) - mid(r.enemy.total))
  console.log('  我方petLabels:', (od.petLabels || []).join(' / ') || '(无)')
  console.log('  敌方petLabels:', (ed.petLabels || []).join(' / ') || '(无)')
  console.log('  我方unq:', (od.unq || []).join(' / ') || '(无)')
  console.log('  敌方unq:', (ed.unq || []).join(' / ') || '(无)')
  console.log('  我方军师技:', od.scheme ? ('Lv' + od.scheme.lv + ' ' + od.scheme.name + ' ' + od.scheme.desc + ' addPct=' + od.scheme.addPct) : '(无)')
  console.log('  敌方军师技:', ed.scheme ? ('Lv' + ed.scheme.lv + ' ' + ed.scheme.name + ' ' + ed.scheme.desc + ' addPct=' + ed.scheme.addPct) : '(无)')
  return r
}

// 基线：双方都无兽
report('基线（双方无兽）', null, null)
// 雷兽：中排满 6 人 → 我军全体 +30%，敌军全体 -30%（雷泽/天雷降世顶档 5×6）
report('我方雷兽 vs 无兽（中排6人→±30%）', pet('雷兽'), null)
// 乘黄：中排武智之和最高 1 名 +60%
report('我方乘黄 vs 无兽（中排最强1名+60%）', pet('乘黄'), null)
// 马交：中排最强 2 名 +60%
report('我方马交 vs 无兽（中排最强2名+60%）', pet('马交'), null)
// 水灵：拥有【神算/鬼谋/谋定】技能的英雄智力+35%
report('我方水灵 vs 无兽（神算系智力+35%）', pet('水灵'), null)
// 穷奇：敌方军师技效果-10% → 敌方军师技 addPct 应为 -10；单挑概率推演阶段验证
report('我方穷奇 vs 无兽（敌军师技-10%）', pet('穷奇'), null)

// 穷奇推演：soloRate 应约 75%（0.5+0.25）
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
function simSoloRate(oursPet, enemyPet, n) {
  const sides = L.buildBattleSides(slotsOf(oursPet), enemyPet ? slotsOf(enemyPet) : enemyNoPet, LV, LV, 0, 0)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: n, opt: {} })
  let r
  do { r = job.step(500) } while (!r.done)
  return r.stats
}
const st0 = simSoloRate(null, null, 4000)
const stQ = simSoloRate(pet('穷奇'), null, 4000)
console.log('---- 单挑概率验证 ----')
console.log('  无兽 soloRate', st0.soloRate, ' | 我方穷奇 soloRate', stQ.soloRate, '（期望 ≈0.75）')

// 镜像回归：九婴 vs 帝江（上一轮修复场景不劣化）
const yj = L.petsData.filter((p) => p.name === '九婴')[0]
const dj = L.petsData.filter((p) => p.name === '帝江')[0]
const rM = L.calcAll(model(yj, dj), LV, LV)
console.log('---- 回归：我九婴 vs 敌帝江镜像 ----')
console.log('  净差', mid(rM.ours.total) - mid(rM.enemy.total), '（上轮修复后 ≈+5562）')
