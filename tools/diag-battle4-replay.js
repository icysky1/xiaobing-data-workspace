// 实战4逐单位对账：26张技能截图转录（battle4-log.js） vs 引擎
// 1) 用引擎 f0/i0（进场值）+ 截图增量总和 = 每单位终局武/智 → 按三排战力公式算三排，对照实战
// 2) 引擎动态推演均值 vs 实战三排，逐排残差
// 3) 引擎每单位技能增量均值 vs 截图增量总和，定位偏差单位
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cloudPath = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cloudPath)
cm.filename = cloudPath; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cloudPath] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t')
m.filename = LP
m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const { CASTS, ROWS, REAL } = require(path.join(__dirname, 'battle4-log.js'))

const CODES = {
  EOm: 'Z3-__EOmDeDCPODEKmQKDQQ-Q2OGDGDYAIPcKpvLqAkrV6',
  MPO: 'Z3__-MPODeDCPcKKRwDQQ0OmDERCPCDYQ-QYRHvLrAKrgZ',
}
const PET_MIN = L.formationCode.PET_MIN
const LV = 110
const slotsOf = (code) => {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === e.heroId)[0]
      if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) })
    } else {
      const h = L.heroesMap[e.heroId]
      if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) })
    }
  })
  return slots
}

// ---------- 1) 截图增量汇总 ----------
const sumInc = { E: {}, M: {} } // name -> [f, i]
const bump = (side, name, d) => {
  if (!sumInc[side][name]) sumInc[side][name] = [0, 0]
  sumInc[side][name][0] += d[0] || 0
  sumInc[side][name][1] += d[1] || 0
}
CASTS.forEach((c) => {
  Object.keys(c.inc || {}).forEach((sd) => {
    if (sd === 'ampE' || sd === 'ampM') return
    Object.keys(c.inc[sd]).forEach((n) => bump(sd, n, c.inc[sd][n]))
  })
})

// ---------- 2) 引擎进场值（单场 debug） ----------
const sides = L.buildBattleSides(slotsOf(CODES.MPO), slotsOf(CODES.EOm), LV, LV, 0, 0)
const pA = battle.prepare(sides.ours)
const pB = battle.prepare(sides.enemy)
const one = battle.runOnce(pA, pB, { debug: 1 })
const dbg = one && one.units
// ours = MPO（攻方），enemy = EOm（守方）
const entry = { M: {}, E: {} }
dbg.ours.forEach((u) => { entry.M[u.name + '#' + u.slot] = u })
dbg.enemy.forEach((u) => { entry.E[u.name + '#' + u.slot] = u })

// 把转录单位名映射到引擎单位：直接解码两套阵容码，slot -> 引擎全名
const rosterName = {}
;[['E', CODES.EOm], ['M', CODES.MPO]].forEach(([sd, code]) => {
  const dec = L.formationCode.decode(code)
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    if (e.heroId >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === e.heroId)[0]
      rosterName[sd + '#' + e.position] = p ? p.name : '?'
    } else {
      const h = L.heroesMap[e.heroId]
      rosterName[sd + '#' + e.position] = h ? h.name : '?'
    }
  })
})
// 转录名 -> slot（由阵容码解码）
const SLOT = {
  E: { 王贲E: 1, 鸣蛇E: 2, 巴寡妇清E: 3, 王翦E: 4, 黄帝E: 5, 嬴政E: 6, 李自成E: 7, 昊天E: 8, 商鞅E: 9, 史思明E: 10, 陈胜E: 11, 妈祖E: 12, 蒙恬E: 14, 赵姬E: 15, 蚩尤E: 16, 孟姜女E: 17, 洪秀全E: 18 },
  M: { 黄帝M: 2, 巴寡妇清M: 3, 王翦M: 4, 孟姜女M: 5, 貔貅M: 6, 曾国藩M: 7, 林则徐M: 8, 商鞅M: 9, 康熙M: 10, 王贲M: 11, 嬴政M: 12, 蚩尤M: 13, 左宗棠M: 14, 赵姬M: 15, 史思明M: 16, 蒙恬M: 17, 南极仙翁M: 18 },
}
const baseOf = (side, tname) => {
  const slot = SLOT[side][tname]
  const en = rosterName[side + '#' + slot]
  const u = entry[side][en + '#' + slot]
  return u || null
}

