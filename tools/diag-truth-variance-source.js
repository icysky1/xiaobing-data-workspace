// 诊断：相同对阵的真值波动到底来自哪里？
// 对比 #47/#55/#65 三场（双方阵容完全一致）的：
//   1. 进场初值 preparePower 是否每场不同（英雄战力区间 roll）
//   2. 逐回合 skillPower 是否一致
//   3. 单挑（前排是否有武力减半的号位）
const fs = require('fs')
const path = require('path')
const CAP = path.join(__dirname, 'captures')
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'))
const byFrame = {}
data.forEach(r => byFrame[r._frame] = r)

const targets = [47, 55, 65]
const flows = targets.map(f => ({ f, r: byFrame[f] })).filter(x => x.r)

console.log('=== 1. 进场初值 preparePower 对比（攻方18号位）===')
console.log('号位 英雄   ' + targets.map(f => `frame${f} F/I`.padEnd(18)).join(''))
for (let i = 0; i < 18; i++) {
  const hero = flows[0].r.attacker.lineup[i + 1] || '-'
  const cells = flows.map(({ r }) => {
    const p = r.attackFlow.preparePower[i]
    return `${p ? p.force.toFixed(1) : 0}/${p ? p.iQ.toFixed(1) : 0}`.padEnd(18)
  })
  console.log(String(i + 1).padStart(2) + '  ' + String(hero).padEnd(7) + cells.join(''))
}

console.log('\n=== 2. 技能回合序列对比（每场有技能的回合和技能ID）===')
for (const { f, r } of flows) {
  const sp = r.attackFlow.skillPower || {}
  const rounds = Object.keys(sp).sort((a, b) => +a - +b)
  const seq = rounds.map(rd => `${rd}:${sp[rd].map(e => e.skillId).join('+')}`).join(' ')
  console.log(`frame${f}: ${seq}`)
}

console.log('\n=== 3. 军师技/时代技对比 ===')
for (const { f, r } of flows) {
  const ep = r.attackFlow.eraSkillPower || {}
  const seq = Object.keys(ep).sort((a, b) => +a - +b).map(rd => `${rd}:${ep[rd].map(e => e.skillId).join('+')}`).join(' ')
  console.log(`frame${f}: eraSkill=[${seq}] schemeAddition=${r.attackFlow.schemeAddition}`)
}

console.log('\n=== 4. 前排是否有单挑腰斩迹象（对比 preparePower 与最终 skill 快照）===')
// 前排号位：1,4,7,10,13,16。若某号位最终 force 远小于进场+技能预期，可能腰斩
for (const { f, r } of flows) {
  const lineup = r.attacker.lineup || {}
  const prep = r.attackFlow.preparePower
  // 收集每个前排号位最后一次技能快照
  const last = {}
  const sp = r.attackFlow.skillPower || {}
  for (const rd of Object.keys(sp).sort((a, b) => +a - +b)) {
    for (const ent of sp[rd]) {
      for (const bySlot of Object.values(ent.targetsNew || {})) {
        for (const [n, val] of Object.entries(bySlot)) {
          const nn = +n
          if (nn >= 1 && nn <= 18) last[nn] = val
        }
      }
    }
  }
  console.log(`frame${f} 前排:`)
  for (const n of [1, 4, 7, 10, 13, 16]) {
    const p = prep[n - 1]
    const l = last[n]
    const firstForce = p ? p.force : 0
    const lastForce = l ? l.force : firstForce
    const ratio = firstForce > 0 ? (lastForce / firstForce).toFixed(2) : '-'
    console.log(`  号${n}[${lineup[n]||'-'}] 进场F${firstForce.toFixed(1)} → 末F${(lastForce||0).toFixed(1)} 倍率${ratio}`)
  }
}
