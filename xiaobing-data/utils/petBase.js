// 神兽自身基础值（2026-12-11 抓包定案，零残差）
// ---------------------------------------------------------------------------
// 口径：神兽自身基础 = 图鉴 fp/sp 的【最大值】 × (1 + petLevel[等级].addAttribute[品质档] / 1000)
//
// 定案依据（众生平等 5 场纯兽真值，preparePower 实测）：
//   花谜引 910602 lv1  SS → 11 / 32       （图鉴 fp[10,11] sp[30,32]，取最大值 ×1）
//   鸵鼠   910402 lv1  A  → 8 / 22
//   琴虫   910605 lv39 SS → 45.782 / 133.184（倍率 4.162 = 1+3162/1000，精确到小数位）
// 与站位完全无关：花谜引放前/中/后三场，进场数值一字不差；
// 站位只决定「继承同排哪些英雄」+「战力记入哪一排」（前 F×1.5、中 F+I、后 I）。
//
// 作废口径：17.5（= 图鉴中值×17.5，实际等价于「SSSS 100 级」的成长倍率，故 SSSS 准、SS 严重高估）、
//           1.87（那是面板展示层的倍率，含阵营/星级/神器加成；众生平等战斗进场里全被剥掉）。
// ---------------------------------------------------------------------------
const LEVEL_TABLE = require('../data/petLevel.js')

// 品质名 → addAttribute 档位索引（与 pages/pets/pets.js 的 QI_INDEX 一致）
const QI_INDEX = { D: 0, C: 1, B: 2, A: 3, S: 4, SS: 5, SSS: 6, SSSS: 7, U: 8 }

function qualityIndex(pet) {
  if (!pet) return 0
  if (typeof pet.qi === 'string' && QI_INDEX[pet.qi] !== undefined) return QI_INDEX[pet.qi]
  // pets.js 里 q 字段与档位同序（0..8）
  if (typeof pet.q === 'number' && pet.q >= 0 && pet.q <= 8) return pet.q
  if (typeof pet.quality === 'number' && pet.quality >= 0 && pet.quality <= 8) return pet.quality
  return 0
}

// 等级成长倍率（≥1）
function levelMult(level, qIdx) {
  const lv = Math.max(1, Math.min(LEVEL_TABLE.length - 1, Math.round(level) || 1))
  const row = LEVEL_TABLE[lv]
  if (!row) return 1
  const add = row[Math.max(0, Math.min(8, qIdx | 0))] || 0
  return 1 + add / 1000
}

// 图鉴最大值（fp/sp 均为 [min,max]）
function catalogMax(pet) {
  const fp = (pet && pet.fp) || [0, 0]
  const sp = (pet && pet.sp) || [0, 0]
  return {
    f: Math.max(fp[0] || 0, fp[1] || 0),
    i: Math.max(sp[0] || 0, sp[1] || 0),
  }
}

// 神兽自身基础（进场态，未叠阵营/技能/继承）
function selfBase(pet, level) {
  const q = qualityIndex(pet)
  const mult = levelMult(level, q)
  const c = catalogMax(pet)
  return { f: c.f * mult, i: c.i * mult, mult: mult, q: q }
}

module.exports = { QI_INDEX, qualityIndex, levelMult, catalogMax, selfBase }
