// 军师技档位比值口径 - 符号修正版
// 客户端规则：attackFlow 正号位=攻方自己人(leftHeros)，负号=守方
//            defenseFlow 正号位=守方自己人(rightHeros)，负号=攻方
// 即两个 flow 的"自己人"号位都是【正号】
const fs = require('fs'), path = require('path');
const CAP = path.join(__dirname, 'captures');
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'));
const LVMAP = { 190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8 };
function tierOf(r){const p=r*1000;return p>833?1:p>714?2:p>526?3:p>400?4:p>333?5:p>250?6:p>200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};
const BACKS=[3,6,9,12,15,18];

// 应用快照到自己人（正号位）。stage: 'noScheme'=skill+era, 'withScheme'=skill+era+scheme
function backSum(flow, stage){
  const cur={};for(let i=0;i<18;i++)cur[i+1]={f:flow.preparePower[i]?flow.preparePower[i].force:0,i:flow.preparePower[i]?flow.preparePower[i].iQ:0};
  const apply=sp=>{
    for(const rd of Object.keys(sp||{}).sort((a,b)=>+a-+b)) for(const ent of Object.values(sp[rd]||{})){
      if(!ent||!ent.targetsNew)continue;
      for(const bs of Object.values(ent.targetsNew)){ if(!bs)continue;
        for(const [k,v] of Object.entries(bs)){ const n=+k; if(n>0 && cur[n] && v && typeof v==='object'){ cur[n]={f:v.force||0,i:v.iQ||0}; } }
      }
    }
  };
  apply(flow.skillPower); apply(flow.eraSkillPower);
  if(stage==='withScheme')apply(flow.schemePower);
  let s=0;for(const n of BACKS)s+=cur[n].i;return s;
}
function entryBackI(flow){let s=0;for(const n of BACKS){const p=flow.preparePower[n-1];if(p)s+=p.iQ;}return s;}

const sc=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower)continue;
  let lv=0;const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length)lv=LVMAP[Object.values(asp)[0].skillId];
  else if(dsp&&Object.keys(dsp).length)lv=LVMAP[Object.values(dsp)[0].skillId];
  if(lv)sc.push({frame:r._frame,lv,r});
}

for(const [name,fn] of [
  ['军师前 Σi(skill+era)',f=>backSum(f,'noScheme')],
  ['军师后 Σi(+scheme)',f=>backSum(f,'withScheme')],
  ['final Σi',f=>f.finalPower[2]],
  ['进场 Σi',entryBackI],
]){
  let hit=0;const byLv={};
  for(const x of sc){
    const a=fn(x.r.attackFlow),d=fn(x.r.defenseFlow);
    const rr=ratio(a,d),t=tierOf(rr);
    if(t===x.lv)hit++;
    (byLv['L'+x.lv]=byLv['L'+x.lv]||[]).push({rr,t,lv:x.lv});
  }
  console.log('\n【'+name+'】 '+hit+'/'+sc.length);
  for(const lv of Object.keys(byLv).sort((a,b)=>+a.slice(1)-+b.slice(1))){
    const arr=byLv[lv],h=arr.filter(x=>x.t===x.lv).length;
    console.log('  '+lv+': '+h+'/'+arr.length+' 比值['+arr.map(x=>(x.rr*1000).toFixed(0)).join(',')+']');
  }
}
