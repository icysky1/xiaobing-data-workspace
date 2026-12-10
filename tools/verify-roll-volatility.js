// roll 波动校验：同一阵容组，模拟器三排和的波动幅度 vs 回放真值波动幅度
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_battles_1210b.json'), 'utf8'))
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })
function slots(lineup) {
  const ss = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = +k, h = lineup[k]
    if (!h) return
    const idx = noToIdx[n]; if (idx === undefined) return
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter((x) => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) } }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) } }
  })
  return ss
}
const groups = {}
data.forEach((r) => {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.attacker || !r.defender) return
  const k = JSON.stringify(r.attacker.lineup) + '|' + JSON.stringify(r.defender.lineup)
  ;(groups[k] = groups[k] || []).push(r)
})
const N = +(process.env.N || 120)
const OPT = {}
if (process.env.SOLO === '0') OPT.solo = false
if (process.env.ROLL !== undefined) OPT.roll = +process.env.ROLL
const spread = (a) => {
  const mn = Math.min.apply(null, a), mx = Math.max.apply(null, a), av = a.reduce((x, y) => x + y, 0) / a.length
  return { mn: Math.round(mn), mx: Math.round(mx), av: Math.round(av), pct: (mx - mn) / av * 100 }
}
let gi = 0
Object.keys(groups).forEach((k) => {
  const g = groups[k]
  if (g.length < 4) return
  gi++
  const r0 = g[0]
  const bs = L.buildBattleSides(slots(r0.attacker.lineup), slots(r0.defender.lineup), 110, 110, 0, 0)
  const pA = SIM.prepare(bs.ours), pB = SIM.prepare(bs.enemy)
  const sTot = [], sRow = [[], [], []]
  for (let i = 0; i < N; i++) {
    const res = SIM.runOnce(pA, pB, OPT)
    sTot.push(res.ours.total)
    sRow[0].push(res.ours.front); sRow[1].push(res.ours.mid); sRow[2].push(res.ours.back)
  }
  const tTot = g.map((r) => r.attackFlow.finalPower[0] + r.attackFlow.finalPower[1] + r.attackFlow.finalPower[2])
  const tRow = [0, 1, 2].map((i) => g.map((r) => r.attackFlow.finalPower[i]))
  const st = spread(tTot), ss = spread(sTot)
  console.log('组' + gi + ' n=' + g.length + ' 攻方三排和  真值 ' + st.mn + '~' + st.mx + ' (' + st.pct.toFixed(1) + '%)  模拟 ' + ss.mn + '~' + ss.mx + ' (' + ss.pct.toFixed(1) + '%)')
  ;[0, 1, 2].forEach((i) => {
    const a = spread(tRow[i]), b = spread(sRow[i])
    console.log('    ' + ['前', '中', '后'][i] + ' 真值 ' + a.pct.toFixed(1) + '%  模拟 ' + b.pct.toFixed(1) + '%')
  })
})
