// 评估：现有41场回放数据，是否足够支撑两项改进
//  A) 军师技比值按回放真值口径反推
//  B) 战力区间 roll 复现真值波动
const fs = require('fs'), path = require('path'), Module = require('module');
const CAP = path.join(__dirname, 'captures');
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'));
const valid = data.filter(r => r.attackFlow && r.attackFlow.finalPower);
console.log('总场次', data.length, ' 有效场次(finalPower齐)', valid.length);

// ============ A. 军师技触发充分性 ============
console.log('\n================ A. 军师技 ================');
const sc = [];
for (const r of valid) {
  const sa = r.attackFlow.schemeAddition || 0, sd = r.defenseFlow.schemeAddition || 0;
  if (sa || sd) sc.push({ frame: r._frame, sa, sd, r });
}
console.log('有军师技标记场次:', sc.length, '/', valid.length);
const dist = {};
sc.forEach(b => { const k = '攻' + b.sa + '/守' + b.sd; dist[k] = (dist[k] || 0) + 1; });
console.log('标记值分布:', JSON.stringify(dist));

function finalSnap(flow) {
  const cur = {};
  for (let i = 0; i < 18; i++) cur[i + 1] = { f: flow.preparePower[i] ? flow.preparePower[i].force : 0, i: flow.preparePower[i] ? flow.preparePower[i].iQ : 0 };
  const ap = sp => {
    for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b))
      for (const e of sp[rd])
        for (const bs of Object.values(e.targetsNew || {}))
          for (const [ns, v] of Object.entries(bs)) { const n = +ns; if (cur[n]) cur[n] = { f: v.force || 0, i: v.iQ || 0 }; }
  };
  ap(flow.skillPower); ap(flow.eraSkillPower);
  return cur;
}
console.log('\n军师技场次-被削方后排 进场→最终 倍率(试图反推削减档位):');
const cutRatios = {};
for (const b of sc) {
  const attackerCast = b.sa !== 0; // sa非空=攻方发动→削守方; sd非空=守方发动→削攻方
  const victim = attackerCast ? b.r.defenseFlow : b.r.attackFlow;
  const fin = finalSnap(victim);
  const backs = [3, 6, 9, 12, 15, 18];
  const ratios = backs.map(n => { const p = victim.preparePower[n - 1]; return (p && p.iQ) ? fin[n].i / p.iQ : null; }).filter(x => x !== null);
  if (!ratios.length) continue;
  const avg = ratios.reduce((a, c) => a + c, 0) / ratios.length;
  const tag = attackerCast ? ('守被削,标记' + b.sa) : ('攻被削,标记' + b.sd);
  // 削减键：看倍率落在哪个档
  console.log(' frame' + b.frame + ' ' + tag.padEnd(16) + ' 后排I倍率 ' + ratios.map(x => x.toFixed(3)).join(',') + ' 均' + avg.toFixed(3));
  const bucket = avg.toFixed(2);
  cutRatios[bucket] = (cutRatios[bucket] || 0) + 1;
}
console.log('\n削减倍率分布(反推档位多样性):', JSON.stringify(cutRatios));

// ============ B. roll 建模样本 ============
console.log('\n================ B. roll 建模 ================');
const heroCnt = {};
for (const r of valid) {
  for (const side of ['attacker', 'defender']) {
    const lu = (r[side] && r[side].lineup) || {};
    for (const h of Object.values(lu)) if (h) heroCnt[h] = (heroCnt[h] || 0) + 1;
  }
}
const cntDist = {};
Object.values(heroCnt).forEach(c => { cntDist[c] = (cntDist[c] || 0) + 1; });
console.log('英雄出现次数分布(次数:英雄个数):', JSON.stringify(cntDist));
console.log('出现>=3次的英雄数:', Object.values(heroCnt).filter(c => c >= 3).length);
console.log('出现>=5次的英雄数:', Object.values(heroCnt).filter(c => c >= 5).length);

const groups = {};
for (const r of valid) {
  const sig = JSON.stringify(r.attacker.lineup) + '|' + JSON.stringify(r.defender.lineup);
  (groups[sig] = groups[sig] || []).push(r);
}
const gd = Object.values(groups).sort((a, b) => b.length - a.length);
const repeat = gd.filter(g => g.length >= 2);
console.log('\n完全相同对阵(双方阵容一致)的重复组:', repeat.length, ' 其中>=3场:', repeat.filter(g => g.length >= 3).length);
console.log('最大重复组场次:', gd[0] ? gd[0].length : 0);
for (const g of gd.slice(0, 4)) {
  const frames = g.map(r => r._frame).join(',');
  const lu = g[0].attacker.lineup;
  for (const n of [1, 2, 5]) {
    const h = lu[n]; if (!h) continue;
    const vals = g.map(r => r.attackFlow.preparePower[n - 1] ? r.attackFlow.preparePower[n - 1].force.toFixed(1) : '-');
    console.log('  组[' + frames + '] 号' + n + ' hero' + h + ' 进场F: ' + vals.join('/'));
  }
}

// ============ C. roll 比值样本量（真值进场 / 模拟器f0）============
console.log('\n================ C. roll比值样本量 ================');
try {
  global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return ''; } }; global.getApp = () => ({ globalData: { publicConfig: {} } });
  const ROOT = path.join(__dirname, '..');
  const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm;
  const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js'); const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP));
  m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP);
  const L = m.exports; const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'));
  const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => noToIdx[s.no] = s.idx);
  function slots(lineup) {
    const ss = L.makeSlots();
    Object.keys(lineup).forEach(k => { const n = +k, h = lineup[k]; if (!h) return; const idx = noToIdx[n]; if (idx === undefined) return;
      if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) }; }
      else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) }; } });
    return ss;
  }
  const ratios = [];
  for (const r of valid) {
    const sides = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0);
    const res = battle.runOnce(sides.ours, sides.enemy, { debug: 1, solo: false, instant: false });
    for (let n = 1; n <= 18; n++) {
      const hid = r.attacker.lineup[n]; if (!hid) continue;
      const u = res.units.ours.find(x => x.slot === n); const p = r.attackFlow.preparePower[n - 1];
      if (!u || !p || !p.force || !u.f0) continue;
      ratios.push({ f: p.force / u.f0, i: p.iQ / (u.i0 || 1), row: n % 3 === 1 ? '前' : n % 3 === 2 ? '中' : '后' });
    }
  }
  console.log('有效 roll 比值样本数(真值进场/模拟f0):', ratios.length);
  for (const row of ['前', '中', '后']) {
    const arr = ratios.filter(x => x.row === row).map(x => x.f).sort((a, b) => a - b);
    if (!arr.length) continue;
    const q = p => arr[Math.floor(p * (arr.length - 1))];
    console.log(' ' + row + '排 F比值: min=' + q(0).toFixed(3) + ' p10=' + q(.1).toFixed(3) + ' 中位=' + q(.5).toFixed(3) + ' p90=' + q(.9).toFixed(3) + ' max=' + q(1).toFixed(3) + ' (n=' + arr.length + ')');
  }
} catch (e) { console.log(' roll比值统计失败:', e.message); }
