// 推断单挑参与者：前排最高 vs 全阵最高，谁更能解释真值前排削减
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
for (const f of [75, 86, 98, 110, 155, 175, 203, 331, 361, 423, 437]) {
  const r = data.filter(x => x._frame === f)[0]; if (!r) continue
  const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
  const pA = SIM.prepare(bs.ours), pB = SIM.prepare(bs.enemy)
  let out = null
  SIM.runOnce(pA, pB, { roll: 0, skipScheme: true, onPreScheme: (A, B) => {
    const pick = (S) => {
      const all = S.units.slice().sort((x, y) => SIM.curForce(y) - SIM.curForce(x))
      const front = S.units.filter(u => u.row === 'front').sort((x, y) => SIM.curForce(y) - SIM.curForce(x))
      return { all: all[0] && { n: all[0].name, r: all[0].row, f: Math.round(SIM.curForce(all[0])) }, front: front[0] && { n: front[0].name, r: front[0].row, f: Math.round(SIM.curForce(front[0])) } }
    }
    out = { a: pick(A), d: pick(B) }
  } })
  const j = out
  console.log('f' + String(f).padEnd(4), '真前', String(Math.round(r.attackFlow.finalPower[0])).padEnd(5) + '/' + String(Math.round(r.defenseFlow.finalPower[0])).padEnd(5),
    '| 前排最高 攻', (j.a.front ? j.a.front.n + ':' + j.a.front.f : '-').padEnd(14), '守', (j.d.front ? j.d.front.n + ':' + j.d.front.f : '-').padEnd(14),
    '| 全阵最高 攻', (j.a.all ? j.a.all.n + '@' + j.a.all.r + ':' + j.a.all.f : '-').padEnd(18), '守', (j.d.all ? j.d.all.n + '@' + j.d.all.r + ':' + j.d.all.f : '-'))
}
