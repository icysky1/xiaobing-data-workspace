// 枚举神兽继承基数候选：真值里神兽(f,i) / 各种候选基数 的比值
// 若某候选在 前/中/后 三排的比值恒定（且≈85%的整数倍关系），即为服务器真实口径
const fs = require('fs')
const path = require('path')
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_truth.json'), 'utf8'))
const PET_MIN = 910000
const ROW_OF = (n) => (n % 3 === 1) ? 'front' : (n % 3 === 2) ? 'mid' : 'back'

const samples = []
for (const t of truth) {
  for (const side of ['attack', 'defense']) {
    const bySlot = t[side].bySlot
    const petSlot = Object.keys(bySlot).find(k => bySlot[k].heroId >= PET_MIN)
    if (!petSlot) continue
    const pet = bySlot[petSlot]
    const petRow = ROW_OF(+petSlot)
    const heroes = Object.keys(bySlot).filter(k => bySlot[k].heroId && bySlot[k].heroId < PET_MIN && bySlot[k].heroId > 0)
    const sum = (list) => {
      let f = 0, i = 0
      list.forEach(k => { f += bySlot[k].force; i += bySlot[k].iQ })
      return { f, i }
    }
    const rowHeroes = heroes.filter(k => ROW_OF(+k) === petRow)
    const sRow = sum(rowHeroes)
    const sAll = sum(heroes)
    const sFront = sum(heroes.filter(k => ROW_OF(+k) === 'front'))
    const sMid = sum(heroes.filter(k => ROW_OF(+k) === 'mid'))
    const sBack = sum(heroes.filter(k => ROW_OF(+k) === 'back'))
    samples.push({
      frame: t.frame, side: side === 'attack' ? '攻' : '守', petRow,
      petF: pet.force, petI: pet.iQ,
      sRow, sAll, sFront, sMid, sBack,
      rowCnt: rowHeroes.length,
    })
  }
}

// 候选基数（神兽 f 与 i 共用同一种基数类型 或 分开枚举）
const fBases = {
  '同排Σf': s => s.sRow.f,
  '全队Σf': s => s.sAll.f,
  '同排Σ(f+i)': s => s.sRow.f + s.sRow.i,
  '全队Σ(f+i)': s => s.sAll.f + s.sAll.i,
  '全队Σf×1.5': s => s.sAll.f * 1.5,
  '全队Σf×1.5+Σi': s => s.sAll.f * 1.5 + s.sAll.i,
  '同排Σf×1.5+Σi': s => s.sRow.f * 1.5 + s.sRow.i,
  '全队贡献(前f×1.5+中f+i+后i)': s => s.sFront.f * 1.5 + s.sMid.f + s.sMid.i + s.sBack.i,
  '中排Σf': s => s.sMid.f,
  '中排Σ(f+i)': s => s.sMid.f + s.sMid.i,
  '全队Σi': s => s.sAll.i,
  '同排Σf+全队Σi×0.5': s => s.sRow.f + s.sAll.i * 0.5,
}
const iBases = {
  '同排Σi': s => s.sRow.i,
  '全队Σi': s => s.sAll.i,
  '同排Σ(f+i)': s => s.sRow.f + s.sRow.i,
  '全队Σ(f+i)': s => s.sAll.f + s.sAll.i,
  '全队Σf×1.5+Σi': s => s.sAll.f * 1.5 + s.sAll.i,
  '同排Σf×1.5+Σi': s => s.sRow.f * 1.5 + s.sRow.i,
  '全队贡献': s => s.sFront.f * 1.5 + s.sMid.f + s.sMid.i + s.sBack.i,
  '全队Σf': s => s.sAll.f,
  '中排Σi': s => s.sMid.i,
}

function spread(ratios) {
  const m = ratios.reduce((a, b) => a + b, 0) / ratios.length
  const sd = Math.sqrt(ratios.reduce((a, b) => a + (b - m) * (b - m), 0) / ratios.length)
  return { m, sd, cv: sd / m }
}

