// f75 蚩尤「武力最高2名+25%」落点：模拟器选了谁 vs 真值前排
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
const r = data.filter(x => x._frame === 75)[0]
const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
console.log('=== 我方号位/武力（模拟器单位）===')
bs.ours.units.forEach((u, i) => console.log(' idx' + i, 'no' + (u.slot || '?'), u.name, u.row, 'F', (u.baseFmin + u.baseFmax) / 2))
console.log('=== 含"武力最高"的技能报文 ===')
bs.ours.skills.forEach(sk => {
  if (!sk.tag || !/武力最高|最高/.test(sk.tag)) return
  console.log(' [', sk.kind, sk.phase, '] from', sk.from, 'tag', sk.tag, 'p', sk.p)
  console.log('   own', (sk.own || []).map(d => 't' + d.t + ':' + (d.apF || d.pf || d.df || '')).join(' '))
})
console.log('=== 真值前排 ===', Math.round(r.attackFlow.finalPower[0]), ' 号位武力Σ前排×1.5=', Math.round(([1,4,7,10,13,16].reduce((s,n)=>s+(r.attackFlow.preparePower[n-1]?r.attackFlow.preparePower[n-1].force:0),0))*1.5))
