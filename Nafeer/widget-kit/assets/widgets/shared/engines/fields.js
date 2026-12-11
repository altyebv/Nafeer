// Engine: fields. Point sources of a field (electric charges; with the same law,
// masses or magnetic poles): the field at a point, and field lines traced from the
// sources, leaving the positive ones and ending on the negative.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  /** The field at (x, y) from sources [{ x, y, q }], inverse square, px units. */
  function field(src, x, y) {
    var ex = 0, ey = 0
    src.forEach(function (s) {
      var dx = x - s.x, dy = y - s.y, r2 = dx * dx + dy * dy + 1, r = Math.sqrt(r2)
      ex += s.q * dx / (r2 * r); ey += s.q * dy / (r2 * r)
    })
    return { x: ex, y: ey }
  }

  engines.fields = {
    field: field,
    /**
     * Field lines: [perSource] lines leave each positive source (each negative one
     * when all are negative), stepped along the field until they reach another
     * source or leave the box. Returns arrays of points.
     */
    lines: function (src, box, perSource, stepPx) {
      var out = [], h = stepPx || 4
      var anyPos = src.some(function (s) { return s.q > 0 })
      src.forEach(function (s) {
        if (anyPos ? s.q <= 0 : s.q >= 0) return
        var dir = s.q > 0 ? 1 : -1
        for (var i = 0; i < perSource; i++) {
          var a = (i + 0.5) * 2 * Math.PI / perSource
          var x = s.x + 10 * Math.cos(a), y = s.y + 10 * Math.sin(a), pts = [[x, y]]
          for (var n = 0; n < 500; n++) {
            var e = field(src, x, y), m = Math.hypot(e.x, e.y)
            if (m < 1e-12) break
            x += dir * h * e.x / m; y += dir * h * e.y / m
            pts.push([x, y])
            if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) break
            if (src.some(function (o) { return o !== s && Math.hypot(o.x - x, o.y - y) < 8 })) break
          }
          out.push(pts)
        }
      })
      return out
    },
  }
})()
