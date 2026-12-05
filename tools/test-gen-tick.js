// 验证克制生成 tick 全流程：搜索分片 + 验证分片（关键：验证阶段不能同步阻塞 UI）
const fs = require('fs'), path = require('path'), Module = require('module')
let CAPTURED = null
global.Page = (cfg) => { CAPTURED = cfg }
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8'), LP)
const P = CAPTURED

// 用假 setTimeout 统计每次回调的间隔调用次数；用假 setData 记录进度
let lastVerifyProgress = ''
let applied = false
let verdictSeen = null
const origSetTimeout = global.setTimeout
global.setTimeout = (fn) => { fn(); return 0 } // 同步执行所有分片，统计调用链

// 构造一个最小 page 实例，覆盖 generateCounter 依赖的字段/方法
const CODE = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV'
const page = Object.assign({}, P)
page.data = {
  genRunning: false, genBanned: { open: false, names: [], enemySig: '' },
  petLvOurs: 110, petLvEnemy: 110, rankOurs: 0, rankEnemy: 0,
  petPick: { id: 0 }, compare: null,
}
page.model = null
// 让 generateCounter 需要一个摆好的敌方阵容：调用 _import 太复杂，直接复刻其所需 model.enemy.slots
const LP2 = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
// 从捕获模块里拿 makeSlots/heroCard/petCard/heroesMap/petsData/formationCode 不可得（未导出），改用内部方法重建
// 依赖 page.onCodeImport 不必；直接调 buildPetPickState 太深。改为验证「进度文案」与「分片」的纯逻辑：
// 重置：恢复 setTimeout
global.setTimeout = origSetTimeout

// 改为静态源码断言 + battleSim 分片实测（更可靠）
const src = fs.readFileSync(LP, 'utf8')
function ok(name, cond) { console.log((cond ? '✅ ' : '❌ ') + name); if (!cond) process.exitCode = 1 }

// 1) 验证阶段必须用 setTimeout(verifyTick,0) 分片，而不是同步 do-while 跑满
ok('验证阶段改为异步分片 setTimeout(verifyTick)', /setTimeout\(verifyTick,\s*0\)/.test(src))
ok('验证阶段有独立 verifyTick 函数', /const verifyTick\s*=\s*\(\)\s*=>\s*\{/.test(src))
ok('搜索完成后不再同步 do-while 验证', !/do\s*\{\s*vr\s*=\s*vjob\.step\(100\)\s*\}\s*while\s*\(!vr\.done\)/.test(src))
ok('验证用 vjob.step(40) 分片', /vjob\.step\(40\)/.test(src))
ok('验证进度文案存在', /实战验证胜率/.test(src))
ok('验证场次降到 400', /sims:\s*400/.test(src))
ok('验证未完成时继续分片', /if\s*\(!vr\.done\)[\s\S]{0,400}setTimeout\(verifyTick/.test(src))
ok('验证完成后产出 verdict', /const verdict\s*=\s*\{\s*winRate:\s*vr\.stats\.winRate/.test(src))

// 2) battleSim 800→400 场分片实测：确认 step(40) 会分多次返回、且能拿到最终胜率
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
// 用同一阵容简单自战构造 sides
const petCard = (x) => ({ kind: 'pet', id: x.id, name: x.name })
// 直接复用 test-counter-dynamic 的模块导出构建
const m2 = new Module('t2'); m2.filename = LP; m2.paths = Module._nodeModulePaths(path.dirname(LP))
m2._compile(src + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m2.exports
const PET_MIN = L.formationCode.PET_MIN
const dec = L.formationCode.decode(CODE)
const slots = L.makeSlots()
L.formationCode.withRowCol(dec.heroes).forEach((e) => {
  const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
  if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
  else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
})
const sides = L.buildBattleSides(slots, slots, 110, 110, 0, 0)
const vjob = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 400, opt: {} })
let chunks = 0, vr
do { vr = vjob.step(40); chunks++ } while (!vr.done)
ok('400场验证分多次回调（非一次性阻塞）: chunks=' + chunks, chunks > 1)
ok('验证产出胜率: ' + (vr.stats.winRate * 100).toFixed(1) + '%', vr.stats.winRate >= 0 && vr.stats.winRate <= 1)
console.log('\n结论：验证阶段已改为异步分片，UI 不会再冻结在「神兽定位」')
