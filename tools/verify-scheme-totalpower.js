// 假设：军师技档位 = 画面显示的双方「总战力」之比（小/大）
// 画面例：15786 vs 8254 → 8254/15786=523‰ → L4 [400,526)
const fs=require('fs'),path=require('path');
const CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));
const LVMAP={190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8};
function tierOf(r){const p=r*1000;return p>=833?1:p>=714?2:p>=526?3:p>=400?4:p>=333?5:p>=250?6:p>=200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};

const sc=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower)continue;
  let lv=0;const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length)lv=LVMAP[Object.values(asp)[0].skillId];
  else if(dsp&&Object.keys(dsp).length)lv=LVMAP[Object.values(dsp)[0].skillId];
  if(lv)sc.push({frame:r._frame,lv,r});
}

const cands=[
  ['flow.power',x=>[x.r.attackFlow.power,x.r.defenseFlow.power]],
  ['attacker.power',x=>[x.r.attacker.power,x.r.defender.power]],
  ['attacker.allPower',x=>[x.r.attacker.allPower,x.r.defender.allPower]],
  ['flow.gatherPower',x=>[x.r.attackFlow.gatherPower,x.r.defenseFlow.gatherPower]],
  ['finalPower总和',x=>[x.r.attackFlow.finalPower.reduce((a,b)=>a+b,0),x.r.defenseFlow.finalPower.reduce((a,b)=>a+b,0)]],
];
for(const [name,fn] of cands){
  let hit=0;const byLv={};
  for(const x of sc){const [a,d]=fn(x);const rr=ratio(a,d),t=tierOf(rr);if(t===x.lv)hit++;(byLv['L'+x.lv]=byLv['L'+x.lv]||[]).push({t,rr});}
  console.log('【'+name+'】 '+hit+'/'+sc.length+'  '+Object.keys(byLv).sort((a,b)=>+a.slice(1)-+b.slice(1)).map(lv=>lv+':'+(byLv[lv].filter(x=>x.t===+lv.slice(1)).length)+'/'+byLv[lv].length).join(' '));
}
console.log('\n=== f437 详查（图上15786vs8254→L4）===');
const f=sc.find(x=>x.frame===437);
for(const [name,fn] of cands){const [a,d]=fn(f);console.log(' '+name+': '+a+' vs '+d+' → 比'+(ratio(a,d)*1000).toFixed(0)+'‰ → L'+tierOf(ratio(a,d))+' (真L'+f.lv+')');}
