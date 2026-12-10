// 羁绊/阵营偏好档位标定：在不同 bias 与不同敌方下比较 胜率/净差/syn/重复基础英雄
// 用法: node tools/test-fetter-bias.js <bias> [pets逗号分隔]
// 指标：400场实战验证胜率、净差、羁绊+阵营pct合计(syn)、激活羁绊英雄数、同基础英雄重复数(必须=0)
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

const ENEMIES = {
  UAU弱敌: 'Z3_f_UAUGyGkAeEGEIO4GwPuOSO0RCGqQmQAG7vLqgCsoE',
  Z3f强敌: 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV',
  帝江镜像: 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmObvLpA_qV3',
}
const EVO_RE = opt.EVO_RE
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
const petByName = {}; Object.values(L.petsData).forEach((p) => { petByName[p.name] = p })

function makeDynEval(enemy) {
  return (oursSlots, enemySlotsForEval) => {
    const foeSlots = enemySlotsForEval && enemySlotsForEval.slots ? enemySlotsForEval.slots : enemySlotsForEval
    const sides = L.buildBattleSides(oursSlots, foeSlots, LV, LV, 0, 0)
    const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 4, opt: { roll: 0 } })
    let rr; do { rr = job.step(100) } while (!rr.done)
    const st = rr.stats
    return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
  }
}
function verify(slots, enemy) {
  const sides = L.buildBattleSides(slots, enemy, LV, LV, 0, 0)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 400, opt: {} })
  let rr; do { rr = job.step(200) } while (!rr.done)
  return rr.stats
}

async function main() {
  const bias = Number(process.argv[2] || 1)
  const pets = process.argv[3] ? process.argv[3].split(',') : ['雷兽']
  const results = []
  for (const petName of pets) {
    const picked = petByName[petName]
    for (const [ename, code] of Object.entries(ENEMIES)) {
      const enemy = slotsOf(code)
      const t0 = Date.now()
      const job = opt.createJob({
        calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
        heroesMap: L.heroesMap, enemySlots: enemy, pet: picked, pets: [picked],
        bannedNames: [], dynEval: makeDynEval(enemy), allowEvolution: true, maxEvals: 600, maxPasses: 2,
        fetterBias: bias,
      })
      let r; do { r = job.step(300) } while (!r.done)
      const slots = job.toSlots(r.state)
      const st = verify(slots, enemy)
      const dt = (Date.now() - t0) / 1000
      // 同基础英雄重复检测（4 前缀归一）：生成阵容内不得出现同一基础英雄的两个形态
      const seen = {}
      let dup = 0
      for (let i = 0; i < 18; i++) {
        const u = slots[i] && slots[i].unit
        if (!u || u.kind === 'pet') continue
        const bn = u.name.replace(EVO_RE, '')
        if (seen[bn]) dup++
        seen[bn] = 1
      }
      const syn = Math.round(job.synOfState(r.state))
      const bonds = job.bondCountOfState(r.state)
      const eraTop = {}
      for (let i = 0; i < 18; i++) {
        const u = slots[i] && slots[i].unit
        if (!u || u.kind === 'pet') continue
        const h = L.heroesMap[u.id] || u
        if (h.era) eraTop[h.era] = (eraTop[h.era] || 0) + 1
      }
      const topStr = Object.entries(eraTop).sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0] + '×' + x[1]).join(' ')
      results.push({ ename, win: st.winRate, net: Math.round(st.ours.total - st.enemy.total), syn, bonds, dup, dt })
      console.log('[bias=' + bias + '] ' + ename + '/' + petName + ' (' + dt.toFixed(1) + 's): 胜率' + (st.winRate * 100).toFixed(1) + '% 净差' + Math.round(st.ours.total - st.enemy.total) + ' syn=' + syn + ' 羁绊英雄=' + bonds + '/16 重复=' + dup + ' 军师=' + (st.scheme ? ('L' + st.scheme.lv + (st.scheme.oursRate >= 0.5 ? '我' : '敌') + (st.scheme.oursRate * 100).toFixed(0) + '%') : '无') + ' 时代Top=' + topStr + (dup > 0 ? ' ❌重复基础英雄' : ''))
    }
  }
  const avg = (k) => results.reduce((s, r) => s + r[k], 0) / results.length
  const dupAny = results.some((r) => r.dup > 0)
  console.log('--- bias=' + bias + ' 汇总: 平均胜率 ' + (avg('win') * 100).toFixed(1) + '% 平均syn ' + avg('syn').toFixed(0) + ' 平均羁绊英雄 ' + avg('bonds').toFixed(1) + (dupAny ? ' ❌存在重复' : ' 无重复基础英雄'))
  if (dupAny) process.exit(1)
}
main().catch((e) => { console.error(e); process.exit(1) })
