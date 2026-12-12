// 逐场对照：roll=0 下「含单挑」与「不含单挑」的模拟前排，谁更接近真值
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' } }; global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports, SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_battles_1210b.json'), 'utf8'))
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
function slots(lineup) { const ss = L.makeSlots(); Object.keys(lineup).forEach(k => { const n = +k, h = lineup[k]; if (!h) return; const idx = noToIdx[n]; if (idx === undefined) return; if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) } } else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) } } }); return ss }
const N = +(process.env.N || 20)
let soloBetter = 0, noBetter = 0, tie = 0, eS = 0, eN = 0, n = 0
const rows = []
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.defender || !r.defender.lineup) continue
  const truth = r.attackFlow.finalPower[0]
  const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
  const pA = SIM.prepare(bs.ours), pB = SIM.prepare(bs.enemy)
  const avg = (solo) => { let s = 0; for (let i = 0; i < N; i++) s += SIM.runOnce(pA, pB, { roll: 0, solo }).ours.front; return s / N }
  const fsolo = avg(true), fno = avg(false)
  const es = Math.abs(fsolo / truth - 1), en = Math.abs(fno / truth - 1)
  eS += es; eN += en; n++
  if (es < en - 0.005) soloBetter++; else if (en < es - 0.005) noBetter++; else tie++
  rows.push({ f: r._frame, truth: Math.round(truth), solo: Math.round(fsolo), no: Math.round(fno), es: (es * 100).toFixed(1), en: (en * 100).toFixed(1) })
}
console.log('场次', n, '含单挑更接近', soloBetter, '不含更接近', noBetter, '持平', tie)
console.log('平均绝对误差 含单挑', (eS / n * 100).toFixed(1) + '%', ' 不含单挑', (eN / n * 100).toFixed(1) + '%')
rows.forEach(x => console.log('f' + String(x.f).padEnd(4) + ' 真' + String(x.truth).padEnd(6) + ' 含' + String(x.solo).padEnd(6) + '(' + x.es + '%)' + ' 不含' + String(x.no).padEnd(6) + '(' + x.en + '%)'))
