const heroesMap = require('../../data/heroes.js')
const serversAll = require('../../data/servers.js')
const serverGroups = require('../../data/serverGroups.js')

// 进化前缀英雄（飞仙·/戏魂·/黄金甲·）按基础名参与羁绊
const EVOLVE_PREFIX = ['飞仙·', '戏魂·', '黄金甲·']
function nameBase(n) {
  for (let i = 0; i < EVOLVE_PREFIX.length; i++) {
    if (n.indexOf(EVOLVE_PREFIX[i]) === 0) return n.slice(EVOLVE_PREFIX[i].length)
  }
  return n
}

const heroByBase = {}
const all = Object.keys(heroesMap)
  .map((k) => heroesMap[k])
  .filter((h) => h.era !== '神话' && h.title !== '妖魔鬼怪' && h.quality > 1)
  .sort((a, b) => (b.quality || 0) - (a.quality || 0) || a.id - b.id)
all.forEach((h) => {
  const bn = nameBase(h.name)
  if (!heroByBase[bn] || h.name === bn) heroByBase[bn] = h
})

const Q_COLOR = { 1: '#9aa0a6', 2: '#2e9dbe', 3: '#a058c8', 4: '#e0913c', 5: '#c85f50', 6: '#e0417a' }

// 结义服务器分组：服务器 ID → 名称 + 分组（同一组的服可互相结义）
// 分组按周轮换（config jieyiServerGroup，st/et 为生效毫秒时间戳），按当前时间选取生效批次；
// 无生效批次（数据过期）时兜底为最新 startTime 的批次
const srvNameById = {}
serversAll.forEach((s) => { srvNameById[s.id] = s.n })
const NOW = Date.now()
const MAX_ST = serverGroups.reduce((m, g) => Math.max(m, g.st || 0), 0)
const activeGroups = serverGroups.filter((g) => (g.et ? g.et > NOW : true) && (g.st || 0) <= Math.max(NOW, MAX_ST))
const useGroups = activeGroups.length ? activeGroups : serverGroups.filter((g) => (g.st || 0) === MAX_ST)
const srvGroups = useGroups.map((g) => ({ id: g.id, ns: g.s.map((id) => srvNameById[id]).filter(Boolean) }))
const groupOfServer = {}
srvGroups.forEach((g) => g.ns.forEach((n) => { groupOfServer[n] = g }))

// 与英雄图鉴一致的朝代顺序，额外加「全部」方便一次看全
const ERAS = ['全部', '巅峰', '夏', '商', '周', '春秋', '战国', '秦', '西汉', '东汉', '三国', '晋', '十六国', '南北朝', '隋', '唐', '五代十国', '北宋', '南宋', '元', '明', '清', '义军', '外族', '侠']
const POOL_CAP = 60

// 活动日历：神兽周 → 挖宝周 → 招募周，每 7 天轮换、21 天一循环
// 锚点 = 2026-09-28（神兽周首日，玩家实测表）
const CAL_ANCHOR = new Date(2026, 8, 28)
const CAL_TYPES = [
  { name: '神兽周', desc: '神兽相关活动', bg: '#e2f3df', fg: '#2e7d32' },
  { name: '挖宝周', desc: '挖宝相关活动', bg: '#fbe2df', fg: '#c62828' },
  { name: '招募周', desc: '招募相关活动', bg: '#fdf5cd', fg: '#9a7b00' },
]
const CAL_WEEKS_AHEAD = 6

