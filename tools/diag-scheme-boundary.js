// 档位边界诊断：对每场，抓模拟器「军师技前」后排智力比，与真值 skillId 档位对比，看不一致是否贴边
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
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_battles_1210b.json'), 'utf8'))
const LVMAP = { 190001: 1, 190002: 2, 190003: 3, 190004: 4, 190005: 5, 190006: 6, 190007: 7, 190008: 8 }
const BOUNDS = [1000, 833, 714, 526, 400, 333, 250, 200, 0] // lv1..8 边界
function ratioToLv(ratio) {
  if (ratio >= 1000) return 1
  for (let lv = 1; lv <= 8; lv++) if (ratio >= BOUNDS[lv] && ratio < BOUNDS[lv - 1]) return lv
  return 8
}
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
const N = 100
console.log('frame 真值档位  模拟ratio分布(min/med/max)  模拟档位(med)  命中率  贴边分析')
for (const r of data) {
  if (!r.attacker || !r.attacker.lineup || !r.attackFlow || !r.attackFlow.schemePower || !Object.keys(r.attackFlow.schemePower).length) continue
  const sp = r.attackFlow.schemePower
  const v0 = sp[Object.keys(sp)[0]]
  const sid = Array.isArray(v0) ? v0[0].skillId : v0.skillId
  const truthLv = LVMAP[sid]
  const bs = L.buildBattleSides(slotsOf(r.attacker.lineup), slotsOf(r.defender.lineup), 110, 110, 0, 0)
  const pA = SIM.prepare(bs.ours), pB = SIM.prepare(bs.enemy)
  const ratios = []
  for (let i = 0; i < N; i++) {
    SIM.runOnce(pA, pB, { roll: 0.05, onPreScheme: (A, B, backI) => {
      const lo = Math.min(backI.ours, backI.enemy), hi = Math.max(backI.ours, backI.enemy)
      ratios.push(hi > 0 ? Math.round(lo / hi * 1000) : 0)
    } })
  }
  ratios.sort((a, b) => a - b)
  const med = ratios[N >> 1], mn = ratios[0], mx = ratios[N - 1]
  const simLv = ratioToLv(med)
  const hit = ratios.filter(x => ratioToLv(x) === truthLv).length
  // 贴边：真值档位的两个边界
  const loB = BOUNDS[truthLv], hiB = BOUNDS[truthLv - 1]
  const distLo = Math.abs(med - loB), distHi = Math.abs(med - hiB)
  const near = Math.min(distLo, distHi) <= 30
  const mark = simLv === truthLv ? 'OK' : (near ? '贴边' : '错档')
  console.log('f' + String(r._frame).padEnd(5), 'L' + truthLv + '  ',
    (mn + '/' + med + '/' + mx).padEnd(18), 'L' + simLv + '     ',
    (hit + '/' + N).padEnd(7), mark + ' (边界' + loB + '~' + hiB + ', 距' + Math.min(distLo, distHi) + ')')
}
