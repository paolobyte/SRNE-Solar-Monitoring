;(() => {
  const $ = (id) => document.getElementById(id),
    q = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)]
  let zone, clock, calendar
  const starts = new Map()
  function setZone(name = Intl.DateTimeFormat().resolvedOptions().timeZone) {
    if (zone === name) return
    zone = name
    starts.clear()
    calendar = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  setZone()
  const time = (t) => clock.format(t * 1000)
  const dayKey = (t) => calendar.format(t * 1000)
  const nextDate = (d) => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)
  // Find the first instant of the Home Assistant day, even at DST changes.
  function midnight(d) {
    if (starts.has(d)) return starts.get(d)
    let a = Date.parse(d) / 1000 - 86400,
      b = a + 172800
    while (b - a > 1) {
      const m = Math.floor((a + b) / 2)
      if (dayKey(m) < d) a = m
      else b = m
    }
    starts.set(d, b)
    return b
  }
  const power = (x) =>
    Number.isFinite(x) ? (Math.abs(x) / 1000).toFixed(Math.abs(x) < 100 && x !== 0 ? 3 : 2) : '—'
  const kw = (x) => (Number.isFinite(x) ? power(x) + ' <em>kW</em>' : '—')
  let mode = 'day',
    rows = [],
    lo = 0,
    hi = 0,
    error = false,
    chosen = -1,
    dim = null,
    day = ''
  const now = () => Date.now() / 1000
  const chart = $('chart'),
    ctx = chart.getContext('2d')
  const series = ['Solar', 'Home load', 'Battery kW', 'Grid', 'Unused solar · est.'],
    colors = ['#de9104', '#357be1', '#009975', '#9a67cf', '#d84d28'],
    visible = [true, true, true, true, true]
  let valid = false
  function range() {
    const t = now(),
      today = dayKey(t)
    $('date').max = today
    if (mode === 'day' || !day) day = today
    $('date').value = day
    if (mode === 'day' || mode === 'date') {
      lo = midnight(day)
      hi =
        day === today
          ? Math.min(midnight(nextDate(day)), Math.max(lo + 3600, Math.ceil(t / 1800) * 1800))
          : midnight(nextDate(day))
    } else {
      hi = t
      lo = t - Number(mode) * 3600
    }
    return [lo, hi]
  }
  function current([pv, home, bat, grid, soc, t, ok]) {
    const age = now() - t
    valid = ok === 1 && age >= -15 && age < 80 && [pv, home, bat, grid].every(Number.isFinite)
    $('stamp').textContent = valid
      ? 'Live · ' + time(t)
      : t
        ? 'Stale · ' + (dayKey(now()) !== dayKey(t) ? dayKey(t).slice(5) + ' ' : '') + time(t)
        : 'Logger unavailable'
    $('stamp').classList.toggle('ok', valid)
    const set = (id, x) => {
      q(id).innerHTML = kw(valid ? x : null)
    }
    set('.solar strong', pv)
    $('pv').textContent = valid ? power(pv) + ' kW' : '—'
    const statuses = [
      home > 0 ? 'In use' : 'Idle',
      bat < 0 ? 'Charging' : bat > 0 ? 'Discharging' : 'Idle',
      grid > 0 ? 'Importing' : grid < 0 ? 'Exporting' : 'Idle',
    ]
    all('.loads>div').forEach((el, i) => {
      el.querySelector('strong').innerHTML = kw(valid ? [home, bat, grid][i] : null)
      el.querySelector('small').textContent = valid ? statuses[i] : 'Unavailable'
    })
    const level = valid && Number.isFinite(soc) && soc >= 0 && soc <= 100
    q('.charge strong').textContent = level ? (soc >= 99 ? 'Full · ' : '') + soc + '%' : '—'
    q('.bar div').style.width = (level ? soc : 0) + '%'
    for (const el of [q('.wire'), $('motion')])
      el.style.visibility = valid && pv > 0 ? 'visible' : 'hidden'
    for (const id of ['under', 'path']) $(id).classList.toggle('off', !valid || !pv)
    const paths = all('.split path')
    ;[grid, home, bat].forEach((val, i) => {
      const active = valid && val !== 0
      const wire = paths[i],
        dots = paths[[5, 3, 4][i]]
      wire.style.stroke = active ? [colors[3], colors[1], colors[2]][i] : '#c6d3d5'
      wire.style.strokeDasharray = active ? 'none' : '4 5'
      dots.style.visibility = active ? 'visible' : 'hidden'
      dots.classList.toggle('reverse', i !== 1 && val > 0)
    })
    return range()
  }
  const changes = (data) => {
    let last = null
    const starts = []
    for (const r of data) {
      if (r[0] > hi) break
      const gap = !last || r[0] - last[0] > 82
      if (r[0] >= lo && r[3] < 0 && (gap || last[3] >= 0 || last[0] < lo))
        starts.push([r[0], gap || (last[0] < lo && last[3] < 0)])
      last = r
    }
    return starts
  }
  const levelColor = '#00738b'
  const levelOK = (r) => Number.isFinite(r?.[6]) && r[6] >= 0 && r[6] <= 100
  function firstFull(data, lo, hi) {
    const seen = new Set(),
      hits = []
    let last
    for (const r of data) {
      if (r[0] > hi) break
      if (
        r[0] >= lo &&
        levelOK(r) &&
        r[6] >= 99 &&
        levelOK(last) &&
        last[6] < 99 &&
        r[0] - last[0] <= 82
      ) {
        const day = dayKey(r[0])
        if (!seen.has(day)) {
          hits.push(r)
          seen.add(day)
        }
      }
      last = r
    }
    return hits
  }
  let showLevel = true,
    hits = []
  function drawLevel(x, y, L, R, top, bottom, line) {
    ctx.textAlign = 'right'
    ctx.fillStyle = '#5c737e'
    for (const p of [0, 50, 100]) {
      line(L, y(p), R, y(p), '#dfeaec')
      ctx.fillText(p + '%', L - 6, y(p) + 4)
    }
    const grad = ctx.createLinearGradient(0, top, 0, bottom)
    grad.addColorStop(0, 'rgba(0,147,167,.22)')
    grad.addColorStop(1, 'rgba(0,147,167,.025)')
    const paint = (seg) => {
      if (!seg.length) return
      ctx.beginPath()
      const a = x(seg[0][0]),
        z = x(seg.at(-1)[0])
      ctx.moveTo(a, y(seg[0][6]))
      if (seg.length === 1) ctx.lineTo(a + 0.3, y(seg[0][6]))
      for (let i = 1; i < seg.length; i++) ctx.lineTo(x(seg[i][0]), y(seg[i][6]))
      ctx.strokeStyle = levelColor
      ctx.lineWidth = 2.4
      ctx.stroke()
      ctx.lineTo(z, bottom)
      ctx.lineTo(a, bottom)
      ctx.closePath()
      ctx.fillStyle = grad
      ctx.fill()
    }
    let seg = []
    for (const r of rows) {
      if (!levelOK(r) || (seg.length && r[0] - seg.at(-1)[0] > 82)) {
        paint(seg)
        seg = []
      }
      if (levelOK(r)) seg.push(r)
    }
    paint(seg)
    for (const r of hits) {
      const a = x(r[0]),
        b = y(r[6])
      ctx.setLineDash([3, 4])
      line(a, b, a, bottom, '#00738b99', 1.4)
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(a, b, 5, 0, 2 * Math.PI)
      ctx.fillStyle = levelColor
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const full = $('fullTime')
    const stamps = hits.map((r) => time(r[0]))
    full.textContent = stamps.length
      ? 'Full · ' + stamps.join(' / ')
      : rows.length && !rows.some(levelOK)
        ? 'No data'
        : ''
    full.title = hits.map((r) => dayKey(r[0]) + ' ' + time(r[0]) + ' · ' + r[6] + '%').join(' / ')
  }
  let events = []
  function plot(data, failed) {
    range()
    error = failed
    const prev = rows[chosen]?.[0]
    rows = data.filter((r) => r[0] >= lo && r[0] <= hi)
    chosen = prev ? rows.findIndex((r) => r[0] === prev) : -1
    events = changes(data)
    hits = firstFull(data, lo, hi)
    $('notice').hidden = !error && rows.length > 0
    $('notice').textContent = error
      ? 'History unavailable'
      : !rows.length
        ? 'No readings for this period'
        : ''
    draw()
  }
  function draw() {
    const W = chart.clientWidth,
      H = chart.clientHeight,
      dpr = Math.min(2, devicePixelRatio)
    if (!W || !H) return
    chart.width = W * dpr
    chart.height = H * dpr
    ctx.scale(dpr, dpr)
    const L = W < 450 ? 39 : 48,
      R = W - 19,
      bottom = H - 31,
      top = bottom - 80,
      B = bottom - (showLevel ? 164 : 0),
      T = 22
    const percent = (v) => bottom - 0.8 * v
    let min = 0,
      max = 1000
    for (const row of rows)
      for (let i = 0; i < series.length; i++)
        if (visible[i] && Number.isFinite(row[i + 1])) {
          min = Math.min(min, row[i + 1])
          max = Math.max(max, row[i + 1])
        }
    let step =
      [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000].find((k) => (max - min) / k <= 6) || 20000
    min = Math.floor(min / step) * step
    max = Math.ceil(max / step) * step
    const leftTime =
      (mode === 'day' || mode === 'date') && rows.length && rows[0][0] - lo > 3600
        ? Math.max(lo, Math.floor((rows[0][0] - 300) / 1800) * 1800)
        : lo
    const x = (t) => L + ((t - leftTime) / (hi - leftTime)) * (R - L),
      y = (v) => T + ((max - v) / (max - min)) * (B - T)
    dim = { L, R, x, y }
    ctx.font = '12px -apple-system,Arial,sans-serif'
    ctx.fillStyle = '#5c737e'
    ctx.textAlign = 'right'
    function line(x1, y1, x2, y2, c, w = 1) {
      ctx.strokeStyle = c
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
    ctx.fillText('kW', L - 8, 12)
    for (let i = min; i <= max; i += step) {
      line(L, y(i), R, y(i), i === 0 ? '#9eb4bd' : '#e4ecee')
      ctx.fillText(String(i / 1000), L - 8, y(i) + 4)
    }
    const duration = hi - leftTime
    const tick =
      ([0.25, 0.5, 1, 2, 3, 4, 6, 8, 12].find((h) => duration / (h * 3600) < (R - L) / 66) || 12) * 3600
    ctx.textAlign = 'center'
    for (
      let t =
        midnight(dayKey(leftTime)) + Math.ceil((leftTime - midnight(dayKey(leftTime))) / tick) * tick;
      t <= hi;
      t += tick
    ) {
      const a = x(t)
      line(a, T, a, B, '#e4ecee')
      if (showLevel) line(a, top, a, bottom, '#e4ecee')
      ctx.fillText(time(t), a, bottom + 20)
    }
    for (let i = 0; i < series.length; i++) {
      if (!visible[i]) continue
      ctx.setLineDash(i === 4 ? [7, 4] : [])
      ctx.strokeStyle = colors[i]
      ctx.lineWidth = 1.9
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      let last = null
      for (const r of rows) {
        if (!Number.isFinite(r[i + 1]) || (i === 4 && r[5] <= 0)) {
          last = null
          continue
        }
        const a = x(r[0]),
          b = y(r[i + 1])
        if (!last || r[0] - last > 82) {
          ctx.moveTo(a, b)
          ctx.lineTo(a + 0.2, b)
        } else ctx.lineTo(a, b)
        last = r[0]
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
    let mark = -100
    if (visible[2])
      for (const [t, uncertain] of events) {
        const a = x(t)
        if (uncertain || a - mark < 10) continue
        ctx.setLineDash([3, 4])
        line(a, T, a, B, '#14a57d99')
        ctx.setLineDash([])
        ctx.fillStyle = '#00856b'
        ctx.beginPath()
        ctx.moveTo(a - 5, T - 8)
        ctx.lineTo(a + 5, T - 8)
        ctx.lineTo(a, T)
        ctx.fill()
        mark = a
      }
    if (showLevel) drawLevel(x, percent, L, R, top, bottom, line)
    const row = rows[chosen],
      tip = $('tip')
    tip.hidden = !row
    if (!row) return
    const a = x(row[0])
    line(a, T, a, B, '#335968')
    const when = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: 'numeric',
      month: 'short',
    }).format(row[0] * 1000)
    tip.innerHTML = '<b>' + when + '</b>'
    const labels = [
      'Solar',
      'Home load',
      row[3] < 0 ? 'Charging' : row[3] > 0 ? 'Discharging' : 'Battery',
      row[4] < 0 ? 'Export' : row[4] > 0 ? 'Import' : 'Grid',
      'Unused est.',
    ]
    for (let i = 0; i < series.length; i++) {
      const val = row[i + 1]
      if (visible[i] && Number.isFinite(val)) {
        ctx.fillStyle = colors[i]
        ctx.beginPath()
        ctx.arc(a, y(val), 4, 0, Math.PI * 2)
        ctx.fill()
      }
      tip.innerHTML +=
        '<div><span><i style="background:' +
        colors[i] +
        '"></i>' +
        labels[i] +
        '</span><b>' +
        power(val) +
        ' kW</b></div>'
    }
    if (showLevel) {
      line(a, top, a, bottom, '#335968')
      if (levelOK(row)) {
        ctx.fillStyle = levelColor
        ctx.beginPath()
        ctx.arc(a, percent(row[6]), 4, 0, Math.PI * 2)
        ctx.fill()
      }
      tip.innerHTML +=
        '<div><span><i style="background:' +
        levelColor +
        '"></i>Battery level</span><b>' +
        (levelOK(row) ? row[6] + '%' : '—') +
        '</b></div>'
    }
    tip.style.top = '12px'
    tip.style.left =
      Math.max(
        2,
        Math.min(
          W - tip.offsetWidth - 2,
          a + tip.offsetWidth + 14 < W ? a + 12 : a - tip.offsetWidth - 12,
        ),
      ) + 'px'
  }
  series.forEach((s, i) => {
    const b = document.createElement('button')
    b.innerHTML = '<i style="background:' + colors[i] + '"></i>' + s
    b.setAttribute('aria-pressed', 'true')
    if (i === 4) b.dataset.estimate = 'yes'
    b.onclick = () => {
      visible[i] = !visible[i]
      b.setAttribute('aria-pressed', String(visible[i]))
      draw()
    }
    $('keys').append(b)
  })
  const levelKey = document.createElement('button')
  levelKey.dataset.level = 'yes'
  levelKey.innerHTML = '<i style="background:' + levelColor + '"></i>Battery %'
  levelKey.setAttribute('aria-pressed', 'true')
  levelKey.onclick = () => {
    showLevel = !showLevel
    levelKey.setAttribute('aria-pressed', String(showLevel))
    $('plot').classList.toggle('noLevel', !showLevel)
    draw()
  }
  $('keys').append(levelKey)
  function inspect(e) {
    if (!dim || !rows.length) return
    const a = e.clientX - chart.getBoundingClientRect().left
    let n = -1,
      best = Infinity
    for (let i = 0; i < rows.length; i++) {
      const d = Math.abs(dim.x(rows[i][0]) - a)
      if (d < best) {
        best = d
        n = i
      }
    }
    chosen = best < Math.max(10, ((dim.R - dim.L) * 50) / (hi - lo)) ? n : -1
    draw()
  }
  chart.onpointermove = inspect
  chart.onpointerdown = inspect
  chart.onpointerleave = (e) => {
    if (e.pointerType === 'mouse') {
      chosen = -1
      draw()
    }
  }
  $('plot').onkeydown = (e) => {
    if (e.key === 'Escape') chosen = -1
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      chosen =
        chosen < 0
          ? 0
          : Math.max(0, Math.min(rows.length - 1, chosen + (e.key === 'ArrowRight' ? 1 : -1)))
    } else return
    draw()
  }
  function change(m) {
    mode = m
    chosen = -1
    all('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(mode === b.dataset.range)))
    range()
    plot([], false)
    $('notice').textContent = 'Loading…'
    window.energyView.request?.(lo, hi)
  }
  all('[data-range]').forEach((b) => (b.onclick = () => change(b.dataset.range)))
  $('date').onchange = () => {
    const d = $('date').value
    if (d && d <= dayKey(now())) {
      day = d
      change('date')
    } else change('day')
  }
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
  function allocate([pv, use, charged, discharged, grid, exported]) {
    if (![pv, use, charged, discharged, grid, exported].every(Number.isFinite)) return null
    const home = Math.min(pv, Math.max(0, use - grid - discharged))
    return [home, Math.min(charged, Math.max(0, pv - home - exported)), grid]
  }
  function missed(data, date) {
    let total = 0,
      count = 0,
      last
    for (const r of data) {
      if (dayKey(r[0]) !== date) continue
      if (!Number.isFinite(r[5])) {
        last = null
        continue
      }
      if (last && r[0] - last[0] <= 82) {
        total += ((last[5] + r[5]) * 0.5 * (r[0] - last[0])) / 3600000
        count++
      }
      last = r
    }
    return count ? total : null
  }
  const human = (d) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short' }).format(
      midnight(d) * 1000,
    )
  function span(from, to) {
    if (!from) return 'Unavailable'
    if (from === to) return human(to)
    return Number(from.slice(-2)) + '–' + human(to)
  }
  function summary(id, label, values, coverage) {
    const block = $(id)
    block.querySelector('.period').textContent = label
    const tag = block.querySelector('.coverage')
    tag.hidden = !coverage
    tag.textContent = coverage || ''
    block.querySelectorAll('strong').forEach((el, i) => {
      const n = values[i]
      el.innerHTML =
        Number.isFinite(n) && n >= 0
          ? (n < 0.05 && n > 0
              ? '&lt;0.1'
              : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })) +
            ' <em>kWh</em>'
          : '—'
    })
  }
  function summarize(data, live, sample, stats) {
    const today = dayKey(now()),
      first = today.slice(0, 8) + '01'
    const isToday = Number.isFinite(sample[5]) && dayKey(sample[5]) === today
    const dayMeters = isToday ? live : []
    const d = allocate(dayMeters),
      spare = missed(data, today)
    summary('today', human(today), [dayMeters[0], dayMeters[1], ...(d || [null, null, null]), spare])
    const days = new Map()
    for (let i = 0; i < meters.length; i++) {
      for (const point of stats[meters[i]] || []) {
        const date = dayKey(point.start / 1000)
        if (date < first || date >= today || !Number.isFinite(point.state)) continue
        if (!days.has(date)) days.set(date, Array(8).fill(null))
        days.get(date)[i] = point.state
      }
    }
    if (d) days.set(today, dayMeters)
    const validDates = [...days.keys()].sort().filter((dt) => allocate(days.get(dt)))
    const totals = [0, 0, 0]
    for (const date of validDates) allocate(days.get(date)).forEach((v, i) => (totals[i] += v))
    let base = null
    const firstValid = validDates.find((k) => days.get(k).every(Number.isFinite))
    if (firstValid) {
      const r = days.get(firstValid)
      base = { date: firstValid, pv: r[6] - r[0], load: r[7] - r[1] }
    }
    const label = base
      ? (base.date === first ? '' : 'Partial · ') + span(base.date, today)
      : 'Unavailable'
    let harvest = null,
      use = null
    if (base && Number.isFinite(dayMeters[6]) && Number.isFinite(dayMeters[7])) {
      harvest = dayMeters[6] - base.pv
      use = dayMeters[7] - base.load
      if (harvest + 0.15 < dayMeters[0] || use + 0.15 < dayMeters[1]) {
        harvest = null
        use = null
      }
    }
    let available = spare || 0,
      any = spare !== null
    for (const p of stats['sensor.srne_potential_unused_solar'] || []) {
      const date = dayKey(p.start / 1000)
      if (date >= first && date < today && Number.isFinite(p.mean)) {
        let begin = p.start / 1000
        const hours = Math.max(0, Math.min(1, ((p.end ?? p.start + 3600000) / 1000 - begin) / 3600))
        available += (hours * p.mean) / 1000
        any = true
      }
    }
    const from = validDates[0],
      to = validDates.at(-1)
    const cover = !from
      ? 'Flow data unavailable'
      : validDates.length !== (Date.parse(to) - Date.parse(from)) / 86400000 + 1
        ? 'Flows · ' + validDates.length + ' days with readings'
        : from !== base?.date || to !== today
          ? 'Flows · ' + span(from, to)
          : ''
    summary(
      'month',
      label,
      [harvest, use, ...(from ? totals : [null, null, null]), any ? available : null],
      cover,
    )
  }
  window.energyView = { current, plot, summarize, dayKey, midnight, setZone }
  current([])
  new ResizeObserver(draw).observe($('plot'))
})()
