// 逐阶段对比：模拟器战力变化过程 vs 真实回放战力阶段变化
// 目标：验证模拟器按实战流程（进场=羁绊+阵营 → 技能增减 → 最终）能否逐阶段对上真值
// 用法: node tools/compare-stages.js [sims] [frames]
const fs = require('fs')
const path = require('path')
const Module = require('module')

const ROOT = process.cwd()
// 小程序环境桩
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
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
const PET = L.formationCode.PET_MIN

function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup).forEach(k => {
    const hid = lineup[k]; if (!hid) return
    const idx = noToIdx[+k]
    if (hid >= PET) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } }
  })
  return s
}

// ---- 真值侧：还原逐阶段三排 ----
// 三排聚合：号位按 (n-1)%3 分组（余1=前排force, 余2=中排f+i, 余0=后排iQ）
// 但每排的战力 = 前排Σf*1.5? 还是Σ(f+i)? —— 用 finalPower 反推已确认:
//   实际游戏UI口径: 前排=Σ(force×1.5)? 中排=Σ(f+i)? 后排=ΣiQ
//   对账发现: 中排=Σ(f+i)@快照, 后排=ΣiQ@快照 精确; 前排=Σ(f+i)@快照 近似(误差~2%)
// 这里统一用「与模拟器 unitPower 完全一致的口径」: front=f*1.5, mid=f+i, back=i
const ROW_OF = (n) => (n % 3 === 1) ? 'front' : (n % 3 === 2) ? 'mid' : 'back'
function truthRows(side, mode) {
  // side = truth.attack / truth.defense
  // mode: 'prepare' 用 prepareRows 进场态(羁绊+阵营后); 'final' 用 finalPower
  // 口径与模拟器 rowsOf 完全一致: front=Σf*1.5, mid=Σ(f+i), back=Σi
  if (mode === 'final') {
    const fp = side.finalPower
    return { front: fp[0], mid: fp[1], back: fp[2], total: fp[0] + fp[1] + fp[2] }
  }
  const pr = {}; side.prepareRows.forEach(p => { pr[p.name] = p })
  return {
    front: pr.front.force * 1.5,
    mid: pr.mid.fPlusI,
    back: pr.back.iQ,
    total: pr.front.force * 1.5 + pr.mid.fPlusI + pr.back.iQ,
  }
}

// ---- 模拟器侧：抓 trace 各阶段三排均值 ----
function simStages(attackLineup, defenseLineup, sims) {
  const sides = L.buildBattleSides(slotsOf(attackLineup), slotsOf(defenseLineup), 110, 110, 0, 0)
  const stageNames = ['进场', '被动后', '重置后', '号位技后', '阵容技后', '军师技后', '最终']
  const sums = {}
  stageNames.forEach(s => { sums[s] = { ours: [0, 0, 0], enemy: [0, 0, 0], n: 0 } })
  const orig = console.log
  const parse = (line) => {
    // [trace] tag 攻 前/中/后 a/b/c 和 T | 守 前/中/后 d/e/f 和 U
    const mm = line.match(/^\[trace\]\s+(\S+)\s+攻 前\/中\/后 (\d+)\/(\d+)\/(\d+).*?\| 守 (\d+)\/(\d+)\/(\d+)/)
    if (!mm) return
    const tag = mm[1]
    const key = stageNames.includes(tag) ? tag : null
    if (!key) return
    const o = sums[key]
    o.ours[0] += +mm[2]; o.ours[1] += +mm[3]; o.ours[2] += +mm[4]
    o.enemy[0] += +mm[5]; o.enemy[1] += +mm[6]; o.enemy[2] += +mm[7]
    o.n++
  }
  for (let run = 0; run < sims; run++) {
    console.log = (...a) => { const line = a.join(' '); if (line.startsWith('[trace]')) parse(line) }
    const r = battle.runOnce(sides.ours, sides.enemy, { trace: 1 })
    console.log = orig
    // 最终结果
    const f = sums['最终']
    f.ours[0] += r.ours.front; f.ours[1] += r.ours.mid; f.ours[2] += r.ours.back
    f.enemy[0] += r.enemy.front; f.enemy[1] += r.enemy.mid; f.enemy[2] += r.enemy.back
    f.n++
  }
  console.log = orig
  const out = {}
  stageNames.forEach(s => {
    const o = sums[s]
    out[s] = {
      ours: o.ours.map(x => Math.round(x / Math.max(1, o.n))),
      enemy: o.enemy.map(x => Math.round(x / Math.max(1, o.n))),
    }
  })
  return out
}

// ---- 主流程 ----
const sims = +(process.argv[2] || 8)
const onlyFrames = process.argv[3] ? process.argv[3].split(',').map(Number) : null
const truth = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/replay_truth.json'), 'utf8'))
const selected = onlyFrames ? truth.filter(t => onlyFrames.includes(t.frame)) : truth

const fmt = (a) => `[${a.map(x => Math.round(x)).join('/')}]`
const pct = (sim, tru) => tru ? ((sim - tru) / tru * 100).toFixed(1) + '%' : '—'

