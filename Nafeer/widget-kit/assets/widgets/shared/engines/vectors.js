// Engine: vectors. Forces as arrows: adding them, resolving them, their moments.
// Angles are in degrees, counter-clockwise from the positive x axis (to the right).
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}
  var R = Math.PI / 180

  engines.vectors = {
    of: function (mag, deg) { return { x: mag * Math.cos(deg * R), y: mag * Math.sin(deg * R) } },
    sum: function (list) { return list.reduce(function (a, v) { return { x: a.x + v.x, y: a.y + v.y } }, { x: 0, y: 0 }) },
    mag: function (v) { return Math.hypot(v.x, v.y) },
    /** The angle in [0, 360). */
    angle: function (v) { var a = Math.atan2(v.y, v.x) / R; return (a + 360) % 360 },
    /** The moment of force f applied at point p about pivot o (counter-clockwise positive). */
    moment: function (f, p, o) { return (p.x - o.x) * f.y - (p.y - o.y) * f.x },
    /**
     * Draws a force from (ox, oy) in scene units, y up: [scale] px per newton. o: color,
     * dashed, label, width. Returns the tip in scene coordinates.
     */
    draw: function (k, parent, ox, oy, v, scale, o) {
      o = o || {}
      var tx = ox + v.x * scale, ty = oy - v.y * scale
      var g = k.svg.arrow(parent, ox, oy, tx, ty, { color: o.color, width: o.width || 2.5 })
      if (o.dashed) g.setAttribute('stroke-dasharray', '5 5')
      if (o.label) k.svg.text(parent, tx + (v.x >= 0 ? 12 : -12), ty - 8, o.label, { fill: o.color || 'var(--ink)', anchor: v.x >= 0 ? 'start' : 'end', rtl: false, weight: 700 })
      return { x: tx, y: ty }
    },
  }
})()
