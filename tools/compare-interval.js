// 核心对比：相同对阵的真值波动区间 vs 模拟器多次推演的数值区间
// 用 runOnce 逐场推演收集分布（不是 createJob 的均值），因为要对比「区间」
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
const NSIM = Number(process.argv[3] || 200)

const CAP = path.join(__dirname, 'captures')
function load(name) {
  const p = path.join(CAP, name)
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : []
}
const all = [...load('replay_truth.json'), ...load('replay_truth_1210b.json')]
function sig(lineup) {
  return Object.keys(lineup).filter(k => lineup[k]).sort((a, b) => +a - +b)
    .map(k => `${k}:${lineup[k]}`).join('|')
}
const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })
function slotsFromLineup(lineup) {
  const slots = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = Number(k), heroId = lineup[k]
    if (!heroId) return
    const idx = noToIdx[n]
    if (idx === undefined) return
    if (heroId >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === heroId)[0]
      if (p) slots[idx] = { ...slots[idx], unit: L.petCard(p) }
    } else {
      const h = L.heroesMap[heroId]
      if (h) slots[idx] = { ...slots[idx], unit: L.heroCard(h) }
    }
  })
  return slots
}

// 逐场推演，收集每场三排（不取均值）
function simulateDist(truth) {
  const a = slotsFromLineup(truth.attack.lineup)
  const d = slotsFromLineup(truth.defense.lineup)
  const sides = L.buildBattleSides(a, d, PET_LV, PET_LV, 0, 0)
  const rows = []
  for (let i = 0; i < NSIM; i++) {
    const r = battle.runOnce(sides.ours, sides.enemy, { solo: true })
    rows.push([r.ours.front, r.ours.mid, r.ours.back, r.enemy.front, r.enemy.mid, r.enemy.back])
  }
  return rows
}
const DIM = ['攻前', '攻中', '攻后', '守前', '守中', '守后']
const stat = (arr) => {
  const s = [...arr].sort((a, b) => a - b)
  const mean = arr.reduce((x, y) => x + y, 0) / arr.length
  return {
    min: s[0], max: s[s.length - 1], mean,
    p10: s[Math.floor(s.length * 0.1)], p90: s[Math.floor(s.length * 0.9)],
  }
}

// 按相同对阵分组
const groups = {}
for (const t of all) {
  const k = sig(t.attack.lineup) + ' ## ' + sig(t.defense.lineup)
  ;(groups[k] = groups[k] || []).push(t)
}
const repeat = Object.entries(groups).filter(([k, v]) => v.length >= 3)
console.log(`相同对阵组数(≥3场): ${repeat.length}  每组模拟${NSIM}场  petLv=${PET_LV}\n`)

const summaryRows = []
for (const [k, g] of repeat) {
  console.log('='.repeat(100))
  console.log(`组: ${g.map(t => '#'+t.frame).join(',')}  (${g.length}场真值)`)
  // 真值区间：每排取所有真值场
  const truthRows = g.map(t => [...t.attack.finalPower, ...t.defense.finalPower])
  const simRows = simulateDist(g[0])
  console.log('维度    真值[min~max  mean]        模拟[min~max  mean  p10~p90]     均值差(模-真)  区间重叠')
  for (let i = 0; i < 6; i++) {
    const tv = truthRows.map(r => r[i])
    const ts = stat(tv)
    const ss = stat(simRows.map(r => r[i]))
    const overlap = !(ss.max < ts.min || ss.min > ts.max) ? '√' : '✗'
    const meanDiff = ss.mean - ts.mean
    console.log(
      `${DIM[i]}   ${String(Math.round(ts.min)).padStart(6)}~${String(Math.round(ts.max)).padEnd(6)} ${String(Math.round(ts.mean)).padStart(6)}   ` +
      `${String(Math.round(ss.min)).padStart(6)}~${String(Math.round(ss.max)).padEnd(6)} ${String(Math.round(ss.mean)).padStart(6)}  ${String(Math.round(ss.p10)).padStart(5)}~${String(Math.round(ss.p90)).padEnd(5)}  ` +
      `${(meanDiff >= 0 ? '+' : '') + Math.round(meanDiff)}         ${overlap}`
    )
    summaryRows.push({ grp: g.map(t => t.frame).join(','), dim: DIM[i], truthMean: ts.mean, simMean: ss.mean, meanDiff, overlap })
  }
}

// 总体统计
console.log('\n' + '='.repeat(100))
console.log('=== 总体：各维度均值差(模拟-真值)的分布 ===')
for (let i = 0; i < 6; i++) {
  const arr = summaryRows.filter(r => r.dim === DIM[i])
  const diffs = arr.map(r => r.meanDiff)
  const ov = arr.filter(r => r.overlap === '√').length
  const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length
  console.log(`${DIM[i]}: 组数${arr.length} 平均均值差 ${(avg>=0?'+':'')+Math.round(avg)}  区间重叠 ${ov}/${arr.length}`)
}