// ---------- 3) 终局重构：final = f0 + Σ截图增量；三排 = front 1.5×武 / mid 武+智 / back 智 ----------
function rowPower(f, i, row) {
  return row === 'front' ? f * 1.5 : row === 'mid' ? f + i : i
}
console.log('========== 截图重构 vs 实战 ==========')
const recon = {}
;['M', 'E'].forEach((side) => {
  const rows = { front: 0, mid: 0, back: 0 }
  console.log('---- ' + (side === 'M' ? '攻方 MPO' : '守方 EOm') + ' ----')
  ;['front', 'mid', 'back'].forEach((row) => {
    ROWS[side][row].forEach((tname) => {
      const u = baseOf(side, tname)
      const inc = sumInc[side][tname] || [0, 0]
      if (!u) { console.log('  ?? 未匹配', tname); return }
      const f = u.f0 + inc[0]
      const i2 = u.i0 + inc[1]
      const p = rowPower(f, i2, row)
      rows[row] += p
      console.log('  ' + tname.padEnd(6) + ' f0=' + u.f0 + ' i0=' + u.i0 + ' Σ武=' + inc[0] + ' Σ智=' + inc[1] + ' → 终武=' + Math.round(f) + ' 终智=' + Math.round(i2) + ' 战力=' + Math.round(p))
    })
    // 神兽
    const pet = ROWS[side].pet
    if (pet && pet.row === row) {
      const u = baseOf(side, pet.name + side)
      if (u) {
        const p = rowPower(u.f0, u.i0, row)
        rows[row] += p
        console.log('  [兽]' + pet.name + ' f0=' + u.f0 + ' i0=' + u.i0 + ' 战力=' + Math.round(p) + '（无截图增量，继承进场值）')
      }
    }
  })
  Object.keys(rows).forEach((k) => { rows[k] = Math.round(rows[k]) })
  rows.total = rows.front + rows.mid + rows.back
  recon[side] = rows
  const real = REAL[side]
  console.log('  重构三排: ' + rows.front + '/' + rows.mid + '/' + rows.back + '（和 ' + rows.total + '）')
  console.log('  实战三排: ' + real.front + '/' + real.mid + '/' + real.back + '（和 ' + real.total + '）')
  console.log('  残差: ' + (rows.front - real.front) + '/' + (rows.mid - real.mid) + '/' + (rows.back - real.back))
})

// ---------- 4) 引擎动态推演 vs 实战 ----------
console.log('')
console.log('========== 引擎动态推演（4000场均值） vs 实战 ==========')
const job2 = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 4000, opt: {} })
let r2
do { r2 = job2.step(400) } while (!r2.done)
const st = r2.stats
console.log('攻方(M) 模拟: ' + st.ours.front + '/' + st.ours.mid + '/' + st.ours.back + '（和 ' + st.ours.total + '）  实战: ' + REAL.M.front + '/' + REAL.M.mid + '/' + REAL.M.back)
console.log('守方(E) 模拟: ' + st.enemy.front + '/' + st.enemy.mid + '/' + st.enemy.back + '（和 ' + st.enemy.total + '）  实战: ' + REAL.E.front + '/' + REAL.E.mid + '/' + REAL.E.back)
console.log('残差(模拟-实战): 攻 ' + (st.ours.front - REAL.M.front) + '/' + (st.ours.mid - REAL.M.mid) + '/' + (st.ours.back - REAL.M.back)
  + '  守 ' + (st.enemy.front - REAL.E.front) + '/' + (st.enemy.mid - REAL.E.mid) + '/' + (st.enemy.back - REAL.E.back))
console.log('攻方胜率', (st.winRate * 100).toFixed(1) + '%（实战：攻胜）')
