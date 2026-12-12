// 最终战力「分布区间」对账：模拟器 200 次(roll=0.05)的最终三排分布 vs 单场真值落点
// 目标：验证模拟区间能否包住真值，有无系统性放大/缩小（比值应集中在 1 附近）
// 等级沿用 compare-newrecords.js 反解结果（newrecords_compare.json）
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
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } }
  })
  return s
}

const N = +(process.argv[2] || 200)
const rs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/replay_battles.json'), 'utf8'))
const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/newrecords_compare.json'), 'utf8'))
const lvOf = {}; cmp.forEach(x => { lvOf[x.frame] = { lvA: x.lvA, lvD: x.lvD } })

const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))] }
const seen = new Set([1490]) // 同 reportId 重复，去重
const rows = []
const ratioCenter = [], ratioMin = [], ratioMax = []
let inP5P95 = 0, inP25P75 = 0, totalSides = 0

console.log('='.repeat(112))
console.log(`最终战力分布对账  模拟器 ${N} 次(roll=0.05) vs 单场真值   [总战力=三排和]  比值=模拟中位/真值`)
console.log('='.repeat(112))

for (const r of rs) {
  if (seen.has(r._frame)) continue
  const lv = lvOf[r._frame] || { lvA: 1, lvD: 1 }
  const oSlots = slotsOf(r.attacker.lineup || {}), eSlots = slotsOf(r.defender.lineup || {})
  const sides = L.buildBattleSides(oSlots, eSlots, lv.lvA, lv.lvD, 0, 0)
  const simA = [], simD = []
  for (let i = 0; i < N; i++) {
    const res = battle.runOnce(sides.ours, sides.enemy, { roll: 0.05, noise: 0 })
    simA.push(res.ours.total); simD.push(res.enemy.total)
  }
  const truthA = (r.attackFlow.finalPower || []).reduce((a, b) => a + b, 0)
  const truthD = (r.defenseFlow.finalPower || []).reduce((a, b) => a + b, 0)

  for (const [label, sim, truth] of [['攻', simA, truthA], ['守', simD, truthD]]) {
    if (truth <= 0) continue
    const p5 = q(sim, .05), p25 = q(sim, .25), p50 = q(sim, .5), p75 = q(sim, .75), p95 = q(sim, .95)
    const lo = Math.min(...sim), hi = Math.max(...sim)
    const ratio = p50 / truth
    totalSides++
    ratioCenter.push(ratio); ratioMin.push(lo / truth); ratioMax.push(hi / truth)
    if (truth >= p5 && truth <= p95) inP5P95++
    if (truth >= p25 && truth <= p75) inP25P75++
    const cover = (truth >= p5 && truth <= p95) ? '内' : (truth < p5 ? '低' : '高')
    console.log(`f${String(r._frame).padEnd(5)} ${label} 真值=${String(Math.round(truth)).padStart(6)}  模拟[min/p5/p25/中位/p75/p95/max]=${[lo, p5, p25, p50, p75, p95, hi].map(x => Math.round(x)).join('/')}  比值中位=${ratio.toFixed(2)}  区间=${cover}`)
    rows.push({ frame: r._frame, side: label, truth, lo, p5, p25, p50, p75, p95, hi, ratio, cover })
  }
}

const avg = a => a.reduce((x, y) => x + y, 0) / a.length
const med = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1] }
console.log('\n' + '='.repeat(112))
console.log(`【区间覆盖】真值落在模拟 p5~p95 内: ${inP5P95}/${totalSides} (${(inP5P95 / totalSides * 100).toFixed(0)}%)   落在 p25~p75 内: ${inP25P75}/${totalSides} (${(inP25P75 / totalSides * 100).toFixed(0)}%)`)
console.log(`【模拟中位/真值 比值】平均 ${avg(ratioCenter).toFixed(2)}  中位 ${med(ratioCenter).toFixed(2)}  min ${Math.min(...ratioCenter).toFixed(2)}  max ${Math.max(...ratioCenter).toFixed(2)}`)
console.log(`【模拟区间下界/真值】中位 ${med(ratioMin).toFixed(2)}   【区间上界/真值】中位 ${med(ratioMax).toFixed(2)}`)

console.log('\n【偏离最大的场次（比值中位）】')
for (const x of [...rows].sort((a, b) => Math.abs(b.ratio - 1) - Math.abs(a.ratio - 1)).slice(0, 8)) {
  console.log(`  f${x.frame} ${x.side} 比值=${x.ratio.toFixed(2)} 真值=${Math.round(x.truth)} 模拟中位=${Math.round(x.p50)} 区间[${Math.round(x.lo)}~${Math.round(x.hi)}] ${x.cover}`)
}

fs.writeFileSync(path.join(ROOT, 'tools/captures/final_range_compare.json'), JSON.stringify(rows, null, 2))
console.log('\n已导出 tools/captures/final_range_compare.json')