Page({
  data: {
    tab: 0,
    tabs: ['羁绊反查', '活动日历', '结义文案'],

    // 活动日历
    calWeeks: [],
    calName: '',
    calDesc: '',
    calBg: '',
    calFg: '',
    calRange: '',
    calDay: '',
    calToday: '',

    // 羁绊反查
    eras: ERAS,
    curEra: 0,
    kwF: '',
    fHits: [],
    fTrunc: false,
    mine: [],
    act: [],
    near: [],
    actCount: 0,
    nearCount: 0,

    // 结义文案
    serverKw: '',
    serverHits: [], // 搜索结果 [{id, n}]
    serverPicks: [], // 已选服务器名（可多个）
    groupHit: null, // 精确命中某服时的整组信息 {from, ns}
    teamCode: '',
    name: '',
    power: '',
    online: '',
    extra: '',
    tags: [
      { k: '每日活跃', on: true },
      { k: '竞技场按时出战', on: true },
      { k: '不挂机不划水', on: true },
      { k: '能用语音', on: false },
      { k: '新手也带', on: false },
    ],
    preview: '',
    copyTip: false,
  },
  onLoad() {
    this.refreshPool()
    this.build()
    this.buildCalendar()
  },
  onShow() {
    // 跨天返回小程序时刷新「本周」判断
    this.buildCalendar()
  },
  pickTab(e) {
    this.setData({ tab: Number(e.currentTarget.dataset.idx) })
  },

  /* ---------------- 羁绊反查 ---------------- */
  // 可选英雄池：按朝代 + 关键词过滤，已加入的自动隐藏（与英雄图鉴同一套筛选方式）
  refreshPool() {
    const era = ERAS[this.data.curEra]
    const kw = (this.data.kwF || '').trim()
    const picked = {}
    this.data.mine.forEach((m) => {
      picked[m.base] = 1
    })
    let src = all
    if (era && era !== '全部') src = src.filter((h) => h.era === era)
    if (kw) src = src.filter((h) => h.name.indexOf(kw) >= 0 || (h.title && h.title.indexOf(kw) >= 0))
    src = src.filter((h) => !picked[nameBase(h.name)])
    // 进化版（飞仙·/戏魂·/黄金甲·）与本体同名参与羁绊，列表里合并成一个，避免重复刷屏
    const seen = {}
    const uniq = []
    src.forEach((h) => {
      const bn = nameBase(h.name)
      if (seen[bn] !== undefined) {
        if (h.name === bn) uniq[seen[bn]] = h
        return
      }
      seen[bn] = uniq.length
      uniq.push(h)
    })
    src = uniq
    const hits = src.slice(0, POOL_CAP).map((h) => ({
      id: h.id,
      name: h.name,
      quality: h.quality,
      qcolor: Q_COLOR[h.quality] || '#9c8a70',
    }))
    this.setData({ fHits: hits, fTrunc: src.length > POOL_CAP })
  },
  pickEra(e) {
    this.setData({ curEra: Number(e.currentTarget.dataset.idx) }, () => this.refreshPool())
  },
  onSearchF(e) {
    this.setData({ kwF: e.detail.value }, () => this.refreshPool())
  },
  addHero(e) {
    const name = e.currentTarget.dataset.name
    const mine = this.data.mine.slice()
    if (mine.length >= 16) {
      wx.showToast({ title: '最多 16 位（一队上限）', icon: 'none' })
      return
    }
    if (mine.some((m) => m.base === nameBase(name))) return
    const h = heroByBase[nameBase(name)]
    mine.push({ name, base: nameBase(name), quality: h ? h.quality : 0 })
    this.setData({ mine }, () => {
      this.refreshPool()
      this.computeFetters()
    })
  },
  delHero(e) {
    const name = e.currentTarget.dataset.name
    const mine = this.data.mine.filter((m) => m.name !== name)
    this.setData({ mine }, () => {
      this.refreshPool()
      this.computeFetters()
    })
  },
  clearMine() {
    this.setData({ mine: [], act: [], near: [], actCount: 0, nearCount: 0 }, () => this.refreshPool())
  },
  computeFetters() {
    const bases = this.data.mine.map((m) => m.base)
    const act = []
    const near = []
    const seenA = {}
    const seenN = {}
    bases.forEach((bn) => {
      const h = heroByBase[bn]
      if (!h) return
      ;(h.fetters || []).forEach((ft) => {
        const need = ft.heroes || []
        if (need.length) {
          const missing = need.filter((n) => bases.indexOf(n) < 0)
          if (!missing.length) {
            const key = ft.name + '|' + (ft.effect || '')
            if (seenA[key]) return
            seenA[key] = 1
            act.push({ name: ft.name, owner: bn, who: '与' + need.join('、'), effect: ft.effect || '' })
          } else if (missing.length === 1) {
            const key = ft.name + '|' + (ft.effect || '') + '|' + missing[0]
            if (seenN[key]) return
            seenN[key] = 1
            near.push({
              name: ft.name,
              owner: bn,
              who: '与' + need.join('、'),
              missing: missing[0],
              effect: ft.effect || '',
            })
          }
        } else if (ft.number) {
          const cnt = bases.filter((b) => b !== bn && (heroByBase[b] || {}).quality === 5).length
          if (cnt >= ft.number) {
            const key = ft.name + '|' + (ft.effect || '')
            if (seenA[key]) return
            seenA[key] = 1
            act.push({ name: ft.name, owner: bn, who: '与任意' + ft.number + '位神话英雄', effect: ft.effect || '' })
          } else {
            const key = ft.name + '|' + (ft.effect || '')
            if (seenN[key]) return
            seenN[key] = 1
            near.push({
              name: ft.name,
              owner: bn,
              who: '与任意' + ft.number + '位神话英雄',
              missing: '还需 ' + (ft.number - cnt) + ' 位神话品质英雄',
              effect: ft.effect || '',
            })
          }
        }
      })
    })
    // wx:key 必须是真实存在的唯一字段，否则重复 key 会导致列表只渲染第一条
    act.forEach((x, i) => {
      x.k = 'a' + i
    })
    near.forEach((x, i) => {
      x.k = 'n' + i
    })
    this.setData({ act: act.slice(0, 80), near: near.slice(0, 80), actCount: act.length, nearCount: near.length })
  },

  /* ---------------- 活动日历 ---------------- */
  fmtD(d) {
    return d.getMonth() + 1 + '月' + d.getDate() + '日'
  },
  calType(k) {
    return CAL_TYPES[((k % 3) + 3) % 3]
  },
  buildCalendar() {
    const now = new Date()
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    // 距锚点的天数（锚点当天 = 0），负数也能正确取模
    const diff = Math.round((day0 - CAL_ANCHOR) / 86400000)
    const weekIdx = Math.floor(diff / 7)
    const dayInWeek = diff - weekIdx * 7 // 0..6，周期第几天
    const weeks = []
    for (let i = 0; i < CAL_WEEKS_AHEAD; i++) {
      const k = weekIdx + i
      const t = this.calType(k)
      const s = new Date(CAL_ANCHOR)
      s.setDate(s.getDate() + 7 * k)
      const e = new Date(s)
      e.setDate(e.getDate() + 6)
      weeks.push({
        k: 'w' + k,
        name: t.name,
        desc: t.desc,
        bg: t.bg,
        fg: t.fg,
        range: this.fmtD(s) + ' ~ ' + this.fmtD(e),
        cur: i === 0,
      })
    }
    const cur = this.calType(weekIdx)
    this.setData({
      calWeeks: weeks,
      calName: cur.name,
      calDesc: cur.desc,
      calBg: cur.bg,
      calFg: cur.fg,
      calRange: weeks[0].range,
      calToday: this.fmtD(day0),
      calDay: '周期第 ' + (dayInWeek + 1) + ' 天 · 还剩 ' + (7 - dayInWeek) + ' 天换下一个活动',
    })
  },

  /* ---------------- 结义文案 ---------------- */
  onField(e) {
    const k = e.currentTarget.dataset.k
    const patch = {}
    patch[k] = e.detail.value
    this.setData(patch, () => this.build())
  },
  // 结义服务器搜索与多选（数据来自客户端 serverLogo 表，1000 个服务器）
  onServerKw(e) {
    const kw = (e.detail.value || '').trim()
    const hits = kw
      ? serversAll.filter((s) => s.n.indexOf(kw) >= 0 || String(s.id) === kw).slice(0, 30)
      : []
    // 精确命中且该服有结义分组 → 提供整组加入
    const exact = serversAll.find((s) => s.n === kw)
    const grp = exact ? groupOfServer[exact.n] : null
    this.setData({ serverKw: kw, serverHits: hits, groupHit: grp ? { from: exact.n, ns: grp.ns } : null }, () => this.build())
  },
  // 一键加入精确命中的服务器所在整组
  pickGroup() {
    const g = this.data.groupHit
    if (!g) return
    const picks = this.data.serverPicks.slice()
    g.ns.forEach((n) => { if (picks.indexOf(n) < 0) picks.push(n) })
    this.setData({ serverPicks: picks, serverHits: [], groupHit: null, serverKw: '' }, () => this.build())
  },
  toggleServer(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const hit = this.data.serverHits[idx]
    if (!hit) return
    // 点选即整组：该服在结义分组内时，一键加入全组；不在分组则单选
    const grp = groupOfServer[hit.n]
    const picks = this.data.serverPicks.slice()
    if (grp) {
      let added = 0
      grp.ns.forEach((n) => {
        if (picks.indexOf(n) < 0) {
          picks.push(n)
          added++
        }
      })
      this.setData({ serverPicks: picks, serverHits: [], groupHit: null, serverKw: '' }, () => this.build())
      wx.showToast({ title: '已加入「' + hit.n + '」所在整组（' + grp.ns.length + ' 服）', icon: 'none', duration: 1800 })
      return
    }
    if (picks.indexOf(hit.n) < 0) picks.push(hit.n)
    this.setData({ serverPicks: picks, serverHits: [], groupHit: null, serverKw: '' }, () => this.build())
  },
  removeServer(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const picks = this.data.serverPicks.slice()
    picks.splice(idx, 1)
    this.setData({ serverPicks: picks }, () => this.build())
  },
  toggleTag(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const tags = this.data.tags.slice()
    tags[idx] = { k: tags[idx].k, on: !tags[idx].on }
    this.setData({ tags }, () => this.build())
  },
  // 本地拼装结义文案（不上传、不展示他人内容，纯本地生成）
  build() {
    const d = this.data
    const needs = d.tags.filter((t) => t.on).map((t) => t.k)
    const lines = ['【结义招募 · 小兵有前途】']
    lines.push('区服：' + (d.serverPicks.length ? d.serverPicks.join('、') : '____'))
    lines.push('角色：' + (d.name || '____'))
    lines.push('战力：' + (d.power || '____'))
    lines.push('队伍码：' + (d.teamCode || '____'))
    if (d.online) lines.push('常在线：' + d.online)
    if (needs.length) lines.push('要求：' + needs.join('、'))
    if (d.extra) lines.push('补充：' + d.extra)
    lines.push('有意者私聊我，或通过队伍码进队～')
    this.setData({ preview: lines.join('\n'), copyTip: false })
  },
  copy() {
    const text = this.data.preview || ''
    if (!text) return
    const ok = () => {
      this.setData({ copyTip: false })
      if (typeof wx !== 'undefined' && typeof wx.showToast === 'function') {
        wx.showToast({ title: '文案已复制，去游戏或群里发吧', icon: 'none', duration: 2200 })
      }
    }
    // 实在无法写入剪贴板时才提示手动复制
    const showTip = () => {
      this.setData({ copyTip: true })
      if (typeof wx !== 'undefined' && typeof wx.showModal === 'function') {
        wx.showModal({
          title: '请手动复制',
          content: '当前环境不支持一键复制，长按文案区域全选即可复制。',
          showCancel: false,
          confirmText: '知道了',
        })
      }
    }
    // 浏览器内核环境（预览器 / WebView）：走标准剪贴板 API，再不行用 execCommand 兜底
    const tryNative = () => {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).then(ok, () => tryLegacy())
      }
      return Promise.reject()
    }
    const tryLegacy = () => {
      let okFlag = false
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        okFlag = document.execCommand('copy')
        document.body.removeChild(ta)
      } catch (e) { okFlag = false }
      if (okFlag) ok()
      else showTip()
    }
    try {
      if (typeof wx !== 'undefined' && typeof wx.setClipboardData === 'function') {
        wx.setClipboardData({
          data: text,
          success: ok,
          fail: () => { tryNative().catch(showTip) },
        })
      } else {
        tryNative().catch(tryLegacy)
      }
    } catch (e) {
      tryNative().catch(tryLegacy)
    }
  },
})
