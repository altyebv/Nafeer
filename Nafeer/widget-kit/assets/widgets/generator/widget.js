// A generator: a coil turning between magnet poles. Its e.m.f. is drawn as it turns:
// a sine with slip rings (AC), the same humps all one way with a commutator (DC).
// Faster turning or more poles raise the frequency. Engines: ac, motion. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var AC = engines.ac, M = engines.motion
  var P = k.opts({ turns: 100, area: 0.02, b: 0.5, rpm: 60, poles: 2, dc: false })
  k.goal({}, null)
  var theta = 0, t = 0, dc = P.dc, run = null, tr = M.trace(3)

  var out = k.readouts([
    { id: 'peak', name: 'القيمة العظمى', unit: 'فولت' },
    { id: 'f', name: 'التردد', unit: 'هيرتز' },
  ])
  var sn = k.slider({ label: 'سرعة الدوران', unit: 'لفة/د', min: 30, max: 300, step: 30, value: P.rpm, start: true, onInput: function () { tr.clear() } })
  var sp = k.choice({ label: 'الأقطاب', options: [[2, '٢'], [4, '٤'], [6, '٦'], [8, '٨']], value: P.poles, onChange: function () { tr.clear() } })
  var row = k.row()
  var go = k.action({ parent: row, text: 'دوّر', icon: 'play', onClick: toggle })
  k.choice({ parent: row, label: 'النوع', options: [[false, 'متردد'], [true, 'مستمر']], value: dc, onChange: function (v) { dc = v; tr.clear() } })
  k.onReset(function () { sn.set(P.rpm); sp.set(P.poles); tr.clear() })

  function toggle() {
    if (run) { run.stop(); run = null; go.set({ text: 'دوّر', icon: 'play', secondary: false }); return }
    go.set({ text: 'وقّف', icon: 'pause', secondary: true })
    run = k.loop(function (_, dt) {
      // Shown four times slower than real, so a sixtieth of a second can be seen.
      var g = AC.generator(P.turns, P.area, P.b, sn.value, sp.value)
      t += dt
      theta += g.omega * sp.value / 2 * dt / 4
      tr.push(t, AC.emf(g.peak, theta, dc))
      k.drawNow()
    })
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var g = AC.generator(P.turns, P.area, P.b, sn.value, sp.value)
    out.set('peak', k.fmt.num(g.peak, 1))
    out.set('f', dc ? '—' : k.fmt.num(g.f, 1))
    k.meet({ f: g.f, peak: g.peak })
    // The magnets and the coil seen end on: its plane turns with θ.
    var cx = sz.w / 2, cy = sz.h * 0.28, R = Math.min(sz.w * 0.3, sz.h * 0.22)
    S.el('rect', { x: cx - R - 46, y: cy - 30, width: 30, height: 60, rx: 4, fill: 'var(--second)' }, svg)
    S.el('rect', { x: cx + R + 16, y: cy - 30, width: 30, height: 60, rx: 4, fill: 'var(--first)' }, svg)
    S.text(svg, cx - R - 31, cy + 5, 'ش', { size: 14, weight: 700, fill: 'var(--paper)' })
    S.text(svg, cx + R + 31, cy + 5, 'ج', { size: 14, weight: 700, fill: 'var(--paper)' })
    for (var y = -20; y <= 20; y += 10) S.el('line', { x1: cx - R - 14, y1: cy + y, x2: cx + R + 14, y2: cy + y, stroke: 'var(--rule-2)', 'stroke-width': 1, 'stroke-dasharray': '3 4' }, svg)
    var dx = R * Math.cos(theta), dy = R * 0.35 * Math.sin(theta)
    S.el('line', { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy, stroke: 'var(--ink)', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg)
    S.el('circle', { cx: cx, cy: cy, r: 4, fill: 'var(--ink)' }, svg)
    var box = { x: 16, y: sz.h * 0.52, w: sz.w - 40, h: sz.h * 0.42 }
    var top = AC.generator(P.turns, P.area, P.b, 300, 8).peak
    M.live(k, svg, box, tr, [dc ? -top * 0.1 : -top, top], 'ق.د.ك مع الزمن')
  })
})
