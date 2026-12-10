// 诊断：列出某场某方，所有会改动「后排智力」的报文（apI/afI/di/amp）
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
const frame = +process.argv[2]
const which = process.argv[3] === 'enemy' ? 'enemy' : 'ours'
const r = data.filter((x) => x._frame === frame)[0]
const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
const side = bs[which]
const backs = side.units.map((u, i) => ({ u, i })).filter((x) => x.u.row === 'back')
console.log('后排单位', backs.map((x) => x.i + ':' + x.u.name + '@' + x.u.slot).join('  '))
console.log('(索引 t 即 units 数组下标；报文里的 t 用同一套下标)')
side.skills.forEach((sk) => {
  const sz = (list, tag) => {
    const arr = (list || []).filter((d) => backs.some((b) => b.i === d.t) && (d.apI || d.afI || d.di))
    arr.forEach((d) => console.log('   ' + tag + ' t' + d.t + ' ' + side.units[d.t].name + ' apI=' + (d.apI || 0) + ' afI=' + (d.afI || 0) + ' di=' + (d.di || 0)))
  }
  const has = (list) => (list || []).some((d) => backs.some((b) => b.i === d.t) && (d.apI || d.afI || d.di))
  if (!has(sk.own) && !has(sk.foe) && sk.kind !== 'amp') return
  console.log('--- [' + sk.kind + '/' + sk.phase + '] from=' + sk.from + ' ' + (sk.tag || '').slice(0, 46) + '  p=' + sk.p + (sk.amp ? ' amp=' + sk.amp + ' v=' + sk.v : ''))
  if (sk.hits) console.log('    hits=' + JSON.stringify(sk.hits))
  sz(sk.own, 'own'); sz(sk.foe, 'foe')
})
