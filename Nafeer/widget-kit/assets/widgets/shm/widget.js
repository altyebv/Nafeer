// Simple harmonic motion: a mass on a spring, pulled and let go. The motion and its
// displacement–time graph run together, so the period is read off the graph and
// checked against T = 2π√(m/k). Engine: motion. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var M = engines.motion
  var P = k.opts({ k: 40, m: 1, amp: 0.1, damping: 0 })
  k.goal({}, null)
  var state = [P.amp, 0], t = 0, running = null
  var tr = M.trace(4)
  var period = function () { return 2 * Math.PI * Math.sqrt(sm.value / sk.value) }

  var out = k.readouts([
    { id: 'T', name: 'الزمن الدوري ز', unit: 'ث' },
    { id: 'x', name: 'الإزاحة س', unit: 'سم' },
  ])
  var sk = k.slider({ label: 'ثابت النابض', unit: 'نيوتن/م', min: 10, max: 160, step: 10, value: P.k, start: true, onInput: restart })
  var sm = k.slider({ label: 'الكتلة', unit: 'كجم', swatch: 'first', min: 0.5, max: 4, step: 0.5, value: P.m, start: true, onInput: restart, format: function (v) { return k.fmt.num(v, 1) } })
  var go = k.action({ text: 'سيبها', icon: 'play', onClick: toggle })
  k.onReset(function () { sk.set(P.k); sm.set(P.m); restart() })

  function deriv(s) { return [s[1], -sk.value / sm.value * s[0] - P.damping * s[1]] }
  function restart() { if (running) running.stop(); running = null; state = [P.amp, 0]; t = 0; tr.clear(); go.set({ text: 'سيبها', icon: 'play', secondary: false }) }
  function toggle() {
    if (running) { running.stop(); running = null; go.set({ text: 'كمّل', icon: 'play', secondary: false }); return }
    go.set({ text: 'وقّف', icon: 'pause', secondary: true })
    running = k.loop(function (_, dt) {
      state = M.advance(deriv, state, t, dt)
      t += dt
      tr.push(t, state[0])
      k.drawNow()
    })
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var T = period()
    out.set('T', k.fmt.num(T, 2))
    out.set('x', k.fmt.num(state[0] * 100, 1))
    out.hit('T', k.meet({ T: T }))
    // The spring and the mass, the wall on the right.
    var y = sz.h * 0.28, wall = sz.w - 24, rest = sz.w * 0.5, scale = sz.w * 1.4
    var mx = rest - state[0] * scale, mw = 34 + 10 * Math.cbrt(sm.value)
    S.el('line', { x1: wall, y1: y - 40, x2: wall, y2: y + 40, stroke: 'var(--ink)', 'stroke-width': 3 }, svg)
    S.el('line', { x1: 16, y1: y + mw / 2 + 2, x2: wall, y2: y + mw / 2 + 2, stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg)
    var coils = 12, x0 = mx + mw / 2, len = wall - x0, pts = ['M' + wall + ' ' + y]
    for (var i = 1; i < coils; i++) pts.push('L' + (wall - len * i / coils) + ' ' + (y + (i % 2 ? -12 : 12)))
    pts.push('L' + x0 + ' ' + y)
    S.el('path', { d: pts.join(' '), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg)
    S.el('rect', { x: mx - mw / 2, y: y - mw / 2, width: mw, height: mw, rx: 4, fill: 'var(--first)' }, svg)
    S.el('line', { x1: rest, y1: y - 52, x2: rest, y2: y + mw / 2 + 2, stroke: 'var(--rule-2)', 'stroke-dasharray': '3 4' }, svg)
    S.text(svg, rest, y - 58, 'موضع الاتزان', { size: 11, weight: 400, fill: 'var(--ink-2)' })
    // The recorder below it.
    var box = { x: 16, y: sz.h * 0.52, w: sz.w - 40, h: sz.h * 0.42 }
    M.live(k, svg, box, tr, [-P.amp * 1.2, P.amp * 1.2], 'س مع الزمن')
  })
})
