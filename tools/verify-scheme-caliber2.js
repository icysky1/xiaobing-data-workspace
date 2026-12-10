// 决定性验证：用 schemePower.skillId 作为真实档位标签，反推比值口径
// 档位映射 190001..190008 -> Lv1..Lv8
// triggerCodition(‰, 小/大比值): Lv1>833 Lv2>714 Lv3>526 Lv4>400 Lv5>333 Lv6>250 Lv7>200 Lv8<=200
const fs = require('fs'), path = require('path'), Module = require('module');
const CAP = path.join(__dirname, 'captures');
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'));
const byFrame = {}; data.forEach(r => byFrame[r._frame] = r);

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
const BACKS = [3, 6, 9, 12, 15, 18], ALL = [];
for (let i = 1; i <= 18; i++) ALL.push(i);
const LVMAP = { 190001: 1, 190002: 2, 190003: 3, 190004: 4, 190005: 5, 190006: 6, 190007: 7, 190008: 8 };
function tierOf(r) { const p = r * 1000; return p > 833 ? 1 : p > 714 ? 2 : p > 526 ? 3 : p > 400 ? 4 : p > 333 ? 5 : p > 250 ? 6 : p > 200 ? 7 : 8; }

// 多种口径算一方后排/全体武智（snapshot 语义）
function snapshot(flow, includeScheme) {
  const cur = {}; for (let i = 0; i < 18; i++) cur[i + 1] = { f: flow.preparePower[i] ? flow.preparePower[i].force : 0, i: flow.preparePower[i] ? flow.preparePower[i].iQ : 0 };
  const ap = sp => { for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) for (const e of Object.values(sp[rd] || {})) { if (!e || !e.targetsNew) continue; for (const bs of Object.values(e.targetsNew)) { if (!bs) continue; for (const [ns, v] of Object.entries(bs)) { const n = Math.abs(+ns); if (cur[n]) cur[n] = { f: v.force || 0, i: v.iQ || 0 }; } } } };
  ap(flow.skillPower); ap(flow.eraSkillPower);
  if (includeScheme) ap(flow.schemePower);
  return cur;
}
function agg(cur, ns, field) { let s = 0; for (const n of ns) s += field === 'fi' ? cur[n].f + cur[n].i : cur[field === 'iQ' ? 'i' : 'f']; return s; }
const ratio = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); return hi > 0 ? lo / hi : 0; };

// 找所有有军师技的场次
const sc = [];
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower) continue;
  let caster = null, victim = null, skillId = 0, lv = 0;
  const asp = r.attackFlow.schemePower;
  const dsp = r.defenseFlow.schemePower;
  if (asp && Object.keys(asp).length) { const e = Object.values(asp)[0]; skillId = e.skillId; lv = LVMAP[skillId]; caster = 'attack'; victim = 'defense'; }
  else if (dsp && Object.keys(dsp).length) { const e = Object.values(dsp)[0]; skillId = e.skillId; lv = LVMAP[skillId]; caster = 'defense'; victim = 'attack'; }
  if (lv) sc.push({ frame: r._frame, caster, victim, skillId, lv, r });
}
console.log('军师技触发场次:', sc.length, ' 分档:', sc.map(x => 'f' + x.frame + '=Lv' + x.lv).join(' '));

// 对每场，测试各口径
const CASES = [
  { name: '后排智·进场', f: (r, side) => agg(snapshot(r[side + 'Flow'], false) && ({}), BACKS, 'iQ'), useEntry: true },
];
// 手写更清晰的口径函数
function mEntry(r, side, ns, field) { let s = 0; for (const n of ns) { const p = r[side + 'Flow'].preparePower[n - 1]; if (p) s += field === 'fi' ? p.force + p.iQ : (field === 'iQ' ? p.iQ : p.force); } return s; }
function mSnap(r, side, ns, field, withScheme) { const c = snapshot(r[side + 'Flow'], withScheme); return agg(c, ns, field); }
function mStatic(sides, side, ns) { const rows = sides.res[side].rows; // rows.back = [min,max] 智力? 需确认结构
  return (rows.back[0] + rows.back[1]) / 2; }

const calib = [
  { n: '后排智·进场', fn: (r, sides, s) => mEntry(r, s, BACKS, 'iQ') },
  { n: '后排智·结算(不含军师)', fn: (r, sides, s) => mSnap(r, s, BACKS, 'iQ', false) },
  { n: '后排智·结算(含军师)', fn: (r, sides, s) => mSnap(r, s, BACKS, 'iQ', true) },
  { n: '后排武智和·进场', fn: (r, sides, s) => mEntry(r, s, BACKS, 'fi') },
  { n: '后排武智和·结算', fn: (r, sides, s) => mSnap(r, s, BACKS, 'fi', false) },
  { n: '全体智·进场', fn: (r, sides, s) => mEntry(r, s, ALL, 'iQ') },
  { n: '全体智·结算', fn: (r, sides, s) => mSnap(r, s, ALL, 'iQ', false) },
  { n: '全体武智和·进场', fn: (r, sides, s) => mEntry(r, s, ALL, 'fi') },
  { n: '全体武智和·结算', fn: (r, sides, s) => mSnap(r, s, ALL, 'fi', false) },
];

console.log('\n各口径命中率（真值档位 vs 口径算比值落档）:');
for (const c of calib) {
  let hit = 0; const detail = [];
  for (const x of sc) {
    if (!x.r.attacker || !x.r.defender || !x.r.attacker.lineup || !x.r.defender.lineup) continue;
    const sides = L.buildBattleSides(slots(x.r.attacker.lineup), slots(x.r.defender.lineup), 110, 110, 0, 0);
    const a = c.fn(x.r, sides, 'attack'), d = c.fn(x.r, sides, 'defense');
    const rr = ratio(a, d), t = tierOf(rr);
    if (t === x.lv) hit++;
    detail.push('f' + x.frame + ':' + rr.toFixed(3) + '→L' + t + (t === x.lv ? '✓' : '(真L' + x.lv + ')'));
  }
  console.log('\n 【' + c.n + '】 ' + hit + '/' + sc.length + ' 命中');
  console.log('   ' + detail.join('  '));
}
