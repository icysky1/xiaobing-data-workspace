// 临时实验：禁用被动阶段的 updatePets，看神兽进场态是否对齐真值（内存替换，不改磁盘源码）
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
// 内存替换 battleSim: 被动阶段的 fire 不触发 updatePets
let src = fs.readFileSync(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'), 'utf8')
// 方案A: 让被动 fire 用原始 fireRaw，不经 fire（跳过 updatePets）
const A = src.replace(
  /for \(let i = 0; i < pA\.passives\.length; i\+\+\) fire\(pA\.passives\[i\]\.sk, A, B, tally\)\n  for \(let i = 0; i < pB\.passives\.length; i\+\+\) fire\(pB\.passives\[i\]\.sk, B, A, tally\)/,
  `for (let i = 0; i < pA.passives.length; i++) fireRaw(pA.passives[i].sk, A, B, tally, null)\n  for (let i = 0; i < pB.passives.length; i++) fireRaw(pB.passives[i].sk, B, A, tally, null)`
)
if (A === src) { console.log('替换失败'); process.exit(1) }
const bm = new Module('bs'); bm.filename = 'bs'; bm.paths = Module._nodeModulePaths(path.join(ROOT, 'xiaobing-data/utils'))
bm._compile(A, 'battleSim.js')
const SIM = bm.exports
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_battles_1210b.json'), 'utf8'))
const byFrame = {}; data.forEach(r => byFrame[r._frame] = r)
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
console.log('实验：禁用被动阶段updatePets，神兽进场态(f0) vs 真值preparePower')
console.log('frame 神兽    排   模拟f0/i0   真值F/I    误差F/I')
for (const f of [47, 55, 65, 75, 121, 155, 167, 331, 351]) {
  const r = byFrame[f]; if (!r || !r.attackFlow) continue
  const bs = L.buildBattleSides(slotsOf(r.attacker.lineup), slotsOf(r.defender.lineup), 110, 110, 0, 0)
  const res = SIM.runOnce(bs.ours, bs.enemy, { debug: 1, roll: 0, solo: false, instant: false })
  const petSlot = Object.entries(r.attacker.lineup).find(([n, h]) => h >= L.formationCode.PET_MIN)
  if (!petSlot) continue
  const u = res.units.ours.find(x => x.slot === +petSlot[0])
  const tp = r.attackFlow.preparePower[+petSlot[0] - 1]
  const ef = (u.f0 - tp.force) / tp.force * 100, ei = (u.i0 - tp.iQ) / tp.iQ * 100
  console.log('f' + String(f).padEnd(4), String(u.name).padEnd(7), u.row.slice(0, 2).padEnd(3),
    (u.f0 + '/' + u.i0).padEnd(11), (tp.force.toFixed(0) + '/' + tp.iQ.toFixed(0)).padEnd(10),
    (ef >= 0 ? '+' : '') + ef.toFixed(0) + '%/' + (ei >= 0 ? '+' : '') + ei.toFixed(0) + '%')
}
