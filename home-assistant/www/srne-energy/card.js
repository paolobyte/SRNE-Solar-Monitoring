const meters = [
  'sensor.srne_harvest_today',
  'sensor.srne_usage_today',
  'sensor.srne_charged_today',
  'sensor.srne_discharged_today',
  'sensor.srne_grid_to_home_today',
  'sensor.srne_export_today',
  'sensor.srne_harvest_total',
  'sensor.srne_usage_total',
]
const names = [
  'solar_power',
  'home_load',
  'battery_power',
  'grid_power',
  'battery_level',
  'sample_time',
  'logger_status',
  'potential_unused_solar',
].map((k) => 'sensor.srne_' + k)
const number = (s) => (s != null && s !== '' && Number.isFinite(Number(s)) ? Number(s) : null)
function historyRows(data) {
  const events = names.flatMap((id, i) => (data[id] || []).map((e) => [e.lu, i, number(e.s)]))
  events.sort((a, b) => a[0] - b[0])
  const state = Array(8).fill(null),
    out = []
  let j = 0
  while (j < events.length) {
    const at = events[j][0]
    while (j < events.length && events[j][0] < at + 3) {
      const [, i, value] = events[j++]
      state[i] = value
    }
    if (state[5] != null && state[6] === 1 && state.slice(0, 4).every(Number.isFinite))
      out.push([state[5], ...state.slice(0, 4), state[7], state[4]])
  }
  return out
}
class HomePowerCard extends HTMLElement {
  setConfig(config) {
    const resolve = (id) => config.entities?.[id.slice('sensor.srne_'.length)] || id
    this.ids = names.map(resolve)
    this.counters = meters.map(resolve)
    this.buffer = new Map()
    this.past = []
    this.stats = {}
    this.period = null
    this.rev = (this.rev || 0) + 1
    this.reload = true
    this.update()
  }
  connectedCallback() {
    if (!this.frame) {
      this.style.cssText = 'display:block;width:100%;overflow:hidden'
      const frame = document.createElement('iframe')
      frame.title = 'Home energy'
      frame.style.cssText = 'width:100%;border:none;display:block;height:1000px'
      frame.onload = () => {
        this.observer?.disconnect()
        const w = frame.contentWindow
        if (!w?.energyView) return
        this.observer = new ResizeObserver(() => {
          frame.style.height = Math.ceil(w.document.body.getBoundingClientRect().height) + 'px'
        })
        this.observer.observe(w.document.body)
        w.energyView.request = (lo, hi) => this.read(lo, hi)
        this.reload = true
        this.update()
      }
      frame.src = new URL('index.html', import.meta.url).href
      this.frame = frame
      this.append(frame)
    }
    this.reload = true
    clearInterval(this.timer)
    this.timer = setInterval(() => this.update(), 12000)
  }
  disconnectedCallback() {
    clearInterval(this.timer)
    this.observer?.disconnect()
  }
  set hass(value) {
    this.ha = value
    this.update()
  }
  update() {
    const w = this.frame?.contentWindow?.energyView
    if (!this.ha || !w || !this.ids || !this.isConnected) return
    w.setZone(this.ha.config?.time_zone)
    const a = this.ids.map((id) => number(this.ha.states[id]?.state))
    const t = a[5],
      ok = a[6] === 1 && a.slice(0, 6).every(Number.isFinite)
    const now = Date.now() / 1000
    const counters = this.counters.map((id) => number(this.ha.states[id]?.state))
    const key = a.concat(counters).join(',') + '|' + Math.floor(now / 15)
    if (this.key === key && !this.reload) return
    this.key = key
    if (ok && t > now - 100) this.buffer.set(t, [t, ...a.slice(0, 4), a[7], a[4]])
    for (const k of this.buffer.keys()) if (k < now - 7200) this.buffer.delete(k)
    const [lo, hi] = w.current(a)
    this.meters = counters
    this.latest = a
    const today = w.dayKey(now)
    if (this.period !== today || now - this.statsTime > 1800) {
      this.period = today
      this.statistics(today)
    }
    if (this.reload || Math.abs(lo - this.start) > 600 || now - this.fetched > 180) {
      this.reload = false
      this.read(lo, hi)
    } else this.send()
  }
  send() {
    const view = this.frame?.contentWindow?.energyView
    if (!view) return
    const merged = new Map()
    for (const list of [this.past || [], this.buffer.values()])
      for (const r of list) {
        const prev = merged.get(r[0])
        merged.set(r[0], prev ? [...r.slice(0, 5), r[5] ?? prev[5], r[6] ?? prev[6]] : r)
      }
    const all = [...merged.values()].sort((a, b) => a[0] - b[0])
    view.plot(all, this.error)
    view.summarize(all, this.meters, this.latest, this.stats || {})
  }
  async statistics(today) {
    this.statsTime = Date.now() / 1000
    const startOf = this.frame.contentWindow.energyView.midnight
    const begin = startOf(today.slice(0, 8) + '01')
    const end = startOf(today)
    this.stats = {}
    if (begin === end) return
    try {
      const stats = await this.ha.callWS({
        type: 'recorder/statistics_during_period',
        start_time: new Date(begin * 1000).toISOString(),
        end_time: new Date(end * 1000).toISOString(),
        statistic_ids: [...this.counters, this.ids[7]],
        types: ['state', 'mean'],
        period: 'hour',
      })
      if (this.period === today) {
        this.stats = Object.fromEntries(
          [...meters, names[7]].map((k, i) => [
            k,
            stats[i === meters.length ? this.ids[7] : this.counters[i]] || [],
          ]),
        )
        this.send()
      }
    } catch (e) {
      this.statsTime -= 1650
    }
  }
  async read(lo, hi) {
    if (!this.ha) return
    this.start = lo
    this.fetched = Date.now() / 1000
    const rev = ++this.rev
    try {
      const { midnight, dayKey } = this.frame.contentWindow.energyView
      const today = midnight(dayKey(Date.now() / 1000))
      const get = (a, b) =>
        this.ha.callWS({
          type: 'history/history_during_period',
          start_time: new Date((a - 180) * 1000).toISOString(),
          end_time: new Date(Math.min(b * 1000, Date.now())).toISOString(),
          entity_ids: this.ids,
          no_attributes: true,
          minimal_response: false,
          significant_changes_only: false,
        })
      const chunks =
        hi < today
          ? await Promise.all([get(lo, hi), get(today, Date.now() / 1000)])
          : [await get(Math.min(lo, today), Date.now() / 1000)]
      if (rev !== this.rev) return
      this.past = chunks.flatMap((raw) =>
        historyRows(Object.fromEntries(names.map((k, i) => [k, raw[this.ids[i]]]))),
      )
      this.error = false
    } catch (err) {
      if (rev !== this.rev) return
      this.error = true
      this.fetched -= 145
    }
    this.send()
  }
  getCardSize() {
    return 18
  }
}
if (!customElements.get('srne-energy-card')) customElements.define('srne-energy-card', HomePowerCard)
