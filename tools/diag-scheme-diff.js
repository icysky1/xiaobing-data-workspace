// 逐场对比：模拟器 rows.back 中点 vs 客户端 逐号位 skill_intelligence之和
const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const ROOT=path.join(__dirname,'..');
const cp=path.join(ROOT,'xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode,collectSide,computeSide,buildScheme,rankPctOf}',LP);
const L=m.exports;
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'captures/replay_battles_1210b.json'),'utf8'));
const LVMAP={190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8};
const BACKS=[3,6,9,12,15,18];
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slots(lineup){const ss=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)ss[idx]={...ss[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)ss[idx]={...ss[idx],unit:L.heroCard(hr)}}});return ss}
function truthBackI(flow){const cur={};for(let i=0;i<18;i++)cur[i+1]=flow.preparePower[i]?flow.preparePower[i].iQ:0;
  const apply=sp=>{for(const rd of Object.keys(sp||{}).sort((a,b)=>+a-+b))for(const ent of Object.values(sp[rd]||{})){if(!ent||!ent.targetsNew)continue;for(const bs of Object.values(ent.targetsNew)){if(!bs)continue;for(const [k,v] of Object.entries(bs)){const n=+k;if(n>0&&cur[n]!=null&&v&&typeof v==='object')cur[n]=v.iQ||0;}}}};
  apply(flow.skillPower);apply(flow.eraSkillPower);
  return BACKS.reduce((s,n)=>s+Math.round(cur[n]||0),0);}
function tierOf(r){const p=r*1000;return p>=833?1:p>=714?2:p>=526?3:p>=400?4:p>=333?5:p>=250?6:p>=200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};

console.log('frame | 真档 | 真后排比(攻/守) | 模拟后排中点(攻/守) | 模拟比 | 备注');
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower||!r.attacker||!r.defender||!r.attacker.lineup||!r.defender.lineup)continue;
  let truthLv=0;const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length)truthLv=LVMAP[Object.values(asp)[0].skillId];
  else if(dsp&&Object.keys(dsp).length)truthLv=LVMAP[Object.values(dsp)[0].skillId];
  if(!truthLv)continue;
  const ta=truthBackI(r.attackFlow),td=truthBackI(r.defenseFlow);
  const oc=L.collectSide(slots(r.attacker.lineup),110,L.rankPctOf(0),false);
  const ec=L.collectSide(slots(r.defender.lineup),110,L.rankPctOf(0),false);
  const or=L.computeSide(oc,ec.effects), er=L.computeSide(ec,oc.effects);
  const so=(or.rows.back.min+or.rows.back.max)/2, se=(er.rows.back.min+er.rows.back.max)/2;
  const tTruth=tierOf(ratio(ta,td)), tSim=tierOf(ratio(so,se));
  const bad=(tTruth!==truthLv||tSim!==truthLv)?'★':((tSim!==tTruth)?'~':'');
  if(bad||tTruth!==truthLv||tSim!==truthLv){
    console.log('f'+String(r._frame).padStart(3)+' | L'+truthLv+' | '+ta+'/'+td+'='+(ratio(ta,td)*1000).toFixed(0)+'‰L'+tTruth+' | '+so.toFixed(0)+'/'+se.toFixed(0)+'='+(ratio(so,se)*1000).toFixed(0)+'‰L'+tSim+' | '+bad);
  }
}
