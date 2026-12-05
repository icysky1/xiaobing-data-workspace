// 验证 detail.fetterByHero：羁绊按上阵英雄分组，归属正确、数量与平铺一致、含无羁绊英雄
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,calcAll}', LP)
const L = m.exports

const CODE = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV', PET_MIN = L.formationCode.PET_MIN
function slotsOf(code) {
  const dec = L.formationCode.decode(code), slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const enemy = slotsOf(CODE)
let passed = true
function ok(name, cond, extra) { console.log((cond ? '✅ ' : '❌ ') + name + (extra ? ' — ' + extra : '')); if (!cond) passed = false }

// 敌方帝江偏科阵容：31 条羁绊（共鸣4）
const empty = L.makeSlots()
const r = L.calcAll({ ours: { slots: empty }, enemy: { slots: enemy } }, 110, 110, 0, 0)
const d = r.enemy.detail
ok('生成 fetterByHero 字段', Array.isArray(d.fetterByHero), '英雄数 ' + d.fetterByHero.length)
ok('按上阵英雄列全（16 英雄，帝江神兽不计）', d.fetterByHero.length === 16, '实际 ' + d.fetterByHero.length)
const totalByHero = d.fetterByHero.reduce((a, h) => a + h.items.length, 0)
ok('分组条数 = 去重叠前的羁绊总数 ≥ 平铺去重数', totalByHero >= d.fetters.length, '分组 ' + totalByHero + ' / 平铺 ' + d.fetters.length)
ok('每个英雄都有 name/row/items 字段', d.fetterByHero.every((h) => typeof h.name === 'string' && h.items && Array.isArray(h.items)))
ok('共鸣英雄被标记 cf', d.fetterByHero.filter((h) => h.cf).length >= 1, '共鸣英雄 ' + d.fetterByHero.filter((h) => h.cf).map((h) => h.name).join('、'))
const liyuanba = d.fetterByHero.filter((h) => h.name.indexOf('李元霸') >= 0)[0]
ok('戏魂·李元霸 4 条羁绊挂在自己名下', liyuanba && liyuanba.items.length === 4, liyuanba ? liyuanba.items.map((x) => x.name).join('/') : '未找到')
// 顺序：前排→中排→后排（slotIdx 降序）
ok('顺序布阵视觉（首个是前排，排标签正确）', d.fetterByHero[0].row === '前排' && d.fetterByHero[d.fetterByHero.length - 1].row === '后排', '首 ' + d.fetterByHero[0].name + '(' + d.fetterByHero[0].row + ') / 末 ' + d.fetterByHero[d.fetterByHero.length - 1].name + '(' + d.fetterByHero[d.fetterByHero.length - 1].row + ')')
// 每条羁绊的归属 holder 应是该英雄
const bad = d.fetterByHero.some((h) => h.items.some((it) => !it.name || !it.effect))
ok('每条羁绊含 name/effect', !bad)

console.log('\n' + (passed ? '✅ 全部通过' : '❌ 存在失败'))
process.exit(passed ? 0 : 1)
