// Engine: motion. A time stepper for anything that moves by a rule (a spring, a
// pendulum, an orbit, a fall) and the live graph that follows it.
//   var M = engines.motion
//   s = M.rk4(deriv, s, t, dt)        one step of the state array s
//   var tr = M.trace(seconds)         a moving window of (t, value) for the graph
//   M.live(k, parent, box, tr, yr)    draws the window as a curve, newest on the right edge
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  function add(a, b, f) { return a.map(function (v, i) { return v + b[i] * f }) }

  engines.motion = {
    /** One fourth-order Runge-Kutta step: deriv(s, t) returns ds/dt for the state array s. */
    rk4: function (deriv, s, t, dt) {
      var k1 = deriv(s, t)
      var k2 = deriv(add(s, k1, dt / 2), t + dt / 2)
      var k3 = deriv(add(s, k2, dt / 2), t + dt / 2)
      var k4 = deriv(add(s, k3, dt), t + dt)
      return s.map(function (v, i) { return v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) })
    },
    /** Steps [s] forward by [dt] in small steps of at most [h]; returns the new state. */
    advance: function (deriv, s, t, dt, h) {
      h = h || 1 / 240
      var n = Math.max(1, Math.ceil(dt / h)), step = dt / n
      for (var i = 0; i < n; i++) s = engines.motion.rk4(deriv, s, t + i * step, step)
      return s
    },
    /** The last [span] seconds of a value, for a live graph. */
    trace: function (span) {
      var pts = []
      return {
        span: span, pts: pts,
        push: function (t, v) { pts.push([t, v]); while (pts.length > 2 && pts[0][0] < t - span) pts.shift() },
        clear: function () { pts.length = 0 },
      }
    },
    /**
     * The trace drawn in a box: time runs from left (oldest) to right (now), the way
     * a recorder's paper moves; zero line and the value's range [yr] marked.
     */
    live: function (k, parent, box, tr, yr, label) {
      var S = k.svg, g = S.el('g', {}, parent)
      var now = tr.pts.length ? tr.pts[tr.pts.length - 1][0] : 0
      var X = function (t) { return box.x + box.w - (now - t) / tr.span * box.w }
      var Y = function (v) { return box.y + box.h - (v - yr[0]) / (yr[1] - yr[0]) * box.h }
      S.el('line', { x1: box.x, y1: Y(0), x2: box.x + box.w, y2: Y(0), stroke: 'var(--ink)', 'stroke-width': 1.5 }, g)
      S.el('line', { x1: box.x + box.w, y1: box.y, x2: box.x + box.w, y2: box.y + box.h, stroke: 'var(--rule-2)', 'stroke-width': 1 }, g)
      if (tr.pts.length > 1) {
        var d = tr.pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1) }).join(' ')
        S.el('path', { d: d, fill: 'none', stroke: 'var(--first)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g)
        var last = tr.pts[tr.pts.length - 1]
        S.el('circle', { cx: X(last[0]), cy: Y(last[1]), r: 5, fill: 'var(--first)', stroke: 'var(--paper)', 'stroke-width': 2 }, g)
      }
      if (label) S.text(g, box.x + 4, box.y + 12, label, { size: 12, weight: 400, fill: 'var(--ink-2)', anchor: 'start', rtl: false })
      return { X: X, Y: Y }
    },
  }
})()
