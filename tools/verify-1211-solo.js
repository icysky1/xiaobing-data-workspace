// 用新抓的3场回放验证：单挑-50%是否让模拟前排更接近真值
const fs=require('fs'),path=require('path'),Module=require('module')
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return''}};global.getApp=()=>({globalData:{publicConfig:{}}})
const ROOT=path.join(__dirname,'..')
const cp=path.join(ROOT,'xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm
const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js')
const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',LP)
const L=m.exports,SIM=require(path.join(ROOT,'xiaobing-data/utils/battleSim.js'))
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'captures/replay_battles_1211.json'),'utf8'))
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>{noToIdx[s.no]=s.idx})
function slots(lineup){const ss=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)ss[idx]={...ss[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)ss[idx]={...ss[idx],unit:L.heroCard(hr)}}});return ss}
// 神兽等级：攻方鸣蛇90，守方人鱼45（从技能反推）
const PLO=90,PLE=45
const N=40
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower||!r.defender||!r.defender.lineup)continue
  if(!r.attackFlow.finalPower[0])continue
  const bs=L.buildBattleSides(slots(r.attacker.lineup),slots(r.defender.lineup),PLO,PLE,0,0)
  const pA=SIM.prepare(bs.ours),pB=SIM.prepare(bs.enemy)
  const avg=(solo)=>{let s=0;for(let i=0;i<N;i++)s+=SIM.runOnce(pA,pB,{roll:0,solo}).ours.front;return s/N}
  const fS=avg(true),fN=avg(false)
  const truth=r.attackFlow.finalPower[0]
  console.log('frame'+String(r._frame).padEnd(4),'真前排',String(Math.round(truth)).padEnd(6),
    '含单挑',String(Math.round(fS)).padEnd(6),'('+(Math.abs(fS/truth-1)*100).toFixed(1)+'%)',
    '不含',String(Math.round(fN)).padEnd(6),'('+(Math.abs(fN/truth-1)*100).toFixed(1)+'%)')
}
