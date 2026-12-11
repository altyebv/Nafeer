// Two gears, or two pulleys on a belt: set the teeth of each and the driver's speed,
// and watch the driven one turn faster or slower, the same way or the other. The
// speed ratio and the driven speed are read. Engine: gears. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var Gr = engines.gears
  var P = k.opts({ t1: 12, t2: 24, rpm: 30, belt: false })
  k.goal({}, null)
  var a1 = 0, a2 = 0, belt = P.belt, run = null, g1 = null, g2 = null, built = ''

  var out = k.readouts([
    { id: 'ratio', name: 'نسبة السرعة' },
    { id: 'n2', name: 'سرعة المُدار', unit: 'لفة/د', swatch: 'second' },
  ])
  var s1 = k.slider({ label: 'أسنان الدافع', swatch: 'first', min: 8, max: 40, step: 2, value: P.t1, start: true })
  var s2 = k.slider({ label: 'أسنان المُدار', swatch: 'second', min: 8, max: 40, step: 2, value: P.t2, start: true })
  var row = k.row()
  var go = k.action({ parent: row, text: 'شغّل', icon: 'play', onClick: toggle })
  k.choice({ parent: row, label: 'النقل', options: [[false, 'تعشيق'], [true, 'سير']], value: belt, onChange: function (v) { belt = v } })
  k.onReset(function () { s1.set(P.t1); s2.set(P.t2); a1 = a2 = 0 })

  function toggle() {
    if (run) { run.stop(); run = null; go.set({ text: 'شغّل', icon: 'play', secondary: false }); return }
    go.set({ text: 'وقّف', icon: 'pause', secondary: true })
    // Steady motion: it keeps turning until stopped, and pauses in the background.
    run = k.loop(function (_, dt) {
      var n2 = Gr.driven(P.rpm, s1.value, s2.value, belt)
      a1 += P.rpm / 60 * 360 * dt
      a2 += n2 / 60 * 360 * dt
      if (g1) Gr.turn(g1, a1)
      if (g2) Gr.turn(g2, a2)
    })
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    var key = [sz.w, sz.h, s1.value, s2.value, belt].join()
    var n2 = Gr.driven(P.rpm, s1.value, s2.value, belt)
    out.set('ratio', k.fmt.num(s1.value / s2.value, 2))
    out.set('n2', k.fmt.num(Math.abs(n2), 1) + (n2 < 0 ? ' عكس' : ' نفس الاتجاه'))
    out.hit('ratio', k.meet({ ratio: s1.value / s2.value, n2: Math.abs(n2) }))
    if (key === built) return
    built = key
    S.clear(svg)
    var module = Math.min((sz.w - 60) / (s1.value + s2.value + (belt ? 16 : 0)), (sz.h - 70) / Math.max(s1.value, s2.value))
    var r1 = Gr.radius(s1.value, module), r2 = Gr.radius(s2.value, module), cy = sz.h / 2
    var gap = belt ? 40 : 0
    // The driver on the right, as the page reads.
    var c1 = sz.w / 2 + r2 + gap / 2, c2 = c1 - r1 - r2 - gap
    if (belt) {
      S.el('path', { d: 'M' + c1 + ' ' + (cy - r1) + ' L' + c2 + ' ' + (cy - r2) + ' M' + c1 + ' ' + (cy + r1) + ' L' + c2 + ' ' + (cy + r2), stroke: 'var(--ink)', 'stroke-width': 3 }, svg)
    }
    g1 = Gr.draw(k, svg, c1, cy, s1.value, r1, 'first')
    g2 = Gr.draw(k, svg, c2, cy, s2.value, r2, 'second')
    // Meshing gears: the driven one starts half a tooth on, so the teeth interlock.
    if (!belt && !run) a2 = 180 / s2.value
    Gr.turn(g1, a1); Gr.turn(g2, a2)
    S.text(svg, c1, cy + r1 + 26, 'الدافع، ' + k.fmt.num(P.rpm) + ' لفة/د', { size: 12 })
    S.text(svg, c2, cy + r2 + 26, 'المُدار', { size: 12 })
  })
})
