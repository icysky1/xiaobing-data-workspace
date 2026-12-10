// 探索真值 skillPower / eraSkillPower 的演变语义：
// 号位 force/iQ 如何从 preparePower 经逐回合技能快照演变成 finalPower
const fs = require('fs')
const path = require('path')
const CAP = path.join(__dirname, 'captures')
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'))

const ROWS = {
  front: [1, 4, 7, 10, 13, 16],
  mid: [2, 5, 8, 11, 14, 17],
  back: [3, 6, 9, 12, 15, 18],
}
const rowOf = (n) => n % 3 === 1 ? 'front' : n % 3 === 2 ? 'mid' : 'back'
const fmt = (o) => `F${(o.force || 0).toFixed(1)}/I${(o.iQ || 0).toFixed(1)}`

// 取一场，追踪每个号位的演变
function traceField(rec, side, flowKey) {
  const flow = rec[flowKey]
  const prep = flow.preparePower || []
  const lineup = rec[side].lineup || {}
  // 号位 -> 当前 {force,iQ}，初始 = preparePower
  const cur = {}
  for (let i = 0; i < 18; i++) cur[i + 1] = { force: prep[i] ? prep[i].force : 0, iQ: prep[i] ? prep[i].iQ : 0 }

  console.log(`\n########## ${side} / ${flowKey}  reportId=${rec.reportId} ##########`)
  console.log('进场 preparePower（18号位）:')
  for (const [name, slots] of Object.entries(ROWS)) {
    console.log(`  ${name}: ` + slots.map(n => `${n}:${fmt(cur[n])}[${lineup[n] || '-'}]`).join('  '))
  }

  // skillPower: 回合 -> [ {skillId, targetsNew:{英雄ID:{号位:{force,iQ}}}} ]
  const sp = flow.skillPower || {}
  const rounds = Object.keys(sp).sort((a, b) => +a - +b)
  console.log(`\n技能回合数: ${rounds.length}  回合列表: ${rounds.join(',')}`)
  for (const rd of rounds) {
    const arr = sp[rd]
    for (const ent of arr) {
      const tg = ent.targetsNew || {}
      const parts = []
      for (const [heroId, bySlot] of Object.entries(tg)) {
        for (const [slotStr, val] of Object.entries(bySlot)) {
          const n = +slotStr
          if (!cur[n]) { console.log(`  [跳过异常号位 ${n}]`); continue }
          const before = cur[n]
          const delta = { force: (val.force || 0) - before.force, iQ: (val.iQ || 0) - before.iQ }
          parts.push(`号${n}[${lineup[n] || '?'}] ${fmt(before)}→${fmt(val)} ΔF${delta.force.toFixed(1)}/ΔI${delta.iQ.toFixed(1)}`)
          cur[n] = { force: val.force || 0, iQ: val.iQ || 0 }
        }
      }
      console.log(`  R${rd} skill${ent.skillId}: ${parts.join(' | ')}`)
    }
  }

  // eraSkillPower
  const ep = flow.eraSkillPower || {}
  for (const rd of Object.keys(ep).sort((a, b) => +a - +b)) {
    for (const ent of ep[rd]) {
      const tg = ent.targetsNew || {}
      const parts = []
      for (const [heroId, bySlot] of Object.entries(tg)) {
        for (const [slotStr, val] of Object.entries(bySlot)) {
          const n = +slotStr
          const before = cur[n]
          parts.push(`号${n} ${fmt(before)}→${fmt(val)}`)
          cur[n] = { force: val.force || 0, iQ: val.iQ || 0 }
        }
      }
      console.log(`  [ERA] R${rd} skill${ent.skillId}: ${parts.join(' | ')}`)
    }
  }

  // 用最终 cur 按排汇总，对比 finalPower
  const sum = { front: 0, mid: 0, back: 0 }
  for (let n = 1; n <= 18; n++) {
    const r = rowOf(n)
    if (r === 'front') sum.front += cur[n].force * 1.5
    else if (r === 'mid') sum.mid += cur[n].force + cur[n].iQ
    else sum.back += cur[n].iQ
  }
  const fp = flow.finalPower || []
  console.log(`\n用最终号位快照汇总: 前${sum.front.toFixed(1)} 中${sum.mid.toFixed(1)} 后${sum.back.toFixed(1)}`)
  console.log(`真值 finalPower      : 前${fp[0]} 中${fp[1]} 后${fp[2]}`)
  console.log(`差: 前${(sum.front - fp[0]).toFixed(1)} 中${(sum.mid - fp[1]).toFixed(1)} 后${(sum.back - fp[2]).toFixed(1)}`)
}

// 分析第1场
traceField(data[0], 'attacker', 'attackFlow')
traceField(data[0], 'defender', 'defenseFlow')
