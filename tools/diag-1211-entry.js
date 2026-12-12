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
const r=data.filter(x=>x._frame===42)[0]
const bs=L.buildBattleSides(slots(r.attacker.lineup),slots(r.defender.lineup),90,45,0,0)
console.log('=== buildBattleSides 参数 petLvOurs=90 petLvEnemy=45 ===')
console.log('模拟单位数',bs.ours.units.length,'skills',bs.ours.skills.length)
const pA=SIM.prepare(bs.ours)
let out=null
SIM.runOnce(pA,SIM.prepare(bs.enemy),{roll:0,onPreScheme:(A)=>{
  console.log('=== onPreScheme 时刻 我方前排单位武力 ===')
  A.units.forEach(u=>{if(u.row==='front')console.log('  no',u.slot,u.name,'i0(进场)',Math.round(u.f0||0),'cur',Math.round(SIM.curForce(u)))})
}})
const pp=r.attackFlow.preparePower
console.log('=== 真值 preparePower 前排 ===')
for(const i of [0,3,6,9,12,15])console.log('  号位',i+1,'F',Math.round(pp[i]?pp[i].force:0))
