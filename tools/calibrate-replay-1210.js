// 第2步：用 6 场真实回放 lineup 重建 slots，跑 battleSim，逐场对比三排 finalPower 真值
// 号位映射用源码 withSlotNo（不手推）：游戏号位 n → slots.idx
// 口径与 test-real-battles.js 一致：英雄=1级基础区间，神兽按 petLv 档位，官阶=0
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
m._compile(
  fs.readFileSync(LP, 'utf8') +
  '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',
  LP
)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const PET_MIN = L.formationCode.PET_MIN
const PET_LV = Number(process.argv[2] || 110)
const SIMS = Number(process.argv[3] || 600)

// 游戏号位 → slots 索引（直接用源码 withSlotNo 建立，确保零误差）
const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })

function slotsFromLineup(lineup) {
  const slots = L.makeSlots()
  const missing = []
  const pets = []
  Object.keys(lineup).forEach((k) => {
    const n = Number(k)
    const heroId = lineup[k]
    if (!heroId) return
    const idx = noToIdx[n]
    if (idx === undefined) { missing.push('号位' + n); return }
    if (heroId >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === heroId)[0]
      if (p) { slots[idx] = { ...slots[idx], unit: L.petCard(p) }; pets.push(p.name + '@' + n) }
      else missing.push('神兽#' + heroId)
    } else {
      const h = L.heroesMap[heroId]
      if (h) slots[idx] = { ...slots[idx], unit: L.heroCard(h) }
      else missing.push('英雄#' + heroId)
    }
  })
  return { slots, missing, pets }
}

function sim(oursSlots, enemySlots) {
  const sides = L.buildBattleSides(oursSlots, enemySlots, PET_LV, PET_LV, 0, 0)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: SIMS, opt: {} })
  let r
  do { r = job.step(400) } while (!r.done)
  return r.stats
}

const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_truth_1210.json'), 'utf8'))
const ROWS = ['front', 'mid', 'back']
const ZH = { front: '前', mid: '中', back: '后' }
const fmt = (a) => a.map((x) => Math.round(x)).join('/')
const sgn = (x) => (x > 0 ? '+' : '') + Math.round(x)

const summary = { front: [], mid: [], back: [] }
const verdict = { ok: 0, total: 0 }

console.log('神兽等级 petLv=' + PET_LV + '  模拟次数=' + SIMS + '  号位映射=' + JSON.stringify(noToIdx))
console.log('='.repeat(96))
for (const t of truth) {
  const a = slotsFromLineup(t.attack.lineup)
  const d = slotsFromLineup(t.defense.lineup)
  const st = sim(a.slots, d.slots)
  const simA = ROWS.map((k) => st.ours[k])
  const simD = ROWS.map((k) => st.enemy[k])
  const trueA = t.attack.finalPower
  const trueD = t.defense.finalPower
  const diffA = simA.map((v, i) => v - trueA[i])
  const diffD = simD.map((v, i) => v - trueD[i])
  ROWS.forEach((k, i) => {
    summary[k].push(diffA[i]); summary[k].push(diffD[i])
  })
  const simWin = st.ours.total > st.enemy.total
  verdict.total++
  if (simWin === t.success) verdict.ok++

  console.log('frame' + t.frame + ' ' + t.time.slice(11, 19) + '  实战=' + (t.success ? '攻胜' : '守胜') + '  模拟=' + (simWin ? '攻胜' : '守胜') + (simWin === t.success ? ' ✓' : ' ✗'))
  console.log('  攻 模拟 ' + fmt(simA) + '  真值 ' + fmt(trueA) + '  差 ' + diffA.map(sgn).join('/') + '  神兽[' + a.pets.join(',') + ']')
  console.log('  守 模拟 ' + fmt(simD) + '  真值 ' + fmt(trueD) + '  差 ' + diffD.map(sgn).join('/') + '  神兽[' + d.pets.join(',') + ']')
  if (a.missing.length || d.missing.length) console.log('  ⚠ 缺失 攻[' + a.missing.join(',') + '] 守[' + d.missing.join(',') + ']')
  console.log('')
}

console.log('='.repeat(96))
console.log('三排偏差汇总（模拟 - 真值，30 样本 = 15场×2方）:')
for (const k of ROWS) {
  const arr = summary[k]
  const avg = arr.reduce((x, y) => x + y, 0) / arr.length
  const absAvg = arr.reduce((x, y) => x + Math.abs(y), 0) / arr.length
  console.log('  ' + ZH[k] + '排: 平均有符号 ' + sgn(avg) + '  平均绝对 ' + Math.round(absAvg) + '  范围 [' + Math.round(Math.min(...arr)) + ',' + Math.round(Math.max(...arr)) + ']')
}
console.log('胜负判定一致: ' + verdict.ok + '/' + verdict.total)
