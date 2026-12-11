// Galileo's experiment: two bodies let go together from the same height, in air or
// in a vacuum. Strobe images every tenth of a second show the speed growing; each
// body's time to the ground is read under the scene. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var g = 9.8
  var P = k.opts({ height: 6, pair: 'balls', air: true })
  k.goal({ together: { is: 'together' } })

  // Terminal speeds in air, m/s. Same size, so the lighter ball's is lower (vt ∝ √m).
  var BODIES = {
    heavy: { kind: 'ball', name: 'الكرة', label: '٥ كجم', r: 13, vt: 60, role: 'first' },
    light: { kind: 'ball', name: 'الكرة الخفيفة', label: '١ كجم', r: 13, vt: 27, role: 'second' },
    feather: { kind: 'feather', name: 'الريشة', label: 'ريشة', vt: 1.4, role: 'second' },
  }
  var PAIRS = { balls: ['heavy', 'light'], feather: ['heavy', 'feather'] }
  var pair = P.pair === 'feather' ? 'feather' : 'balls'
  var air = P.air !== false
  var speed = 1
  // The run: null before a drop, then { sims, t, end, paused, loop }.
  var run = null

  /** A body's fall, stepped finely: metres fallen at each step, and the landing time. */
  function simulate(body) {
    var dt = 1 / 600, t = 0, y = 0, v = 0, ys = [0]
    var kd = air ? g / (body.vt * body.vt) : 0
    while (y < P.height && t < 60) {
      v += (g - kd * v * v) * dt
      y += v * dt
      t += dt
      ys.push(Math.min(y, P.height))
    }
    return { ys: ys, dt: dt, land: t }
  }
  function at(sim, t) { return sim.ys[Math.min(sim.ys.length - 1, Math.floor(t / sim.dt))] }

  // ── Readouts and controls ──
  var out = k.readouts([
    { id: 'a', name: BODIES.heavy.name, unit: 'ثانية', swatch: 'first' },
    { id: 'b', name: '', unit: 'ثانية', swatch: 'second' },
  ])
  var note = null
  var pairs = k.choice({ label: 'الجسمان', options: [['balls', 'كرتان'], ['feather', 'كرة وريشة']], value: pair, onChange: function (v) { pair = v; idle() } })
  var media = k.choice({ label: 'الوسط', options: [[true, 'في الهواء'], [false, 'في الفراغ']], value: air, onChange: function (v) { air = v; idle() } })
  note = k.verdict()
  var row = k.row()
  var drop = k.action({ parent: row, text: 'أسقِطهما', icon: 'play', onClick: press })
  var pace = k.choice({ parent: row, label: 'السرعة', options: [[1, 'عادي'], [0.25, 'بطيء']], value: 1, onChange: function (v) { speed = v } })
  k.onReset(function () { pair = P.pair === 'feather' ? 'feather' : 'balls'; air = P.air !== false; speed = 1; pairs.set(pair); media.set(air); pace.set(1); idle() })

  function secondName() { return BODIES[PAIRS[pair][1]].name }
  function setSecondName() {
    var cell = document.querySelectorAll('.k-readout .name')[1]
    if (cell) cell.lastChild.textContent = secondName()
  }

  function idle() {
    if (run && run.loop) run.loop.stop()
    run = null
    note.clear()
    drop.set({ text: 'أسقِطهما', icon: 'play', secondary: false })
    pairs.lock(false); media.lock(false)
    out.set('a', '—'); out.set('b', '—')
    out.hit('a', false); out.hit('b', false)
    setSecondName()
    k.refresh()
  }

  function press() {
    if (!run || run.done) return go()
    run.paused = !run.paused
    if (run.paused) { run.loop.stop(); drop.set({ text: 'كمّل', icon: 'play', secondary: false }) }
    else { tick(); drop.set({ text: 'وقّف', icon: 'pause', secondary: true }) }
  }

  function go() {
    var sims = PAIRS[pair].map(function (key) { return simulate(BODIES[key]) })
    run = { sims: sims, t: 0, end: Math.max(sims[0].land, sims[1].land), paused: false, done: false }
    note.clear()
    out.hit('a', false); out.hit('b', false)
    pairs.lock(true); media.lock(true)
    if (k.reducedMotion) { run.t = run.end; return finish() }
    drop.set({ text: 'وقّف', icon: 'pause', secondary: true })
    tick()
  }

  function tick() {
    run.loop = k.loop(function (t, dt) {
      run.t = Math.min(run.end, run.t + dt * speed)
      k.drawNow()
      if (run.t >= run.end) { finish(); return false }
    })
  }

  function finish() {
    run.done = true
    pairs.lock(false); media.lock(false)
    drop.set({ text: 'أسقِطهما تاني', icon: 'again', secondary: false })
    var a = run.sims[0].land, b = run.sims[1].land, diff = Math.abs(a - b)
    var together = diff < 0.03
    var first = a < b ? BODIES[PAIRS[pair][0]] : BODIES[PAIRS[pair][1]]
    if (together) note.note('وصلا معاً.')
    else if (diff < 0.15) note.note('وصلا تقريباً معاً: الفرق ' + k.fmt.num(diff, 2) + ' ث فقط.')
    else note.note(first.name + ' أسبق بـ ' + k.fmt.num(diff, 1) + ' ث: الهواء يعيق ' + (pair === 'feather' ? 'الريشة' : 'الكرة الخفيفة') + '.')
    var hit = k.meet({ together: together && pair === 'feather' })
    out.hit('a', hit); out.hit('b', hit)
    k.drawNow()
  }

  // ── The scene ──

  function drawBody(parent, body, x, y, t, opacity) {
    var S = k.svg, grp = S.el('g', { opacity: opacity }, parent)
    if (body.kind === 'ball') S.body(grp, x, y, body.r, body.role)
    else {
      // A feather, swaying as it drifts in air.
      var sway = air ? Math.sin(t * 3.2) * 10 : 0, turn = air ? Math.sin(t * 3.2 + 1) * 22 : 0
      var f = S.el('g', { transform: 'translate(' + (x + sway) + ' ' + y + ') rotate(' + (turn - 30) + ') scale(0.72)' }, grp)
      S.el('path', { d: 'M0 -20 C 9 -12, 9 8, 0 20 C -9 8, -9 -12, 0 -20 Z', fill: 'var(--paper)', stroke: 'var(--second)', 'stroke-width': 2.5 }, f)
      S.el('path', { d: 'M0 -18 L0 26', stroke: 'var(--second)', 'stroke-width': 1.5 }, f)
    }
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var w = sz.w, top = 80, ground = sz.h - 28, scale = (ground - top) / P.height
    var lanes = [w * 0.64, w * 0.4]
    if (!air) {
      S.el('rect', { x: 8, y: 8, width: w - 16, height: ground - 8, rx: 10, fill: 'none', stroke: 'var(--rule-2)', 'stroke-width': 1.5, 'stroke-dasharray': '6 6' }, svg)
      S.text(svg, w / 2, 30, 'فراغ: لا هواء', { fill: 'var(--ink-2)', weight: 400 })
    }
    // The starting line, the ground, the height.
    S.el('line', { x1: 44, y1: top, x2: w - 16, y2: top, stroke: 'var(--rule-2)', 'stroke-dasharray': '3 4' }, svg)
    S.el('rect', { x: 0, y: ground, width: w, height: sz.h - ground, fill: 'var(--earth-fill)' }, svg)
    S.el('line', { x1: 0, y1: ground, x2: w, y2: ground, stroke: 'var(--ink)', 'stroke-width': 2 }, svg)
    S.el('line', { x1: 28, y1: top, x2: 28, y2: ground, stroke: 'var(--ink-2)', 'stroke-width': 1 }, svg)
    S.el('line', { x1: 22, y1: top, x2: 34, y2: top, stroke: 'var(--ink-2)', 'stroke-width': 1 }, svg)
    S.el('rect', { x: 10, y: (top + ground) / 2 - 10, width: 36, height: 20, fill: 'var(--paper)' }, svg)
    S.text(svg, 28, (top + ground) / 2 + 4, k.fmt.num(P.height) + ' م', { size: 12, weight: 400, fill: 'var(--ink-2)' })

    var t = run ? run.t : 0
    PAIRS[pair].forEach(function (key, n) {
      var body = BODIES[key], sim = run && run.sims[n], x = lanes[n]
      var off = body.kind === 'ball' ? body.r : 14
      var yOf = function (fallen) { return top + fallen * scale - off }
      S.text(svg, x, top - 2 * off - 12, body.label, { fill: 'var(--ink-2)' })
      if (sim) {
        // Strobe: where the body was every tenth of a second; a slow one leaves fewer.
        var last = -1e9
        for (var s = 0.1; s < Math.min(t, sim.land); s += 0.1) {
          var gy = yOf(at(sim, s))
          if (gy - last < 14) continue
          drawBody(svg, body, x, gy, s, 0.18)
          last = gy
        }
      }
      var tt = sim ? Math.min(t, sim.land) : 0
      drawBody(svg, body, x, yOf(sim ? at(sim, tt) : 0), tt, 1)
      if (sim) out.set(n ? 'b' : 'a', k.fmt.num(Math.min(t, sim.land), 2))
    })
  })

  idle()
})
