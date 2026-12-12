// 神兽自身基础公式回归（2026-12-11 定案）
// 真值：tools/captures/replay_battles.json 中 16:5x 的 5 场纯兽众生平等战斗
// 口径：自身基础 = 图鉴 fp/sp 最大值 × (1 + petLevel[等级].addAttribute[品质档]/1000)
// 用法：node tools/test-pet-base-1211.js
const path = require('path')
const ROOT = path.join(__dirname, '..')
const pets = require(path.join(ROOT, 'xiaobing-data/data/pets.js'))
const petBase = require(path.join(ROOT, 'xiaobing-data/utils/petBase.js'))

// 真值快照（来自抓包 preparePower，手抄防止误读）
const CASES = [
  { frame: 2750, id: 910602, lv: 1, f: 11.0, i: 32.0, slot: 1, row: '前' },
  { frame: 2795, id: 910602, lv: 1, f: 11.0, i: 32.0, slot: 2, row: '中' },
  { frame: 2765, id: 910602, lv: 1, f: 11.0, i: 32.0, slot: 3, row: '后' },
  { frame: 2807, id: 910605, lv: 39, f: 45.782, i: 133.184, slot: 2, row: '中' },
  { frame: 2858, id: 910402, lv: 1, f: 8.0, i: 22.0, slot: 2, row: '中' },
]

let pass = 0
console.log('=== 纯兽自身基础（5 场真值，容差 0.5%）===')
for (const c of CASES) {
  const pet = pets.find((p) => p.id === c.id)
  const sb = petBase.selfBase(pet, c.lv)
  const eF = Math.abs(sb.f - c.f) / (c.f || 1)
  const eI = Math.abs(sb.i - c.i) / (c.i || 1)
  const ok = eF < 0.005 && eI < 0.005
  if (ok) pass++
  console.log(
    `${ok ? '✓' : '✗'} f${c.frame} ${pet.name}(${c.row}${c.slot}) lv${c.lv} 档${sb.q}  ` +
    `预测 ${sb.f.toFixed(3)}/${sb.i.toFixed(3)}  真值 ${c.f.toFixed(3)}/${c.i.toFixed(3)}  ` +
    `误差 ${(sb.f / c.f - 1) * 100 >= 0 ? '+' : ''}${((sb.f / c.f - 1) * 100).toFixed(2)}% / ${((sb.i / c.i - 1) * 100).toFixed(2)}%`
  )
}

console.log('\n=== 倍率反解（验证等级表命中，容差 0.002）===')
for (const c of CASES) {
  const pet = pets.find((p) => p.id === c.id)
  const cat = petBase.catalogMax(pet)
  const m = c.f / cat.f
  let hit = 0
  for (let lv = 1; lv <= 160; lv++) {
    if (Math.abs(petBase.levelMult(lv, petBase.qualityIndex(pet)) - m) < 0.002) { hit = lv; break }
  }
  const ok = hit === c.lv
  if (ok) pass++
  console.log(`${ok ? '✓' : '✗'} ${pet.name} 实测倍率 ${m.toFixed(4)} → 等级表命中 lv${hit}（期望 lv${c.lv}）`)
}

console.log('\n=== 旧 17.5 口径对比（为何 SSSS 准、SS 严重高估）===')
for (const c of CASES) {
  const pet = pets.find((p) => p.id === c.id)
  const cat = petBase.catalogMax(pet)
  const oldF = ((cat.f + cat.i) / 2) * 17.5
  console.log(
    `${pet.name} lv${c.lv}: 旧(中值×17.5)=${oldF.toFixed(1)}  新=${petBase.selfBase(pet, c.lv).f.toFixed(2)}  ` +
    `真值=${c.f.toFixed(2)}  → 旧误差 ${((oldF / c.f - 1) * 100).toFixed(0)}%`
  )
}

const total = CASES.length * 2
console.log(`\n结果：${pass}/${total} 通过`)
process.exit(pass === total ? 0 : 1)
