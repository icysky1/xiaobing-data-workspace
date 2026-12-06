// 精确验证神兽战力公式（客户端源码定案）：
//   神兽f = [ C + petInherit‰ × Σ(同排英雄 base×(1+pf) — 羁绊后、阵营前) ] × pfm（阵营乘算）
//   神兽i 同理（智力用 inheritI 与英雄 pi/pim）
// 解出每场的 C（自身基础），若跨场恒定 → 模型成立
const fs = require('fs')
const path = require('path')
const Module = require('module')

const ROOT = process.cwd()
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm

const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports

const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
const PET_MIN = L.formationCode.PET_MIN
const ROW_OF = (n) => (n % 3 === 1) ? 'front' : (n % 3 === 2) ? 'mid' : 'back'
// 模拟器 row → 游戏号位集合
const rowSlots = { front: [1, 4, 7, 10, 13, 16], mid: [2, 5, 8, 11, 14, 17], back: [3, 6, 9, 12, 15, 18] }

function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup).forEach(k => {
    const hid = lineup[k]; if (!hid) return
    const idx = noToIdx[+k]
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } }
  })
  return s
}

const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_truth.json'), 'utf8'))
const sims = 12
const accum = {} // key: frame+side+pet → {cF:[], cI:[]}

for (const t of truth) {
  const sides = L.buildBattleSides(slotsOf(t.attack.lineup), slotsOf(t.defense.lineup), 110, 110, 0, 0)
  for (const [sideKey, res, lu] of [['攻', sides.res.ours, t.attack], ['守', sides.res.enemy, t.defense]]) {
    const luBySlot = lu.bySlot
    const petNo = Object.keys(luBySlot).find(k => luBySlot[k].heroId >= PET_MIN)
    if (!petNo) continue
    const petRow = ROW_OF(+petNo)
    const petIdx = noToIdx[+petNo]
    const petU = res.units[petIdx]
    if (!petU || petU.kind !== 'pet') { console.log('!! 找不到神兽unit', t.frame, sideKey, petIdx); continue }
    const petPfm = petU.pfm === undefined ? 1 : petU.pfm
    const petPim = petU.pim === undefined ? 1 : petU.pim
    // 同排英雄的羁绊后、阵营前值：base 中值 × (1+pf)
    let baseF = 0, baseI = 0
    for (const no of rowSlots[petRow]) {
      const u = res.units[noToIdx[no]]
      if (!u || u.kind === 'pet') continue
      baseF += ((u.baseFmin + u.baseFmax) / 2) * (1 + (u.pf || 0))
      baseI += ((u.baseImin + u.baseImax) / 2) * (1 + (u.pi || 0))
    }
    const inheritF = (petU.inheritF || 0) / 100
    const inheritI = (petU.inheritI || 0) / 100
    // 真值兽值
    const tvF = luBySlot[petNo].force, tvI = luBySlot[petNo].iQ
    // 解 C: tvF = (C + inheritF*baseF) * petPfm → C = tvF/petPfm - inheritF*baseF
    const cF = tvF / petPfm - inheritF * baseF
    const cI = tvI / petPim - inheritI * baseI
    const key = t.frame + sideKey
    ;(accum[key] = accum[key] || { frame: t.frame, side: sideKey, petRow, petId: luBySlot[petNo].heroId, cF: [], cI: [], pfm: petPfm, pim: petPim, baseF, baseI, n: 0 })
    accum[key].cF.push(cF); accum[key].cI.push(cI); accum[key].n++
  }
}

// buildBattleSides 是静态的（无随机），每个 key 只有一个解 → 多跑 sims 没意义，直接输出
const avg = a => a.reduce((x, y) => x + y, 0) / a.length
console.log('frame | 方 | 排 | 兽 | pfm | pim | 继承基数Σ(羁绊后,阵营前) f/i | 解出C_f | C_i')
const allCF = [], allCI = [], byPet = {}
for (const k of Object.keys(accum)) {
  const a = accum[k]
  const cF = avg(a.cF), cI = avg(a.cI)
  allCF.push(cF); allCI.push(cI)
  const pb = byPet[a.petId] = byPet[a.petId] || { f: [], i: [] }
  pb.f.push(cF); pb.i.push(cI)
  console.log(`frame${a.frame} ${a.side} ${a.petRow} ${a.petId} | pfm=${a.pfm.toFixed(3)} pim=${a.pim.toFixed(3)} | 基数f=${a.baseF.toFixed(0)} i=${a.baseI.toFixed(0)} | C_f=${cF.toFixed(1)} C_i=${cI.toFixed(1)}`)
}
console.log('\n总体: C_f 均值=' + avg(allCF).toFixed(1) + ' (min ' + Math.min(...allCF).toFixed(0) + ' max ' + Math.max(...allCF).toFixed(0) + ')')
console.log('      C_i 均值=' + avg(allCI).toFixed(1) + ' (min ' + Math.min(...allCI).toFixed(0) + ' max ' + Math.max(...allCI).toFixed(0) + ')')
for (const [id, pb] of Object.entries(byPet)) {
  console.log(`神兽${id}: C_f=${avg(pb.f).toFixed(1)}±${Math.max(...pb.f) - avg(pb.f) > 0 ? (Math.max(...pb.f) - Math.min(...pb.f)).toFixed(0) : 0}  C_i=${avg(pb.i).toFixed(1)}  (样本n=${pb.f.length})`)
}
