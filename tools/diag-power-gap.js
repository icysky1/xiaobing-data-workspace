// 拆解 basePowerOf 偏低 20% 的构成：真值 flow.power vs 完整进场总量 vs 过滤后 power
const fs = require('fs')
const path = require('path')
const Module = require('module')
const ROOT = process.cwd()
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }; global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,collectSide,computeSide,basePowerOf,formationCode}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const PET_MIN = L.formationCode.PET_MIN
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup || {}).forEach(k => { const hid = lineup[k]; if (!hid) return; const idx = noToIdx[+k]; if (idx === undefined) return
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } } })
  return s
}
function walk(d, out) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/^replay_battles.*\.json$/.test(e.name)) out.push(p) } }
const files = []; walk(path.join(ROOT, 'tools/captures'), files)
const byRid = {}
for (const f of files) for (const r of JSON.parse(fs.readFileSync(f, 'utf8'))) {
  const rid = String(r.reportId); const flow = r.attackFlow || (r.detail && r.detail.attackFlow); if (!flow) continue
  if (!byRid[rid]) byRid[rid] = { r, flow, dflow: r.defenseFlow || (r.detail && r.detail.defenseFlow) }
}
const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/final_range_61.json'), 'utf8'))
const lvOf = {}; cmp.records.forEach(x => { lvOf[String(x.rid)] = { lvA: x.lvA || 1, lvD: x.lvD || 1 } })

function sumTotal(t) { return (t.min + t.max) / 2 }
const targets = ['f305', 'f155', 'f1061']

for (const [rid, rec] of Object.entries(byRid)) {
  const fr = 'f' + rec.r._frame
  if (!targets.includes(fr)) continue
  const lv = lvOf[rid] || { lvA: 1, lvD: 1 }
  for (const side of ['A', 'D']) {
    const lu = side === 'A' ? (rec.r.attacker && rec.r.attacker.lineup) : (rec.r.defender && rec.r.defender.lineup)
    const flow = side === 'A' ? rec.flow : rec.dflow
    const lvv = side === 'A' ? lv.lvA : lv.lvD
    const slots = slotsOf(lu || {})
    const col = L.collectSide(slots, lvv, 0, false)
    const saved = col.effects.slice()
    const filtered = saved.filter(e => e.forceTargets || e.src === '阵营效果')
    // 完整进场（全部 effects）
    const full = L.computeSide(col, []).total
    const bp = L.basePowerOf(col) // 过滤后
    const truth = flow.power
    console.log(`\n=== ${fr} ${side === 'A' ? '攻' : '守'}  兽Lv=${lvv}  真值power=${Math.round(truth)}`)
    console.log(`  完整进场(全部effects)=${Math.round(sumTotal(full))}   过滤后power=${Math.round(bp.power)}   effects ${saved.length}→${filtered.length}`)
    console.log(`  真值/完整=${(truth / sumTotal(full)).toFixed(3)}   真值/过滤后=${(truth / bp.power).toFixed(3)}`)
    // 被过滤掉的 effects 明细
    const dropped = saved.filter(e => !(e.forceTargets || e.src === '阵营效果'))
    if (dropped.length) {
      console.log(`  被过滤掉的 ${dropped.length} 条：`)
      dropped.slice(0, 12).forEach(e => console.log(`    · src=${e.src || '?'} kind=${e.sel && e.sel.kind} raw="${(e.raw || '').slice(0, 40)}" attrs=${JSON.stringify(e.attrs || [])}`))
    }
  }
}
