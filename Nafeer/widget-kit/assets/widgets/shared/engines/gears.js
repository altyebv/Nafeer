// Engine: gears. Toothed wheels, belts and the speed ratio between them. A driver
// turns at a set speed; meshing gears turn the other way at speed × (driver teeth /
// driven teeth), a belt keeps the direction. Rotation is a transform on a group drawn
// once, so turning costs nothing to redraw.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  engines.gears = {
    /** The pitch radius for [teeth] at [module] px per tooth. */
    radius: function (teeth, module) { return teeth * module / 2 },
    /** A gear outline as a path, centred at 0,0. */
    path: function (teeth, r) {
      var d = '', depth = Math.max(4, r * 0.12), n = teeth * 4
      for (var i = 0; i <= n; i++) {
        var a = i / n * 2 * Math.PI, phase = i % 4, rr = phase === 1 || phase === 2 ? r + depth / 2 : r - depth / 2
        d += (i ? 'L' : 'M') + (rr * Math.cos(a)).toFixed(1) + ' ' + (rr * Math.sin(a)).toFixed(1)
      }
      return d + 'Z'
    },
    /** A gear drawn once at (cx, cy); returns its group, turned with turn(g, degrees). */
    draw: function (k, parent, cx, cy, teeth, r, role) {
      var S = k.svg
      var outer = S.el('g', { transform: 'translate(' + cx + ' ' + cy + ')' }, parent)
      var g = S.el('g', {}, outer)
      S.el('path', { d: engines.gears.path(teeth, r), fill: role === 'second' ? 'var(--paper)' : 'var(--first)', stroke: role === 'second' ? 'var(--second)' : 'var(--first)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g)
      S.el('circle', { r: Math.max(4, r * 0.18), fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2 }, g)
      // One spoke, so the turning shows.
      S.el('line', { x1: 0, y1: 0, x2: r * 0.7, y2: 0, stroke: role === 'second' ? 'var(--second)' : 'var(--paper)', 'stroke-width': 3, 'stroke-linecap': 'round' }, g)
      return g
    },
    turn: function (g, deg) { g.setAttribute('transform', 'rotate(' + deg.toFixed(2) + ')') },
    /** The driven speed for a pair: meshing reverses, a belt or chain keeps the direction. */
    driven: function (rpm, t1, t2, belt) { return (belt ? 1 : -1) * rpm * t1 / t2 },
  }
})()
