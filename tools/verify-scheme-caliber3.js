// 决定性验证 v3：用41场 schemePower.skillId 真值标签，暴力搜索比值口径
// 修符号bug：attackFlow 取正号位，defenseFlow 取负号位
const fs = require('fs'), path = require('path'), Module = require('module');
const CAP = path.join(__dirname, 'captures');
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'));

global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return ''; } }; global.getApp = () => ({ globalData: { publicConfig: {} } });
const ROOT = path.join(__dirname, '..');
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm;
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js'); const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP);
const L = m.exports;
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => noToIdx[s.no] = s.idx);
function slots(lineup) {
  const ss = L.makeSlots();
  Object.keys(lineup).forEach(k => { const n = +k, h = lineup[k]; if (!h) return; const idx = noToIdx[n]; if (idx === undefined) return;
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) }; }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) }; } });
  return ss;
}
const LVMAP = { 190001: 1, 190002: 2, 190003: 3, 190004: 4, 190005: 5, 190006: 6, 190007: 7, 190008: 8 };
function tierOf(r) { const p = r * 1000; return p > 833 ? 1 : p > 714 ? 2 : p > 526 ? 3 : p > 400 ? 4 : p > 333 ? 5 : p > 250 ? 6 : p > 200 ? 7 : 8; }
const ratio = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); return hi > 0 ? lo / hi : 0; };

const GROUPS = {
  front: [1, 4, 7, 10, 13, 16],
  mid: [2, 5, 8, 11, 14, 17],
  back: [3, 6, 9, 12, 15, 18],
  all: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],
};
// 阶段取值：entry=preparePower；final=逐快照( skillPower→eraSkillPower→schemePower，按号位符号区分攻守)
function makeGetter(flow, side, stage) {
  const sign = side === 'attack' ? 1 : -1;
  if (stage === 'entry') return (n, attr) => { const p = flow.preparePower[n - 1]; return p ? (attr === 'f' ? p.force : attr === 'i' ? p.iQ : p.force + p.iQ) : 0; };
  // final: 先复制进场，再按号位符号应用快照
  const cur = {};
  for (let i = 0; i < 18; i++) cur[i + 1] = { f: flow.preparePower[i] ? flow.preparePower[i].force : 0, i: flow.preparePower[i] ? flow.preparePower[i].iQ : 0 };
  const applyMap = sp => {
    for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) for (const e of Object.values(sp[rd] || {})) {
      if (!e || !e.targetsNew) continue;
      for (const bs of Object.values(e.targetsNew)) { if (!bs) continue;
        for (const [k, v] of Object.entries(bs)) { const n = +k; if ((n > 0 ? 1 : -1) === sign) { const idx = Math.abs(n); if (cur[idx]) cur[idx] = { f: v.force || 0, i: v.iQ || 0 }; } } }
    }
  };
  applyMap(flow.skillPower); applyMap(flow.eraSkillPower);
  if (stage === 'finalScheme') applyMap(flow.schemePower);
  return (n, attr) => attr === 'f' ? cur[n].f : attr === 'i' ? cur[n].i : cur[n].f + cur[n].i;
}

// 收集场次
const sc = [];
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.attacker || !r.defender) continue;
  if (!r.attacker.lineup || !r.defender.lineup) continue;
  let lv = 0, caster = null;
  const asp = r.attackFlow.schemePower, dsp = r.defenseFlow.schemePower;
  if (asp && Object.keys(asp).length) { const e = Object.values(asp)[0]; lv = LVMAP[e.skillId]; caster = 'attack'; }
  else if (dsp && Object.keys(dsp).length) { const e = Object.values(dsp)[0]; lv = LVMAP[e.skillId]; caster = 'defense'; }
  if (lv) sc.push({ frame: r._frame, lv, caster, r });
}
console.log('有效军师技场次:', sc.length);

const STAGES = ['entry', 'final', 'finalScheme'];
const ATTRS = ['i', 'f', 'fi'];
const results = [];
for (const stage of STAGES) for (const grp of Object.keys(GROUPS)) for (const attr of ATTRS) {
  let hit = 0; const errs = [];
  for (const x of sc) {
    const ga = makeGetter(x.r.attackFlow, 'attack', stage), gd = makeGetter(x.r.defenseFlow, 'defense', stage);
    let a = 0, d = 0;
    for (const n of GROUPS[grp]) { a += ga(n, attr); d += gd(n, attr); }
    const rr = ratio(a, d), t = tierOf(rr);
    if (t === x.lv) hit++;
    errs.push(Math.abs(t - x.lv));
  }
  const avgErr = errs.reduce((a,b)=>a+b,0)/errs.length;
  results.push({ key: stage + '/' + grp + '/' + attr, hit, avgErr });
}
results.sort((a, b) => b.hit - a.hit || a.avgErr - b.avgErr);
console.log('\n按命中率排序（真值档位 vs 口径比值落档，共' + sc.length + '场）:');
for (const r of results.slice(0, 15)) console.log('  ' + r.key.padEnd(26) + ' 命中 ' + r.hit + '/' + sc.length + '  平均档位误差 ' + r.avgErr.toFixed(2));

// 打印最优口径的逐场明细
const best = results[0];
const [stage, grp, attr] = best.key.split('/');
console.log('\n=== 最优口径 ' + best.key + ' 逐场明细 ===');
for (const x of sc) {
  const ga = makeGetter(x.r.attackFlow, 'attack', stage), gd = makeGetter(x.r.defenseFlow, 'defense', stage);
  let a = 0, d = 0; for (const n of GROUPS[grp]) { a += ga(n, attr); d += gd(n, attr); }
  const rr = ratio(a, d), t = tierOf(rr);
  console.log(' f' + x.frame + ' 攻' + a.toFixed(0) + '/守' + d.toFixed(0) + ' 比' + rr.toFixed(3) + ' →L' + t + ' 真L' + x.lv + (t===x.lv?' ✓':' ✗') + ' 发动方' + x.caster);
}
