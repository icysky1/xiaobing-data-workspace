// 41 场回放回归：模拟器胜率/三排 vs 真值
//   truth: attackFlow.finalPower / defenseFlow.finalPower 三排和 → 真值胜负
//   模拟：buildBattleSides（含动态军师技）跑 N 场 → 攻方胜率
// 选项：SKIP_SCHEME=1 关闭军师技、STATIC_SCHEME=1 用旧的静态档位报文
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
const N = +(process.env.N || 40)
const PETLV = +(process.env.PETLV || 110)
const skip = !!process.env.SKIP_SCHEME
const OPT = {}
if (process.env.SOLO === '0') OPT.solo = false
if (process.env.ROLL !== undefined) OPT.roll = +process.env.ROLL
let n = 0, okWin = 0, errTotal = 0, eF = 0, eM = 0, eB = 0, lvN = 0, lvHit = 0, casterHit = 0
const LVMAP = { 190001: 1, 190002: 2, 190003: 3, 190004: 4, 190005: 5, 190006: 6, 190007: 7, 190008: 8 }
const lines = []
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.defender || !r.defender.lineup) continue
  const tf = r.attackFlow.finalPower, df = r.defenseFlow.finalPower
  const ta = tf[0] + tf[1] + tf[2], td = df[0] + df[1] + df[2]
  if (!ta || !td) continue
  const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), PETLV, PETLV, 0, 0)
  const pA = SIM.prepare(bs.ours), pB = SIM.prepare(bs.enemy)
  let win = 0, sumA = 0, sumD = 0, rowA = [0, 0, 0]
  let lvCnt = {}
  let casterOurs = 0, casterN = 0
  let truthLv = 0, truthCaster = ''
  ;[['attackFlow', 'ours'], ['defenseFlow', 'enemy']].forEach((it) => {
    const sp = r[it[0]].schemePower
    if (sp && Object.keys(sp).length) { truthLv = LVMAP[Object.values(sp)[0].skillId] || 0; truthCaster = it[1] }
  })
  for (let i = 0; i < N; i++) {
    const res = SIM.runOnce(pA, pB, Object.assign({ skipScheme: skip }, OPT))
    if (res.winner === 'ours') win++
    sumA += res.ours.total; sumD += res.enemy.total
    rowA[0] += res.ours.front; rowA[1] += res.ours.mid; rowA[2] += res.ours.back
    if (res.scheme) {
      lvCnt[res.scheme.lv] = (lvCnt[res.scheme.lv] || 0) + 1
      casterN++
      if (res.scheme.caster === 'ours') casterOurs++
    }
  }
  n++
  const pred = win / N > 0.5 ? 'ours' : 'enemy'
  const truthW = ta > td ? 'ours' : 'enemy'
  if (pred === truthW) okWin++
  const eA = Math.abs(sumA / N / ta - 1)
  errTotal += eA
  eF += Math.abs(rowA[0] / N / tf[0] - 1)
  eM += Math.abs(rowA[1] / N / tf[1] - 1)
  eB += Math.abs(rowA[2] / N / tf[2] - 1)
  if (truthLv && casterN) {
    lvN++
    let bestLv = 0, bestN = 0
    Object.keys(lvCnt).forEach((k) => { if (lvCnt[k] > bestN) { bestN = lvCnt[k]; bestLv = +k } })
    if (bestLv === truthLv) lvHit++
    const simCaster = casterOurs / casterN >= 0.5 ? 'ours' : 'enemy'
    if (simCaster === truthCaster) casterHit++
  }
  lines.push({ f: r._frame, truth: truthW === 'ours' ? '攻胜' : '守胜', pred: pred === 'ours' ? '攻胜' : '守胜', rate: (win / N * 100).toFixed(0) + '%', ta, td, simA: Math.round(sumA / N), simD: Math.round(sumD / N), err: (eA * 100).toFixed(1) + '%', lv: Object.entries(lvCnt).map(([k, v]) => 'L' + k + '×' + v).join(' ') })
}
console.log('场次', n, ' 胜负方向一致', okWin + '/' + n, ' 攻方三排和平均绝对误差', (errTotal / n * 100).toFixed(1) + '%',
  '| 逐排误差 前', (eF / n * 100).toFixed(1) + '% 中', (eM / n * 100).toFixed(1) + '% 后', (eB / n * 100).toFixed(1) + '%')
console.log('军师技档位(多数档一致) ' + lvHit + '/' + lvN + '  发动方一致 ' + casterHit + '/' + lvN)
lines.forEach((x) => console.log('f' + String(x.f).padEnd(5), x.truth, x.pred, ('胜率' + x.rate).padEnd(9), '真', x.ta + '/' + x.td, '模拟', x.simA + '/' + x.simD, '误', x.err.padStart(6), x.lv))
