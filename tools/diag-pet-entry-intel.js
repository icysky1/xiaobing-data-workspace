// 后排神兽：进场智力真值(回放 preparePower) vs 模拟 i0 / 结算值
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
const L = m.exports, SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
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
const frames = process.argv.slice(2).map(Number)
for (const r of data) {
  if (frames.length && frames.indexOf(r._frame) < 0) continue
  if (!r.attackFlow || !r.attackFlow.finalPower) continue
  const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
  for (const key of ['ours', 'enemy']) {
    const flow = key === 'ours' ? r.attackFlow : r.defenseFlow
    const prep = SIM.prepare(Object.assign({}, bs[key], { skills: bs[key].skills.filter((s) => s.phase !== 'scheme') }))
    const foe = SIM.prepare(Object.assign({}, bs[key === 'ours' ? 'enemy' : 'ours'], { skills: [] }))
    const acc = {}
    for (let i = 0; i < 8; i++) {
      SIM.runOnce(prep, foe, {
        skipScheme: true,
        onPreScheme: (A) => A.units.forEach((u) => {
          if (u.kind !== 'pet' || u.row !== 'back') return
          acc[u.slot] = acc[u.slot] || []
          acc[u.slot].push({ name: u.name, i0: u.i0, now: SIM.curIntel(u), base: u.baseImin, inh: u.inheritI })
        }),
      })
    }
    Object.keys(acc).forEach((slot) => {
      const a = acc[slot]
      const med = a.slice().sort((x, y) => x.now - y.now)[Math.floor(a.length / 2)]
      const idx = +slot - 1
      const tEntry = flow.preparePower[idx] ? Math.round(flow.preparePower[idx].iQ) : 0
      console.log('f' + String(r._frame).padEnd(5), key === 'ours' ? '攻' : '守', med.name.padEnd(4), 'slot' + slot,
        '真进场', String(tEntry).padStart(5), '模拟进场', String(Math.round(med.i0)).padStart(5),
        '(' + ((med.i0 / (tEntry || 1) - 1) * 100).toFixed(0) + '%)',
        '结算', String(Math.round(med.now)).padStart(5), '底数', String(Math.round(med.base)).padStart(5), 'inh', med.inh)
    })
  }
}