console.log('='.repeat(100))
console.log(`逐阶段对比  模拟器(${sims}次均值) vs 真值   [前/中/后]  口径: front=f*1.5 mid=f+i back=i`)
console.log('='.repeat(100))

const allRows = []
for (const t of selected) {
  const st = simStages(t.attack.lineup, t.defense.lineup, sims)
  const tp_prep_a = truthRows(t.attack, 'prepare'), tp_final_a = truthRows(t.attack, 'final')
  const tp_prep_d = truthRows(t.defense, 'prepare'), tp_final_d = truthRows(t.defense, 'final')
  void tp_final_a; void tp_prep_d; void tp_final_d
  console.log(`\n■ frame${t.frame}  真值胜负=${t.success ? '攻胜' : '攻负'}`)
  console.log('  ── 攻方 ──')
  console.log(`  进场态(羁绊+阵营):  真值 ${fmt([tp_prep_a.front,tp_prep_a.mid,tp_prep_a.back])}  模拟器[被动后] ${fmt(st['被动后'].ours)}  误 ${pct(st['被动后'].ours[0],tp_prep_a.front)}/${pct(st['被动后'].ours[1],tp_prep_a.mid)}/${pct(st['被动后'].ours[2],tp_prep_a.back)}`)
  console.log(`  号位技后:           模拟器 ${fmt(st['号位技后'].ours)}  Δ进场 ${fmt(st['号位技后'].ours.map((x,i)=>x-st['被动后'].ours[i]))}`)
  console.log(`  阵容技后(神兽/era): 模拟器 ${fmt(st['阵容技后'].ours)}  Δ上阶 ${fmt(st['阵容技后'].ours.map((x,i)=>x-st['号位技后'].ours[i]))}`)
  console.log(`  军师技后:           模拟器 ${fmt(st['军师技后'].ours)}  Δ上阶 ${fmt(st['军师技后'].ours.map((x,i)=>x-st['阵容技后'].ours[i]))}`)
  console.log(`  最终:               真值 ${fmt(t.attack.finalPower)}  模拟器 ${fmt(st['最终'].ours)}  误 ${pct(st['最终'].ours[0],t.attack.finalPower[0])}/${pct(st['最终'].ours[1],t.attack.finalPower[1])}/${pct(st['最终'].ours[2],t.attack.finalPower[2])}`)
  console.log('  ── 守方 ──')
  console.log(`  进场态(羁绊+阵营):  真值 ${fmt([tp_prep_d.front,tp_prep_d.mid,tp_prep_d.back])}  模拟器[被动后] ${fmt(st['被动后'].enemy)}  误 ${pct(st['被动后'].enemy[0],tp_prep_d.front)}/${pct(st['被动后'].enemy[1],tp_prep_d.mid)}/${pct(st['被动后'].enemy[2],tp_prep_d.back)}`)
  console.log(`  号位技后:           模拟器 ${fmt(st['号位技后'].enemy)}`)
  console.log(`  阵容技后(神兽/era): 模拟器 ${fmt(st['阵容技后'].enemy)}`)
  console.log(`  军师技后:           模拟器 ${fmt(st['军师技后'].enemy)}`)
  console.log(`  最终:               真值 ${fmt(t.defense.finalPower)}  模拟器 ${fmt(st['最终'].enemy)}  误 ${pct(st['最终'].enemy[0],t.defense.finalPower[0])}/${pct(st['最终'].enemy[1],t.defense.finalPower[1])}/${pct(st['最终'].enemy[2],t.defense.finalPower[2])}`)

  allRows.push({ frame: t.frame, stages: st,
    truth: { prepA: [tp_prep_a.front,tp_prep_a.mid,tp_prep_a.back], finalA: t.attack.finalPower,
             prepD: [tp_prep_d.front,tp_prep_d.mid,tp_prep_d.back], finalD: t.defense.finalPower } })
}

// 汇总误差
const collect = (kind) => {
  const errs = []
  for (const row of allRows) {
    for (const side of ['A', 'D']) {
      const sim = kind === 'prep' ? row.stages['被动后'][side === 'A' ? 'ours' : 'enemy'] : row.stages['最终'][side === 'A' ? 'ours' : 'enemy']
      const tru = row.truth[kind === 'prep' ? ('prep' + side) : ('final' + side)]
      for (let k = 0; k < 3; k++) if (tru[k] > 5) errs.push(Math.abs((sim[k] - tru[k]) / tru[k] * 100))
    }
  }
  return errs
}
for (const kind of ['prep', 'final']) {
  const e = collect(kind).sort((a, b) => a - b)
  const avg = e.reduce((a, b) => a + b, 0) / e.length
  console.log(`\n【${kind === 'prep' ? '进场态' : '最终态'} 误差汇总】n=${e.length}  平均${avg.toFixed(1)}%  中位${e[e.length>>1].toFixed(1)}%  最大${e[e.length-1].toFixed(1)}%  ±10%内${e.filter(x=>x<=10).length}/${e.length}`)
}

fs.writeFileSync(path.join(ROOT, 'tools/captures/stage_compare.json'), JSON.stringify(allRows, null, 2))
console.log('\n已导出 tools/captures/stage_compare.json')
