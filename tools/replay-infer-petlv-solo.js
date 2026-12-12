// 从回放数据反推神兽等级 + 识别单挑（2026-12-11 实锤方法）
// 神兽技能 skillId 分档，每档对应 unlockLevels[i]，回放 skillPower 里的 skillId 直接锁定等级下界。
// 单挑字段 soloNew/soloAfter：正键=我方号位，负键=敌方号位；soloAfter 是败者武力减半后的值。
const fs = require('fs'), path = require('path')
const PETS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'pets.json'), 'utf8'))
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures', 'replay_battles_1211_full.json'), 'utf8'))

// skillId -> {pet, level, desc}
const SKILL2 = {}
for (const pid in PETS) {
  const p = PETS[pid]
  ;(p.skillGroups || []).forEach(g => {
    g.skills.forEach((s, i) => {
      SKILL2[s.id] = { pet: p.name, petId: pid, level: g.unlockLevels[i], desc: s.desc }
    })
  })
}
const FRONT = [1, 4, 7, 10, 13, 16]
const noToRow = {}; FRONT.forEach(n => noToRow[n] = 'front')
;[2, 5, 8, 11, 14, 17].forEach(n => noToRow[n] = 'mid')
;[3, 6, 9, 12, 15, 18].forEach(n => noToRow[n] = 'back')

for (const r of data) {
  const d = r.detail || r
  console.log('\n=== frame', r._frame, 'reportId', r.reportId, '===')
  for (const [side, fl, bv] of [['攻', d.attackFlow, r.attacker], ['守', d.defenseFlow, r.defender]]) {
    if (!fl) continue
    const lu = (bv && bv.lineup) || {}
    // 阵容里的神兽
    const petSlots = Object.keys(lu).filter(no => PETS[String(lu[no])])
    // 该侧命中的神兽技能档
    const hits = []
    const sp = fl.skillPower || {}
    for (const rd in sp) {
      for (const e of (sp[rd] || [])) {
        const s = SKILL2[e.skillId]
        if (s && petSlots.some(no => PETS[String(lu[no])].name === s.pet)) hits.push(s)
      }
    }
    const byPet = {}
    hits.forEach(s => {
      byPet[s.pet] = byPet[s.pet] || { lv: 0, skills: [] }
      byPet[s.pet].lv = Math.max(byPet[s.pet].lv, s.level)
      byPet[s.pet].skills.push(s.level + '级:' + s.desc.split('，')[0])
    })
    const summary = Object.keys(byPet).map(name => name + '≥' + byPet[name].lv + '级 [' + byPet[name].skills.join(' / ') + ']').join('; ')
    console.log(' ', side, '神兽等级:', summary || '(无神兽技能命中 → 秒杀或未释放)')
  }
  const solo = d.soloNew
  const soloAfter = d.soloAfter
  if (solo && Object.keys(solo).length) {
    console.log('  单挑:', JSON.stringify(solo), '→ 后', JSON.stringify(soloAfter))
  }
}
