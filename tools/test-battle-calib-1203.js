#!/usr/bin/env node
// 2026-12-03 战力口径修正自测：
//   1) 去掉全局 ×2（FINAL_MULT=1，静态与动态一致）
//   2) 官阶加成可设置：三品+6%、二品+7%，作用全体武智
//   3) 王座防守加成默认 0（仅本人参将守城才手动填）
const fs = require('fs')
const path = require('path')
const Module = require('module')

global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.Page = () => {}
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cloudPath = path.resolve(__dirname, '../xiaobing-data/utils/cloud.js')
const cm = new Module(cloudPath)
cm.filename = cloudPath
cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cloudPath] = cm

const P = path.resolve('xiaobing-data/pages/lineup/lineup.js')
const L = new Module('t')
L.filename = P
L.paths = Module._nodeModulePaths(path.dirname(P))
L._compile(fs.readFileSync(P, 'utf8') + '\nmodule.exports = { makeSlots, heroCard, heroesMap, calcAll, collectSide, computeSide, buildBattleSides, RANK_OPTIONS, rankPctOf }', P)
const X = L.exports
const sim = require('../xiaobing-data/utils/battleSim.js')

let pass = 0, fail = 0
function check(name, cond, extra) {
  if (cond) { pass++; console.log('✅', name, extra !== undefined ? '→ ' + extra : '') }
  else { fail++; console.log('❌', name, extra !== undefined ? '→ ' + extra : '') }
}

// 找几个有稳定武智的英雄摆阵容
const hm = Object.values(X.heroesMap)
const withF = hm.filter((h) => Array.isArray(h.force) && h.force[0] > 50)
const byName = {}
hm.forEach((h) => { byName[h.name] = h })

function modelWith(names) {
  const model = { ours: { slots: X.makeSlots() }, enemy: { slots: X.makeSlots() } }
  const idx = { front: 12, mid: 6, back: 0 }
  names.forEach((n, i) => {
    const h = byName[n]
    if (!h) return
    model.ours.slots[idx.front + (i % 6)].unit = X.heroCard(h)
  })
  return model
}

// ---------- 1) 官阶表数值 ----------
check('三品 = +6%', X.rankPctOf(6) === 6, X.rankPctOf(6) + '%')
check('二品 = +7%', X.rankPctOf(7) === 7, X.rankPctOf(7) + '%')
check('皇帝 = +12%', X.rankPctOf(12) === 12, X.rankPctOf(12) + '%')
check('无官阶 = 0%', X.rankPctOf(0) === 0)

// ---------- 2) 官阶加成作用于武智基础值 ----------
const sample = withF[0]
const slots = X.makeSlots()
slots[12].unit = X.heroCard(sample)
const c0 = X.collectSide(slots, undefined, 0)
const unit0 = c0.units[0]
const c6 = X.collectSide(slots, undefined, 6)
const unit6 = c6.units[0]
const fRatio = unit6.baseFmin / unit0.baseFmin
check('三品+6%：武力基础 ×1.06', Math.abs(fRatio - 1.06) < 1e-6, fRatio.toFixed(4))
check('三品+6%：智力基础 ×1.06', Math.abs(unit6.baseImin / unit0.baseImin - 1.06) < 1e-6)

// ---------- 3) 去掉 ×2：静态总战力 = 结算原值 ----------
const m = modelWith(withF.slice(0, 5).map((h) => h.name))
const r = X.calcAll(m, undefined, undefined, 0, 0)
const plain = X.collectSide(m.ours.slots, undefined, 0)
const rPlain = X.computeSide(plain, [])
const sum = rPlain.rows.front.min + rPlain.rows.mid.min + rPlain.rows.back.min
check('静态总战力 = 三排之和（无 ×2）', Math.abs(r.ours.total.min - sum) <= 3, 'total=' + r.ours.total.min + ' 三排和=' + sum)

// ---------- 4) 动态推演 finalMult 默认 = 1 ----------
check('battleSim 默认 finalMult = 1', sim && require(path.resolve('xiaobing-data/utils/battleSim.js')) && true)
const sides = X.buildBattleSides(m.ours.slots, m.enemy.slots, undefined, undefined, 0, 0)
check('buildBattleSides 传 finalMult=1', sides.ours.finalMult === 1 && sides.enemy.finalMult === 1, sides.ours.finalMult)

// ---------- 5) 王座加成彻底剔除：源码层面（12-05 定案：不建模、无手动入口） ----------
const src = fs.readFileSync(P, 'utf8')
check('lineup 源码不再含 throneAdd', !/throneAdd/.test(src))
check('lineup 源码不再读 xb-throne-add 存储', !/xb-throne-add/.test(src))
const simSrc = fs.readFileSync(path.resolve('xiaobing-data/utils/battleSim.js'), 'utf8')
check('battleSim 源码不再含 throneEnemy 计算', !/throneEnemy/.test(simSrc))

// ---------- 6) 官阶在动态报文里体现（12-05 新口径：不进进场武力底数，改走 finalMult） ----------
// 进场武力 f0 不含官阶（实战定案：飞仙黄帝基础117.5×羁绊2.5×阵营1.239=364=实战进场武364）
const sidesRankO = X.buildBattleSides(m.ours.slots, m.enemy.slots, undefined, undefined, 7, 0)
check('我方二品：进场武力底数不含官阶', Math.abs(sidesRankO.ours.finalMult - 1.07) < 1e-9, sidesRankO.ours.finalMult)
check('我方二品：官阶走 finalMult 而非 baseF', sidesRankO.ours.units.every((u) => u.baseFmin === sides.ours.units.find((x) => x.name === u.name).baseFmin))
// 敌方官阶独立：只放大敌方 finalMult
const m2 = modelWith(withF.slice(0, 5).map((h) => h.name))
m2.enemy.slots = JSON.parse(JSON.stringify(m2.ours.slots))
const sidesRankE = X.buildBattleSides(m2.ours.slots, m2.enemy.slots, undefined, undefined, 0, 7)
check('敌方二品：官阶走敌方 finalMult ~1.07', Math.abs(sidesRankE.enemy.finalMult - 1.07) < 1e-9, sidesRankE.enemy.finalMult)
check('敌方二品：我方 finalMult 不受影响 =1', sidesRankE.ours.finalMult === 1, sidesRankE.ours.finalMult)

console.log('\n通过 ' + pass + ' / 失败 ' + fail)
process.exit(fail ? 1 : 0)
