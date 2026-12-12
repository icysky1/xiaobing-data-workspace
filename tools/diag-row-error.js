// 逐场逐排带符号误差诊断：roll=0 单次，定位系统性偏差在哪场/哪排
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const CAP = path.join(__dirname, 'captures')
const file = process.argv[2] || 'replay_battles_1210b.json'
const data = JSON.parse(fs.readFileSync(path.join(CAP, file), 'utf8'))
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
function slotsOf(lineup) {
  const ss = L.makeSlots()
  Object.keys(lineup).forEach(k => {
    const n = +k, h = lineup[k]; if (!h) return
    const idx = noToIdx[n]; if (idx === undefined) return
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) } }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) } }
  })
  return ss
}
const N = +(process.env.N || 1)
const rows = []
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.attacker || !r.attacker.lineup) continue
  const bs = L.buildBattleSides(slotsOf(r.attacker.lineup), slotsOf(r.defender.lineup), 110, 110, 0, 0)
  const pA = SIM.prepare(bs.ours), pB = SIM.prepare(bs.enemy)
  let sa = [0, 0, 0], sd = [0, 0, 0]
  let schemeA = 0
  for (let k = 0; k < N; k++) {
    const res = SIM.runOnce(pA, pB, { roll: 0, solo: true })
    sa[0] += res.ours.front; sa[1] += res.ours.mid; sa[2] += res.ours.back
    sd[0] += res.enemy.front; sd[1] += res.enemy.mid; sd[2] += res.enemy.back
  }
  sa = sa.map(x => x / N); sd = sd.map(x => x / N)
  const tf = r.attackFlow.finalPower, df = r.defenseFlow.finalPower
  const eA = sa.map((x, i) => (x - tf[i]) / tf[i] * 100)
  rows.push({ frame: r._frame, tA: tf, sA: sa, eA, schemeA })
}
const fmt = x => Math.round(x)
console.log('文件', file, '场数', rows.length, ' N=', N)
console.log('逐排带符号误差 (模拟-真值)/真值  %.  FR=前排 MD=中排 BK=后排')
console.log('='.repeat(100))
console.log('frame  真值前/中/后        模拟前/中/后        误差前/中/后')
for (const x of rows) {
  console.log('f' + String(x.frame).padEnd(5),
    (x.tA.map(fmt).join('/')).padEnd(16),
    (x.sA.map(fmt).join('/')).padEnd(16),
    x.eA.map(e => (e >= 0 ? '+' : '') + e.toFixed(1) + '%').join('/'))
}
// 误差统计
for (let i = 0; i < 3; i++) {
  const name = ['前', '中', '后'][i]
  const es = rows.map(x => x.eA[i]).sort((a, b) => Math.abs(a) - Math.abs(b))
  const abs = es.map(Math.abs)
  const avg = abs.reduce((a, b) => a + b, 0) / abs.length
  const bias = rows.reduce((a, x) => a + x.eA[i], 0) / rows.length
  console.log(`\n【${name}排】平均绝对${avg.toFixed(1)}%  系统偏置${bias >= 0 ? '+' : ''}${bias.toFixed(1)}%  |误差|中位${abs[abs.length >> 1].toFixed(1)}% 最大${abs[abs.length - 1].toFixed(1)}%`)
  const worst = [...rows].sort((a, b) => Math.abs(b.eA[i]) - Math.abs(a.eA[i])).slice(0, 6)
  console.log('  误差最大场:', worst.map(x => 'f' + x.frame + '(' + (x.eA[i] >= 0 ? '+' : '') + x.eA[i].toFixed(0) + '%)').join(' '))
}
