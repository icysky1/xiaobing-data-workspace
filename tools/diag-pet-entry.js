// 定位神兽进场态低估 bug：神兽所在排在「被动后」被系统性低估
// 结论(6场12方实测)：前排-3.6% / 中排-11.6% / 后排-22.8%，12/12 匹配神兽位置
// 用法: node tools/diag-pet-entry.js
const fs = require('fs')
const path = require('path')
const ROOT = process.cwd()
const truth = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/replay_truth.json'), 'utf8'))
const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/stage_compare.json'), 'utf8'))
const PET = 900000
const ROW_ZH = { front: '前', mid: '中', back: '后' }
const rowOf = (n) => (n % 3 === 1) ? 'front' : (n % 3 === 2) ? 'mid' : 'back'

console.log('='.repeat(90))
console.log('神兽进场态低估诊断：模拟器「被动后」vs 真值 prepareRows（羁绊+阵营进场态）')
console.log('='.repeat(90))
const byRow = {}
let match = 0, total = 0
for (const t of truth) {
  const rec = sc.find(x => x.frame === t.frame)
  for (const [side, key, sk, suffix] of [['攻', 'attack', 'ours', 'A'], ['守', 'defense', 'enemy', 'D']]) {
    const petRows = new Set()
    for (const [n, hid] of Object.entries(t[key].lineup)) {
      if (hid && hid >= PET) petRows.add(rowOf(+n))
    }
    const prep = rec['truth']['prep' + suffix] // [front, mid, back] 真值
    const sim = rec['stages']['被动后'][sk]     // [front, mid, back] 模拟
    const errs = prep.map((v, k) => (sim[k] - v) / v * 100)
    let maxNeg = 0
    for (let k = 1; k < 3; k++) if (errs[k] < errs[maxNeg]) maxNeg = k
    const petRow = petRows.size === 1 ? [...petRows][0] : null
    const isMatch = petRow && ['front', 'mid', 'back'][maxNeg] === petRow
    if (petRow) { match += isMatch ? 1 : 0; total++ }
    console.log(` fr${t.frame} ${side} 神兽[${[...petRows].map(r => ROW_ZH[r]).join(',') || '无'}] 进场误差 前${errs[0].toFixed(1)}% 中${errs[1].toFixed(1)}% 后${errs[2].toFixed(1)}%  最大低估=[${['前','中','后'][maxNeg]}] ${isMatch ? '✓' : ''}`)
    if (petRow) (byRow[petRow] ||= []).push(errs[['front','mid','back'].indexOf(petRow)])
  }
}
console.log('\n神兽排 = 最大低估排：' + match + '/' + total)
console.log('\n=== 各排进场态低估幅度 ===')
for (const r of ['front', 'mid', 'back']) {
  const a = byRow[r]
  if (!a) continue
  const avg = a.reduce((x, y) => x + y, 0) / a.length
  console.log(` ${ROW_ZH[r]}排 n=${a.length} 平均${avg.toFixed(1)}% 范围[${Math.min(...a).toFixed(1)}, ${Math.max(...a).toFixed(1)}]`)
}

console.log('\n=== 对胜负判定的影响（最终三排和）===')
for (const rec of sc) {
  const A = rec['stages']['最终']['ours'], D = rec['stages']['最终']['enemy']
  const fa = rec['truth']['finalA'], fd = rec['truth']['finalD']
  const tWin = fa.reduce((a, b) => a + b, 0) > fd.reduce((a, b) => a + b, 0)
  const sWin = A.reduce((a, b) => a + b, 0) > D.reduce((a, b) => a + b, 0)
  console.log(` fr${rec.frame} 真值${tWin ? '攻胜' : '攻负'} 模拟${sWin ? '攻胜' : '攻负'} ${tWin === sWin ? '✓' : '✗ 判反!'}`)
}
