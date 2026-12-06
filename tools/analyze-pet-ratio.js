// 真值分析：神兽进场态 (force,iQ) 与同排英雄进场值的关系
// 目的：验证「神兽继承比例不变」假设 —— 神兽 f/i 相对同排英雄 Σf/Σi 的比值是否按排稳定
const fs = require('fs')
const path = require('path')
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_truth.json'), 'utf8'))

const ROW_OF = (n) => (n % 3 === 1) ? 'front' : (n % 3 === 2) ? 'mid' : 'back'
const PET_MIN = 910000

console.log('frame | side | 神兽heroId | 排 | 兽f | 兽i | 同排英雄Σf | Σi | f比 | i比 | (f+i)比 | 同排f+i')
const rows = []
for (const t of truth) {
  for (const side of ['attack', 'defense']) {
    const S = t[side]
    const bySlot = S.bySlot
    const petSlot = Object.keys(bySlot).find(k => bySlot[k].heroId >= PET_MIN)
    if (!petSlot) { console.log(`${t.frame} ${side}: 无神兽`); continue }
    const pet = bySlot[petSlot]
    const row = ROW_OF(+petSlot)
    let sF = 0, sI = 0
    Object.keys(bySlot).forEach(k => {
      const u = bySlot[k]
      if (!u.heroId || u.heroId >= PET_MIN) return
      if (ROW_OF(+k) !== row) return
      sF += u.force; sI += u.iQ
    })
    const fRatio = pet.force / sF, iRatio = pet.iQ / sI
    rows.push({ frame: t.frame, side, row, fRatio, iRatio })
    console.log(`${t.frame} | ${side === 'attack' ? '攻' : '守'} | ${pet.heroId} | ${row} | ${pet.force.toFixed(1)} | ${pet.iQ.toFixed(1)} | ${sF.toFixed(1)} | ${sI.toFixed(1)} | ${fRatio.toFixed(3)} | ${iRatio.toFixed(3)} | ${((pet.force+pet.iQ)/(sF+sI)).toFixed(3)} | ${(sF+sI).toFixed(1)}`)
  }
}

// 按排分组统计
console.log('\n=== 按排汇总（f比 = 神兽force/同排英雄Σforce, i比同理）===')
for (const row of ['front', 'mid', 'back']) {
  const g = rows.filter(r => r.row === row)
  if (!g.length) continue
  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length
  console.log(`${row}: n=${g.length}  f比 avg=${avg(g.map(r => r.fRatio)).toFixed(3)} (min ${Math.min(...g.map(r=>r.fRatio)).toFixed(3)} max ${Math.max(...g.map(r=>r.fRatio)).toFixed(3)})  i比 avg=${avg(g.map(r => r.iRatio)).toFixed(3)} (min ${Math.min(...g.map(r=>r.iRatio)).toFixed(3)} max ${Math.max(...g.map(r=>r.iRatio)).toFixed(3)})`)
}

// 假设检验：神兽 f+i 是否 = (同排Σf+Σi) × k？k 按排稳定吗
console.log('\n=== 假设: 神兽(f+i) = 同排英雄(f+i)和 × k ===')
for (const row of ['front', 'mid', 'back']) {
  const g = rows.filter(r => r.row === row)
  if (!g.length) continue
  g.forEach(r => {
    const k = (r.fRatio * 1 + r.iRatio * 1) // 不对，直接重算
  })
}
// 重算：直接从原始数据
for (const t of truth) {
  for (const side of ['attack', 'defense']) {
    const S = t[side]
    const bySlot = S.bySlot
    const petSlot = Object.keys(bySlot).find(k => bySlot[k].heroId >= PET_MIN)
    if (!petSlot) continue
    const pet = bySlot[petSlot]
    const row = ROW_OF(+petSlot)
    let sF = 0, sI = 0
    Object.keys(bySlot).forEach(k => {
      const u = bySlot[k]
      if (!u.heroId || u.heroId >= PET_MIN) return
      if (ROW_OF(+k) !== row) return
      sF += u.force; sI += u.iQ
    })
    const k = (pet.force + pet.iQ) / (sF + sI)
    console.log(`frame${t.frame} ${side === 'attack' ? '攻' : '守'} ${row}: (f+i)比 = ${k.toFixed(3)}`)
  }
}
