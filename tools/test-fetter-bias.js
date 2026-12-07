// 羁绊偏好对照实验：fetterBias=0（纯战力口径）vs fetterBias=1（羁绊/阵营优先）
// 指标：400场实战验证胜率、净差、羁绊+阵营pct合计(syn)、激活羁绊英雄数、与敌方同英雄数
// 用途：验证「优先羁绊降英雄门槛」不牺牲胜率
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides,rankPctOf}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const opt = require(path.join(ROOT, 'xiaobing-data/utils/lineupOptimizer.js'))

const CODE_ENEMY = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV'
const PET_MIN = L.formationCode.PET_MIN
const LV = 110
function slotsOf(code) {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const enemy = slotsOf(CODE_ENEMY)
const petByName = {}; Object.values(L.petsData).forEach((p) => { petByName[p.name] = p })

function makeDynEval() {
  return (oursSlots, enemySlotsForEval) => {
    const foeSlots = enemySlotsForEval && enemySlotsForEval.slots ? enemySlotsForEval.slots : enemySlotsForEval
    const sides = L.buildBattleSides(oursSlots, foeSlots, LV, LV, 0, 0)
    const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 4, opt: {} })
    let rr; do { rr = job.step(100) } while (!rr.done)
    const st = rr.stats
    return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
  }
}

function verify(slots) {
  const sides = L.buildBattleSides(slots, enemy, LV, LV, 0, 0)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 400, opt: {} })
  let rr; do { rr = job.step(200) } while (!rr.done)
  return rr.stats
}

async function main() {
  const bias = Number(process.argv[2] || 1)
  const pets = process.argv[3] ? process.argv[3].split(',') : ['鸣蛇', '雷兽']
  const allowEvo = process.argv[4] !== '0'
  const rows = []
  for (const petName of pets) {
    const picked = petByName[petName]
    for (let trial = 1; trial <= 2; trial++) {
      const t0 = Date.now()
      const job = opt.createJob({
        calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
        heroesMap: L.heroesMap, enemySlots: enemy, pet: picked, pets: [picked],
        bannedNames: [], dynEval: makeDynEval(), allowEvolution: allowEvo, maxEvals: 600, maxPasses: 2,
        fetterBias: bias,
      })
      let r; do { r = job.step(300) } while (!r.done)
      const slots = job.toSlots(r.state)
      const st = verify(slots)
      const dt = (Date.now() - t0) / 1000
      let same = 0
      for (let i = 0; i < 18; i++) {
        const au = slots[i] && slots[i].unit, eu = enemy[i] && enemy[i].unit
        if (!au || !eu || au.kind === 'pet' || eu.kind === 'pet') continue
        if (au.name === eu.name) same++
      }
      const syn = Math.round(job.synOfState(r.state))
      const bonds = job.bondCountOfState(r.state)
      // 阵容构成：进化卡数 / 品质分布 / 时代分布 —— 衡量「对英雄的要求」
      let evo = 0
      const qCnt = {}, eraCnt = {}
      const names = []
      for (let i = 0; i < 18; i++) {
        const u = r.state[i]
        if (!u || u.name === picked.name) continue
        const h = L.heroesMap[u.id] || u
        const q = h.quality || '?'
        qCnt[q] = (qCnt[q] || 0) + 1
        const era = h.era || '无'
        eraCnt[era] = (eraCnt[era] || 0) + 1
        if (opt.EVO_RE.test(h.name)) evo++
        names.push(h.name + '(q' + q + ',' + era + ')')
      }
      rows.push({ pet: petName, trial, win: st.winRate, net: Math.round(st.ours.total - st.enemy.total), syn, bonds, same, evo, dt: dt.toFixed(1) })
      console.log('[bias=' + bias + (allowEvo ? '' : ' 基础池') + '] ' + petName + '#' + trial + ' (' + dt.toFixed(1) + 's): 胜率' + (st.winRate * 100).toFixed(1) + '% 净差' + Math.round(st.ours.total - st.enemy.total) + ' syn=' + syn + ' 激活羁绊英雄=' + bonds + '/16 同敌方=' + same + ' 进化卡=' + evo + ' 品质' + JSON.stringify(qCnt) + ' 时代' + JSON.stringify(eraCnt))
      console.log('  阵容: ' + names.join(' '))
    }
  }
  const avg = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length
  console.log('--- bias=' + bias + ' 汇总: 平均胜率 ' + (avg('win') * 100).toFixed(1) + '% 平均syn ' + avg('syn').toFixed(0) + ' 平均激活羁绊英雄 ' + avg('bonds').toFixed(1))
}
main().catch((e) => { console.error(e); process.exit(1) })
