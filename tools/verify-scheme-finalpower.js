// 用真值 finalPower（结算后三排）作为军师技比值输入，暴力找口径
// finalPower=[前排(Σf×1.5), 中排(Σf+Σi), 后排(Σi)]
const fs = require('fs'), path = require('path');
const CAP = path.join(__dirname, 'captures');
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'));
const LVMAP = { 190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8 };
function tierOf(r){const p=r*1000;return p>833?1:p>714?2:p>526?3:p>400?4:p>333?5:p>250?6:p>200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};

const sc=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower)continue;
  let lv=0,caster=null;
  const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length){lv=LVMAP[Object.values(asp)[0].skillId];caster='attack';}
  else if(dsp&&Object.keys(dsp).length){lv=LVMAP[Object.values(dsp)[0].skillId];caster='defense';}
  if(lv)sc.push({frame:r._frame,lv,caster,r});
}
console.log('场次:',sc.length);

// 进场后排智力（preparePower 号3,6,9,12,15,18）
function entryBackI(flow){let s=0;for(const n of [3,6,9,12,15,18]){const p=flow.preparePower[n-1];if(p)s+=p.iQ;}return s;}
function entryFrontF(flow){let s=0;for(const n of [1,4,7,10,13,16]){const p=flow.preparePower[n-1];if(p)s+=p.force;}return s;}
function entryAllI(flow){let s=0;for(let n=1;n<=18;n++){const p=flow.preparePower[n-1];if(p)s+=p.iQ;}return s;}

const CASES=[
  {n:'final后排(Σi)',fn:(f)=>f.finalPower[2]},
  {n:'final中排(Σf+Σi)',fn:(f)=>f.finalPower[1]},
  {n:'final前排(Σf×1.5)',fn:(f)=>f.finalPower[0]},
  {n:'final三排和',fn:(f)=>f.finalPower.reduce((a,b)=>a+b,0)},
  {n:'进场后排i',fn:entryBackI},
  {n:'进场前排f',fn:entryFrontF},
  {n:'进场全体i',fn:entryAllI},
];
for(const c of CASES){
  let hit=0;const det=[];
  for(const x of sc){
    const a=c.fn(x.r.attackFlow),d=c.fn(x.r.defenseFlow);
    const rr=ratio(a,d),t=tierOf(rr);
    if(t===x.lv)hit++;
    det.push({f:x.frame,rr,t,lv:x.lv});
  }
  console.log('\n【'+c.n+'】'+hit+'/'+sc.length);
  // 分组看命中：按真值档位
  const byLv={};for(const d of det){(byLv['L'+d.lv]=byLv['L'+d.lv]||[]).push(d);}
  for(const lv of Object.keys(byLv).sort((a,b)=>+a.slice(1)-+b.slice(1))){
    const arr=byLv[lv];const h=arr.filter(d=>d.t===d.lv).length;
    const rrs=arr.map(d=>d.rr.toFixed(2)).join(',');
    console.log('  '+lv+': '+h+'/'+arr.length+' 比值['+rrs+']');
  }
}
