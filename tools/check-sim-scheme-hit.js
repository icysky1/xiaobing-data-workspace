// 实测：模拟器 buildScheme 判定 vs 真值 skillId 档位
const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const ROOT=path.join(__dirname,'..');
const cp=path.join(ROOT,'xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode,collectSide,computeSide,buildScheme,rankPctOf}',LP);
const L=m.exports;
const CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));
const LVMAP={190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8};
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slots(lineup){const ss=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)ss[idx]={...ss[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)ss[idx]={...ss[idx],unit:L.heroCard(hr)}}});return ss}

let hit=0,total=0,miss=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower||!r.attacker||!r.defender)continue;
  if(!r.attacker.lineup||!r.defender.lineup)continue;
  let truthLv=0;
  const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length)truthLv=LVMAP[Object.values(asp)[0].skillId];
  else if(dsp&&Object.keys(dsp).length)truthLv=LVMAP[Object.values(dsp)[0].skillId];
  if(!truthLv)continue;
  total++;
  const truthCaster = (asp&&Object.keys(asp).length)?'ours':'enemy'; // asp=攻方(ours)发动
  // 模拟器判定：复刻 calcAll 第一遍
  const oc=L.collectSide(slots(r.attacker.lineup),110,L.rankPctOf(0),false);
  const ec=L.collectSide(slots(r.defender.lineup),110,L.rankPctOf(0),false);
  const oursRes=L.computeSide(oc,ec.effects);
  const enemyRes=L.computeSide(ec,oc.effects);
  const sOurs=L.buildScheme(oursRes,enemyRes,oc,ec,'我方');
  const sEnemy=L.buildScheme(enemyRes,oursRes,ec,oc,'敌方');
  let simLv=0,simCaster='';
  if(sOurs.info&&sOurs.info.has){simLv=sOurs.info.lv;simCaster='ours';}
  else if(sEnemy.info&&sEnemy.info.has){simLv=sEnemy.info.lv;simCaster='enemy';}
  const ok=(simLv===truthLv)&&(simCaster===truthCaster);
  if(ok)hit++; else miss.push('f'+r._frame+' 真L'+truthLv+'('+truthCaster+') 模拟L'+simLv+'('+simCaster+')');
}
console.log('模拟器军师技判定命中: '+hit+'/'+total);
console.log('未中:');miss.slice(0,45).forEach(x=>console.log('  '+x));
