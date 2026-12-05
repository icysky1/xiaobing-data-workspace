// 全量审计：英雄/神兽/羁绊技能量化覆盖率
// 输出所有落入"未量化/未计入"的技能文本，供逐一核对是否真实遗漏
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const path = require('path')
const fs = require('fs')
const Module = require('module')
const cp = path.join(__dirname, '../xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cp] = cm
const LP = path.join(__dirname, '../xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP
m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={parseDesc,heroesMap,petsData,petAll,petSkillTiers,activeFetters}', LP)
const L = m.exports

const PET_LV = 110

function classify(desc, label, sink) {
  if (!desc || !desc.trim()) return
  const r = L.parseDesc(desc)
  const quant = r.out.filter((e) => (e.sel || {}).kind !== 'plain')
  const plain = r.out.filter((e) => (e.sel || {}).kind === 'plain')
  if (quant.length) sink.ok++
  if (plain.length || r.unq.length) {
    sink.miss++
    plain.forEach((e) => sink.items.push(label + ' | plain: ' + e.raw))
    r.unq.forEach((t) => sink.items.push(label + ' | unq: ' + t))
  }
  // 半量化：同一条 desc 里部分子句量化、部分未量化 —— 单独标
  if (quant.length && (plain.length || r.unq.length)) {
    sink.partial++
    sink.partialItems.push(label + ' | 量化:' + quant.map((e) => e.raw).join(' / ') + ' || 未计:' + [].concat(plain.map((e) => e.raw), r.unq).join(' / '))
  }
}

const heroSink = { ok: 0, miss: 0, items: [], partial: 0, partialItems: [] }
const petSink = { ok: 0, miss: 0, items: [], partial: 0, partialItems: [] }

// 英雄
Object.keys(L.heroesMap).forEach((id) => {
  const h = L.heroesMap[id]
  classify(h.skill && h.skill.desc, '英雄·' + h.name, heroSink)
})

// 神兽：按最高档位文本（覆盖低档需另查）
const petSeen = {}
L.petAll.forEach((p) => {
  if (petSeen[p.id]) return
  petSeen[p.id] = 1
  const tiers = L.petSkillTiers(p, PET_LV)
  tiers.forEach((t) => classify(t.text, '神兽·' + p.name + '(Lv' + t.tier + '/' + t.tiers + ')', petSink))
})

console.log('=== 英雄技能：量化', heroSink.ok, '条 / 未计入', heroSink.miss, '条（半量化', heroSink.partial, '）===')
heroSink.items.forEach((x) => console.log('  ' + x))
console.log('\n=== 神兽技能：量化', petSink.ok, '条 / 未计入', petSink.miss, '条（半量化', petSink.partial, '）===')
petSink.items.forEach((x) => console.log('  ' + x))
console.log('\n=== 半量化明细（一条技能里混有可计与不可计子句）===')
heroSink.partialItems.forEach((x) => console.log('  ' + x))
petSink.partialItems.forEach((x) => console.log('  ' + x))

// 羁绊：从英雄数据收集（激活条件在 activeFetters，这里只审计 effect 文本解析）
{
  const fSink = { ok: 0, miss: 0, items: [], partial: 0, partialItems: [] }
  const seen = {}
  Object.keys(L.heroesMap).forEach((id) => {
    const h = L.heroesMap[id]
    ;(h.fetters || []).forEach((ft) => {
      const k = ft.name + '|' + ft.effect
      if (seen[k]) return
      seen[k] = 1
      classify(ft.effect, '羁绊·' + ft.name + '(' + h.name + ')', fSink)
    })
  })
  console.log('\n=== 羁绊效果：量化', fSink.ok, '条 / 未计入', fSink.miss, '条（半量化', fSink.partial, '）===')
  fSink.items.forEach((x) => console.log('  ' + x))
}
