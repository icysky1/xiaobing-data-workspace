// 彻底对账：回放里 finalPower[2] 是军师判定前还是判定后的值？
// 用 41 场真 skillId 标签，比较三种口径命中率 + 边界归属
const fs=require('fs'),path=require('path');
const CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));
const LVMAP={190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8};
const BACKS=[3,6,9,12,15,18];
// 档位判定：千分比区间。配置 [833,1000]L1 [714,833]L2 ... [200,250]L7 [~ ,200]L8
// 边界用下界包含： x>=833→L1, x>=714→L2 ... x>=200→L7, else L8
function tierOf(r){const p=r*1000;return p>=833?1:p>=714?2:p>=526?3:p>=400?4:p>=333?5:p>=250?6:p>=200?7:8;}
// 也测试严格大于版本
function tierGt(r){const p=r*1000;return p>833?1:p>714?2:p>526?3:p>400?4:p>333?5:p>250?6:p>200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};
// 军师前后排Σi（应用 skill+era 快照到自己人正号位）
function preSchemeBackI(flow){
  const cur={};for(let i=0;i<18;i++)cur[i+1]={i:flow.preparePower[i]?flow.preparePower[i].iQ:0};
  const apply=sp=>{for(const rd of Object.keys(sp||{}).sort((a,b)=>+a-+b))for(const ent of Object.values(sp[rd]||{})){
    if(!ent||!ent.targetsNew)continue;for(const bs of Object.values(ent.targetsNew)){if(!bs)continue;
      for(const [k,v] of Object.entries(bs)){const n=+k;if(n>0&&cur[n]&&v&&typeof v==='object')cur[n]={i:v.iQ||0};}}}};
  apply(flow.skillPower);apply(flow.eraSkillPower);
  let s=0;for(const n of BACKS)s+=cur[n].i;return s;
}
const sc=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower)continue;
  let lv=0,caster='';
  const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length){lv=LVMAP[Object.values(asp)[0].skillId];caster='攻';}
  else if(dsp&&Object.keys(dsp).length){lv=LVMAP[Object.values(dsp)[0].skillId];caster='守';}
  if(lv)sc.push({frame:r._frame,lv,caster,r});
}
console.log('军师技触发场次:',sc.length,' 档位分布:',JSON.stringify(sc.reduce((o,x)=>(o['L'+x.lv]=(o['L'+x.lv]||0)+1,o),{})));

const cols=[
  ['finalPower[2]',x=>[x.r.attackFlow.finalPower[2],x.r.defenseFlow.finalPower[2]]],
  ['军师前Σi',x=>[preSchemeBackI(x.r.attackFlow),preSchemeBackI(x.r.defenseFlow)]],
  ['进场Σi',x=>{const s=f=>BACKS.reduce((a,n)=>a+(f.preparePower[n-1]?f.preparePower[n-1].iQ:0),0);return [s(x.r.attackFlow),s(x.r.defenseFlow)]}],
];
for(const tierFn of [tierOf,tierGt]){
  console.log('\n########## 档位判定 '+(tierFn===tierOf?'[下界含>=]':'[严格>]')+' ##########');
  for(const [name,fn] of cols){
    let hit=0;const byLv={};
    for(const x of sc){const [a,d]=fn(x);const rr=ratio(a,d),t=tierFn(rr);if(t===x.lv)hit++;(byLv['L'+x.lv]=byLv['L'+x.lv]||[]).push(t);}
    console.log('【'+name+'】 '+hit+'/'+sc.length+'  分档:'+Object.keys(byLv).sort((a,b)=>+a.slice(1)-+b.slice(1)).map(lv=>lv+':'+(byLv[lv].filter(t=>('L'+t)===lv).length)+'/'+byLv[lv].length).join(' '));
  }
}
// 关键：finalPower[2] 是否 = 军师前Σi？列出被削方的差异
console.log('\n=== 被削方：finalΣi vs 军师前Σi（看final是否被削减压低）===');
for(const x of sc){
  const af=x.r.attackFlow.finalPower[2],df=x.r.defenseFlow.finalPower[2];
  const ap=preSchemeBackI(x.r.attackFlow),dp=preSchemeBackI(x.r.defenseFlow);
  // 发动方不被削，被削方 final<军师前
  if(x.caster==='攻'){const dd=ap-df;if(Math.abs(dd)>30)console.log('f'+x.frame+' L'+x.lv+' 攻发动→守被削: 守finalΣi='+df.toFixed(0)+' 守军师前Σi='+dp.toFixed(0)+' 差'+(dp-df).toFixed(0));}
  else{const dd=dp-af;if(Math.abs(dd)>30)console.log('f'+x.frame+' L'+x.lv+' 守发动→攻被削: 攻finalΣi='+af.toFixed(0)+' 攻军师前Σi='+ap.toFixed(0)+' 差'+(ap-af).toFixed(0));}
}
