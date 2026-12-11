// Engine: optics. Thin lenses on one axis, with real-is-positive distances:
// 1/f = 1/u + 1/v (f < 0 for a diverging lens). Gives the image and draws the two
// principal rays, dashed back to a virtual image. Mirrors follow the same formula.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  engines.optics = {
    /** The image of an object at distance u (> 0) from a lens of focal length f. */
    image: function (f, u) {
      if (Math.abs(u - f) < 1e-6) return { v: Infinity, m: Infinity, real: false, atInfinity: true }
      var v = 1 / (1 / f - 1 / u), m = -v / u
      return { v: v, m: m, real: v > 0, upright: m > 0, size: Math.abs(m) }
    },
    /**
     * The two principal rays from the object's tip (ox, oy), light going left to right:
     * parallel then through the focus, and straight through the centre. Lens at lx,
     * axis at ay, focal length fpx in px; (ix, iy) is the image's tip, or null at infinity.
     */
    rays: function (k, parent, lx, ay, ox, oy, fpx, xmax, ix, iy, real) {
      var S = k.svg, h = ay - oy
      var line = function (x1, y1, x2, y2, dashed) {
        S.el('line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: 'var(--accent-text)', 'stroke-width': 1.75, 'stroke-dasharray': dashed ? '4 4' : null }, parent)
      }
      var y1 = function (x) { return oy + h / fpx * (x - lx) }      // after the lens, through the focus
      var y2 = function (x) { return oy + (ay - oy) / (lx - ox) * (x - ox) } // through the centre
      line(ox, oy, lx, oy)
      line(lx, oy, xmax, y1(xmax))
      line(ox, oy, xmax, y2(xmax))
      if (ix != null && !real) {
        line(lx, oy, ix, iy, true)
        line(ox, oy, ix, iy, true)
      }
    },
  }
})()
