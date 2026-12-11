// Engine: solids. The engineering drawing book's round and pointed solids, which the
// projection widget's ortho.js (flat faces only) does not draw: a cylinder, a cone, a
// right prism and a pyramid on a regular base. Draws them in isometric or oblique
// view with hidden edges dashed, and unfolds their surfaces (the development).
// A solid: { kind: 'cylinder'|'cone'|'prism'|'pyramid', r, h, n } (n sides; r the
// base's radius, to the corners).
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}
  var C30 = Math.cos(Math.PI / 6), S30 = 0.5

  /** 3D (x right, y up, z towards the viewer's left) to the page, y down. */
  var VIEWS = {
    isometric: function (x, y, z) { return [(x - z) * C30, -y + (x + z) * S30] },
    oblique: function (x, y, z) { return [x + z * 0.5 * Math.cos(Math.PI / 4), -y + z * 0.5 * Math.sin(Math.PI / 4)] },
  }
  // Where the viewer is, for which faces are seen.
  var EYE = { isometric: [1, 1, 1], oblique: [0.35, 0.35, 1] }
  var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }

  function ring(r, y, n, phase) {
    var pts = []
    for (var i = 0; i < n; i++) { var a = phase + i * 2 * Math.PI / n; pts.push({ a: a, p: [r * Math.cos(a), y, r * Math.sin(a)] }) }
    return pts
  }

  /** The solid as lines in 3D: [{ a: [x,y,z], b: [x,y,z], seen }]. */
  function edges(s, view) {
    var eye = EYE[view], out = []
    var seenSide = function (nx, ny, nz) { return dot([nx, ny, nz], eye) > 0 }
    if (s.kind === 'cylinder' || s.kind === 'cone') {
      var N = 72, base = ring(s.r, 0, N, 0), top = s.kind === 'cylinder' ? ring(s.r, s.h, N, 0) : null
      for (var i = 0; i < N; i++) {
        var a = base[i], b = base[(i + 1) % N], m = (a.a + b.a) / 2 + (i === N - 1 ? Math.PI : 0)
        var front = s.kind === 'cylinder' ? seenSide(Math.cos(m), 0, Math.sin(m)) : seenSide(Math.cos(m) * s.h, s.r, Math.sin(m) * s.h)
        out.push({ a: a.p, b: b.p, seen: front })
        if (top) out.push({ a: top[i].p, b: top[(i + 1) % N].p, seen: true })
      }
      return { lines: out, outline: s.kind }
    }
    var n = s.n || 6, ph = Math.PI / 2 + Math.PI / n
    var bot = ring(s.r, 0, n, ph), tp = s.kind === 'prism' ? ring(s.r, s.h, n, ph) : null, apex = [0, s.h, 0]
    var faceSeen = []
    for (var j = 0; j < n; j++) {
      var mid = ph + (j + 0.5) * 2 * Math.PI / n
      faceSeen.push(s.kind === 'prism' ? seenSide(Math.cos(mid), 0, Math.sin(mid)) : seenSide(Math.cos(mid) * s.h, s.r * Math.cos(Math.PI / n), Math.sin(mid) * s.h))
    }
    for (j = 0; j < n; j++) {
      var nxt = (j + 1) % n, prev = (j - 1 + n) % n
      out.push({ a: bot[j].p, b: bot[nxt].p, seen: faceSeen[j] })
      if (tp) {
        out.push({ a: tp[j].p, b: tp[nxt].p, seen: true })
        out.push({ a: bot[j].p, b: tp[j].p, seen: faceSeen[j] || faceSeen[prev] })
      } else out.push({ a: bot[j].p, b: apex, seen: faceSeen[j] || faceSeen[prev] })
    }
    return { lines: out }
  }

  engines.solids = {
    views: VIEWS,
    /** Draws the solid fitted in box { x, y, w, h }. */
    draw: function (k, parent, s, view, box) {
      var P = VIEWS[view] || VIEWS.isometric, E = edges(s, view)
      var pts = []
      E.lines.forEach(function (l) { pts.push(P.apply(null, l.a), P.apply(null, l.b)) })
      // Round solids: their side outline (the two generator lines seen edge on).
      var sil = []
      if (s.kind === 'cylinder' || s.kind === 'cone') {
        var N = 360, best = [null, null]
        for (var i = 0; i < N; i++) {
          var a = i / N * 2 * Math.PI, q = P(s.r * Math.cos(a), 0, s.r * Math.sin(a)), key
          if (s.kind === 'cylinder') key = q[0]
          else { var ap = P(0, s.h, 0); key = Math.atan2(q[0] - ap[0], q[1] - ap[1]) }
          if (!best[0] || key < best[0].key) best[0] = { key: key, a: a }
          if (!best[1] || key > best[1].key) best[1] = { key: key, a: a }
        }
        best.forEach(function (b) {
          var p0 = [s.r * Math.cos(b.a), 0, s.r * Math.sin(b.a)]
          sil.push({ a: p0, b: s.kind === 'cylinder' ? [p0[0], s.h, p0[2]] : [0, s.h, 0] })
        })
        sil.forEach(function (l) { pts.push(P.apply(null, l.a), P.apply(null, l.b)) })
      }
      var xs = pts.map(function (p) { return p[0] }), ys = pts.map(function (p) { return p[1] })
      var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys)
      var sc = Math.min(box.w / (maxX - minX || 1), box.h / (maxY - minY || 1))
      var ox = box.x + (box.w - (maxX - minX) * sc) / 2 - minX * sc, oy = box.y + (box.h - (maxY - minY) * sc) / 2 - minY * sc
      var T = function (p) { var q = P.apply(null, p); return [ox + q[0] * sc, oy + q[1] * sc] }
      var g = k.svg.el('g', {}, parent)
      var line = function (a, b, seen) {
        var A = T(a), B = T(b)
        k.svg.el('line', { x1: A[0], y1: A[1], x2: B[0], y2: B[1], stroke: seen ? 'var(--ink)' : 'var(--ink-2)', 'stroke-width': seen ? 2 : 1.25, 'stroke-dasharray': seen ? null : '4 3', 'stroke-linecap': 'round' }, g)
      }
      E.lines.forEach(function (l) { line(l.a, l.b, l.seen) })
      sil.forEach(function (l) { line(l.a, l.b, true) })
      return g
    },

    /**
     * The development as shapes in the solid's units: { shapes: [{ kind, … }], size }.
     * Each shape carries `order` (0–1): when the unfold slider passes it, it shows.
     */
    development: function (s) {
      var shapes = [], TAU = 2 * Math.PI
      if (s.kind === 'cylinder') {
        var L = TAU * s.r
        shapes.push({ kind: 'rect', x: 0, y: 0, w: L, h: s.h, grow: 'w', order: 0 })
        shapes.push({ kind: 'circle', cx: s.r, cy: -s.r, r: s.r, order: 0.95 })
        shapes.push({ kind: 'circle', cx: s.r, cy: s.h + s.r, r: s.r, order: 0.95 })
        return { shapes: shapes, facts: { length: L, angle: null, slant: null } }
      }
      if (s.kind === 'cone') {
        var sl = Math.hypot(s.r, s.h), ang = 360 * s.r / sl
        shapes.push({ kind: 'sector', cx: 0, cy: 0, r: sl, angle: ang, grow: 'angle', order: 0 })
        var mid = (ang / 2) * Math.PI / 180
        shapes.push({ kind: 'circle', cx: (sl + s.r) * Math.sin(mid), cy: (sl + s.r) * Math.cos(mid), r: s.r, order: 0.95 })
        return { shapes: shapes, facts: { length: TAU * s.r, angle: ang, slant: sl } }
      }
      var n = s.n || 6, side = 2 * s.r * Math.sin(Math.PI / n), inr = s.r * Math.cos(Math.PI / n)
      if (s.kind === 'prism') {
        for (var i = 0; i < n; i++) shapes.push({ kind: 'rect', x: i * side, y: 0, w: side, h: s.h, order: i / n })
        shapes.push({ kind: 'poly', n: n, cx: side / 2, cy: -inr, r: s.r, flip: false, order: 0.95 })
        shapes.push({ kind: 'poly', n: n, cx: side / 2, cy: s.h + inr, r: s.r, flip: true, order: 0.95 })
        return { shapes: shapes, facts: { length: n * side, angle: null, slant: null } }
      }
      // Pyramid: triangles fanned about the apex.
      var edge = Math.hypot(s.r, s.h), phi = 2 * Math.asin(side / (2 * edge))
      for (var j = 0; j < n; j++) {
        var a1 = j * phi, a2 = (j + 1) * phi
        shapes.push({ kind: 'tri', pts: [[0, 0], [edge * Math.sin(a1), edge * Math.cos(a1)], [edge * Math.sin(a2), edge * Math.cos(a2)]], order: j / n })
      }
      var m0 = phi / 2, slantH = Math.sqrt(edge * edge - side * side / 4)
      shapes.push({ kind: 'poly', n: n, cx: (slantH + inr) * Math.sin(m0), cy: (slantH + inr) * Math.cos(m0), r: s.r, rot: -m0, order: 0.95 })
      return { shapes: shapes, facts: { length: n * side, angle: n * phi * 180 / Math.PI, slant: edge } }
    },

    /** Draws a development unfolded to t (0–1), fitted in box. */
    drawDevelopment: function (k, parent, dev, t, box) {
      var S = k.svg, g = S.el('g', {}, parent), pts = []
      dev.shapes.forEach(function (sh) {
        if (sh.kind === 'rect') pts.push([sh.x, sh.y], [sh.x + sh.w, sh.y + sh.h])
        else if (sh.kind === 'circle' || sh.kind === 'poly') pts.push([sh.cx - sh.r, sh.cy - sh.r], [sh.cx + sh.r, sh.cy + sh.r])
        else if (sh.kind === 'sector') { pts.push([0, 0]); for (var a = 0; a <= sh.angle; a += 5) pts.push([sh.r * Math.sin(a * Math.PI / 180), sh.r * Math.cos(a * Math.PI / 180)]) }
        else if (sh.kind === 'tri') sh.pts.forEach(function (p) { pts.push(p) })
      })
      var xs = pts.map(function (p) { return p[0] }), ys = pts.map(function (p) { return p[1] })
      var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys)
      var sc = Math.min(box.w / (maxX - minX), box.h / (maxY - minY))
      // Laid out right to left, as the page reads: x is mirrored.
      var X = function (x) { return box.x + box.w - ((box.w - (maxX - minX) * sc) / 2 + (x - minX) * sc) }
      var Y = function (y) { return box.y + (box.h - (maxY - minY) * sc) / 2 + (y - minY) * sc }
      var style = { fill: 'var(--accent-tint)', stroke: 'var(--ink)', 'stroke-width': 1.75, 'stroke-linejoin': 'round' }
      dev.shapes.forEach(function (sh) {
        if (sh.order > t + 1e-6) return
        var st = Object.assign({}, style)
        if (sh.kind === 'rect') {
          var w = sh.grow === 'w' ? sh.w * Math.max(0.02, t) : sh.w
          var x1 = X(sh.x), x2 = X(sh.x + w)
          S.el('rect', Object.assign(st, { x: Math.min(x1, x2), y: Y(sh.y), width: Math.abs(x2 - x1), height: (sh.h) * sc }), g)
          if (sh.grow === 'w') for (var gx = 0; gx <= w + 1e-6; gx += sh.w / 12) S.el('line', { x1: X(gx), y1: Y(0), x2: X(gx), y2: Y(sh.h), stroke: 'var(--rule-2)', 'stroke-width': 1 }, g)
        } else if (sh.kind === 'circle') {
          S.el('circle', Object.assign(st, { cx: X(sh.cx), cy: Y(sh.cy), r: sh.r * sc }), g)
        } else if (sh.kind === 'sector') {
          var ang = sh.angle * Math.max(0.02, t) * Math.PI / 180, d = 'M' + X(0) + ' ' + Y(0)
          for (var a2 = 0; a2 <= ang + 1e-9; a2 += Math.min(0.05, ang)) d += ' L' + X(sh.r * Math.sin(a2)) + ' ' + Y(sh.r * Math.cos(a2))
          S.el('path', Object.assign(st, { d: d + ' Z' }), g)
        } else if (sh.kind === 'tri') {
          S.el('path', Object.assign(st, { d: 'M' + sh.pts.map(function (p) { return X(p[0]) + ' ' + Y(p[1]) }).join(' L') + ' Z' }), g)
        } else if (sh.kind === 'poly') {
          var dp = ''
          for (var i = 0; i < sh.n; i++) {
            var aa = (sh.rot || 0) + (sh.flip ? Math.PI : 0) + Math.PI / 2 + Math.PI / sh.n + i * 2 * Math.PI / sh.n
            dp += (i ? ' L' : 'M') + X(sh.cx + sh.r * Math.cos(aa)) + ' ' + Y(sh.cy + sh.r * Math.sin(aa))
          }
          S.el('path', Object.assign(st, { d: dp + ' Z' }), g)
        }
      })
      return g
    },
  }
})()