console.log('=== 神兽f / 候选基数 ===（找跨排恒定比值）')
const fRank = []
for (const [name, fn] of Object.entries(fBases)) {
  const byRow = {}
  samples.forEach(s => {
    const base = fn(s)
    if (base < 1) return
    ;(byRow[s.petRow] = byRow[s.petRow] || []).push(s.petF / base)
  })
  const all = Object.values(byRow).flat()
  const st = spread(all)
  fRank.push({ name, st, byRow })
}
fRank.sort((a, b) => a.st.cv - b.st.cv)
fRank.forEach(r => {
  const rows = Object.entries(r.byRow).map(([row, v]) => `${row}:${v.map(x => x.toFixed(3)).join('/')}`).join('  ')
  console.log(`${r.st.cv.toFixed(4)}  ${r.name.padEnd(30)} 均值${r.st.m.toFixed(3)}  ${rows}`)
})

console.log('\n=== 神兽i / 候选基数 ===')
const iRank = []
for (const [name, fn] of Object.entries(iBases)) {
  const byRow = {}
  samples.forEach(s => {
    const base = fn(s)
    if (base < 1) return
    ;(byRow[s.petRow] = byRow[s.petRow] || []).push(s.petI / base)
  })
  const all = Object.values(byRow).flat()
  const st = spread(all)
  iRank.push({ name, st, byRow })
}
iRank.sort((a, b) => a.st.cv - b.st.cv)
iRank.forEach(r => {
  const rows = Object.entries(r.byRow).map(([row, v]) => `${row}:${v.map(x => x.toFixed(3)).join('/')}`).join('  ')
  console.log(`${r.st.cv.toFixed(4)}  ${r.name.padEnd(30)} 均值${r.st.m.toFixed(3)}  ${rows}`)
})

console.log('\n=== 神兽(f+i) / 候选基数 ===')
const tBases = {
  '同排Σ(f+i)': s => s.sRow.f + s.sRow.i,
  '全队Σ(f+i)': s => s.sAll.f + s.sAll.i,
  '全队贡献': s => s.sFront.f * 1.5 + s.sMid.f + s.sMid.i + s.sBack.i,
  '同排贡献': s => s.petRow === 'front' ? s.sRow.f * 1.5 : s.petRow === 'mid' ? s.sRow.f + s.sRow.i : s.sRow.i,
  '全队Σf×1.5+Σi': s => s.sAll.f * 1.5 + s.sAll.i,
}
const tRank = []
for (const [name, fn] of Object.entries(tBases)) {
  const byRow = {}
  samples.forEach(s => {
    const base = fn(s)
    if (base < 1) return
    ;(byRow[s.petRow] = byRow[s.petRow] || []).push((s.petF + s.petI) / base)
  })
  const all = Object.values(byRow).flat()
  const st = spread(all)
  tRank.push({ name, st, byRow })
}
tRank.sort((a, b) => a.st.cv - b.st.cv)
tRank.forEach(r => {
  const rows = Object.entries(r.byRow).map(([row, v]) => `${row}:${v.map(x => x.toFixed(3)).join('/')}`).join('  ')
  console.log(`${r.st.cv.toFixed(4)}  ${r.name.padEnd(30)} 均值${r.st.m.toFixed(3)}  ${rows}`)
})

// 详细样本数据（第一个样本示例）
console.log('\n=== 样本明细 ===')
samples.forEach(s => {
  console.log(`frame${s.frame} ${s.side} ${s.petRow}(英雄${s.rowCnt}个) 兽f=${s.petF.toFixed(0)} 兽i=${s.petI.toFixed(0)} | 同排Σf=${s.sRow.f.toFixed(0)} Σi=${s.sRow.i.toFixed(0)} | 全队Σf=${s.sAll.f.toFixed(0)} Σi=${s.sAll.i.toFixed(0)} | 前Σf=${s.sFront.f.toFixed(0)} 中Σf=${s.sMid.f.toFixed(0)} 中Σi=${s.sMid.i.toFixed(0)} 后Σi=${s.sBack.i.toFixed(0)}`)
})
