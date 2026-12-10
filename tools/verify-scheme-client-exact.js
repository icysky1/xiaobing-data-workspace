// 精确复刻客户端 getBackBattleNum 口径：
//   后排号位(3,6,9,12,15,18) 的 skill_intelligence 之和
//   state>=skill 时用 skill_intelligence（= prepare iQ + 英雄技 + 时代技快照），军师技前
// 比值 = min/max，落入千分比档位
const fs=require('fs'),path=require('path');
const CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));
const LVMAP={190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8};
// 客户端 backPostion 需确认。先试 [3,6,9,12,15,18]；也可能是别的6个号位
const BACK_CANDIDATES={
  '3,6,9,12,15,18':[3,6,9,12,15,18],
  '1,2,3 类后三':[16,17,18],
};
function tierOf(r){const p=r*1000;return p>=833?1:p>=714?2:p>=526?3:p>=400?4:p>=333?5:p>=250?6:p>=200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};

function backSkillI(flow,BACKS,stage){
  const cur={};for(let i=0;i<18;i++)cur[i+1]=flow.preparePower[i]?flow.preparePower[i].iQ:0;
  const apply=sp=>{for(const rd of Object.keys(sp||{}).sort((a,b)=>+a-+b))for(const ent of Object.values(sp[rd]||{})){
    if(!ent||!ent.targetsNew)continue;for(const bs of Object.values(ent.targetsNew)){if(!bs)continue;
      for(const [k,v] of Object.entries(bs)){const n=+k;if(n>0&&cur[n]!=null&&v&&typeof v==='object')cur[n]=v.iQ||0;}}}};
  apply(flow.skillPower);apply(flow.eraSkillPower);
  if(stage==='after')apply(flow.schemePower);
  let s=0;for(const n of BACKS)s+=Math.round(cur[n]||0);return s;
}
const sc=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower)continue;
  let lv=0;const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length)lv=LVMAP[Object.values(asp)[0].skillId];
  else if(dsp&&Object.keys(dsp).length)lv=LVMAP[Object.values(dsp)[0].skillId];
  if(lv)sc.push({frame:r._frame,lv,r});
}
for(const [bname,BACKS] of Object.entries(BACK_CANDIDATES)){
  for(const stage of ['before','after']){
    let hit=0;const miss=[];
    for(const x of sc){const a=backSkillI(x.r.attackFlow,BACKS,stage),d=backSkillI(x.r.defenseFlow,BACKS,stage);
      const rr=ratio(a,d),t=tierOf(rr);if(t===x.lv)hit++;else miss.push('f'+x.frame+' L'+x.lv+'→L'+t+'('+(rr*1000).toFixed(0)+'‰)');}
    console.log('【后排'+bname+' '+stage+'】 '+hit+'/'+sc.length);
    if(miss.length)console.log('  未中:',miss.join(' '));
  }
}
