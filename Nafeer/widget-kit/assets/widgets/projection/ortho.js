// Solids and their orthographic views, for the projection widget.
//
// A solid is a union of prisms. Each prism is a polygon (convex or not) drawn in
// the plane of two axes and pushed along the third:
//   { axis: 'y', poly: [[x, z], …], from: y0, to: y1 }
// Axes: x is the length (to the right as seen from the front), y the depth (away
// from the front viewer), z the height. Units are millimetres. Pieces may touch
// but must not overlap.
//
// Round and pointed pieces (curved faces): a piece may be tapered, its far end the
// polygon scaled by `taper` about its centre (0 = a point: a cone or pyramid), and
// `smooth`, its side edges not creases but a curved face, drawn only where they are
// the outline seen from a view (a cylinder's or a cone's sides). Written as
//   { cylinder: { axis, at: [u, v], r, from, to } }   { cone: { … } }
//   { prism: { axis, at, r, n, from, to } }           { pyramid: { … n … } }
// where u, v are the piece's own plane axes (for axis 'z': x and y). A cone or a
// pyramid points towards the larger coordinate.
//
// From a solid this file computes:
//   lines(solid, view)   the edges seen from a view: visible ones and hidden ones,
//                        as 2D segments, merged so each line is drawn once;
//   hit(solid, o, d)     the first surface a ray meets and its normal, for the
//                        shaded picture.
// A view is { d, r, u }: the looking direction and the screen's right and up.
// camera(yaw, pitch) builds one; FRONT, SIDE and TOP are the three principal ones
// (the side view looks from the left, as the first-angle system places it).
(function (root) {
  'use strict'

  var LOCAL = { x: [1, 2, 0], y: [0, 2, 1], z: [0, 1, 2] }
  var BIG = 1e6

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

  /** A box from corner to corner. */
  function box(x0, y0, z0, x1, y1, z1) {
    return { axis: 'z', poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], from: z0, to: z1 }
  }

  /** A regular polygon (or a circle as many sides) about [at], radius r. */
  function ngon(at, r, n, phase) {
    var out = []
    for (var i = 0; i < n; i++) { var a = (phase || 0) + i * 2 * Math.PI / n; out.push([at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)]) }
    return out
  }

  /** The shorthand pieces (cylinder, cone, prism, pyramid) as tapered or smooth prisms. */
  function shorthand(p) {
    var kind = p.cylinder ? 'cylinder' : p.cone ? 'cone' : p.prism ? 'prism' : p.pyramid ? 'pyramid' : null
    if (!kind) return p
    var o = p[kind], round = kind === 'cylinder' || kind === 'cone'
    return {
      axis: o.axis || 'z', poly: ngon(o.at, o.r, round ? 48 : o.n || 6, round ? 0 : Math.PI / 2 + Math.PI / (o.n || 6)),
      from: o.from, to: o.to, taper: kind === 'cone' || kind === 'pyramid' ? 0 : 1, smooth: round, c: o.at.slice(),
    }
  }

  /** A solid from its pieces ([x0,y0,z0,x1,y1,z1] for a box, a prism, or a round piece). */
  function solid(pieces) {
    var ps = pieces.map(function (p0) {
      var p = Array.isArray(p0) ? p0 : shorthand(p0)
      var q = Array.isArray(p) ? box.apply(null, p) : { axis: p.axis, poly: p.poly.map(function (v) { return v.slice() }), from: Math.min(p.from, p.to), to: Math.max(p.from, p.to), taper: p.taper != null ? p.taper : 1, smooth: !!p.smooth, c: p.c }
      if (q.taper == null) q.taper = 1
      var area = 0
      for (var i = 0; i < q.poly.length; i++) {
        var a = q.poly[i], b = q.poly[(i + 1) % q.poly.length]
        area += a[0] * b[1] - b[0] * a[1]
      }
      if (area < 0) q.poly.reverse()
      q.L = LOCAL[q.axis]
      if (!q.c) q.c = [q.poly.reduce(function (a, v) { return a + v[0] }, 0) / q.poly.length, q.poly.reduce(function (a, v) { return a + v[1] }, 0) / q.poly.length]
      q.top = topPoly(q)
      var lo = [BIG, BIG, BIG], hi = [-BIG, -BIG, -BIG]
      ;[[q.poly, q.from], [q.top, q.to]].forEach(function (pw) {
        pw[0].forEach(function (v) {
          var p3 = world(q, v[0], v[1], pw[1])
          for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p3[k]); hi[k] = Math.max(hi[k], p3[k]) }
        })
      })
      q.lo = lo; q.hi = hi
      // Each side face's outward normal, for tapered pieces and for smooth outlines.
      q.sideN = q.poly.map(function (a, i) {
        var b = q.poly[(i + 1) % q.poly.length]
        if (q.taper === 1) {
          // A straight prism: the polygon's own outward normal (it is counter-clockwise).
          var n2 = [0, 0, 0], ux = b[1] - a[1], uy = -(b[0] - a[0]), l = Math.hypot(ux, uy) || 1
          n2[q.L[0]] = ux / l; n2[q.L[1]] = uy / l
          return n2
        }
        var A = world(q, a[0], a[1], q.from), B = world(q, b[0], b[1], q.from)
        var T = world(q, q.top[i][0], q.top[i][1], q.to)
        if (Math.hypot(T[0] - A[0], T[1] - A[1], T[2] - A[2]) < 1e-9) T = world(q, q.top[(i + 1) % q.poly.length][0], q.top[(i + 1) % q.poly.length][1], q.to)
        var n = norm(cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [T[0] - A[0], T[1] - A[1], T[2] - A[2]]))
        var C = world(q, q.c[0], q.c[1], q.from)
        if (dot(n, [A[0] - C[0], A[1] - C[1], A[2] - C[2]]) < 0) n = [-n[0], -n[1], -n[2]]
        return n
      })
      return q
    })
    var lo = [BIG, BIG, BIG], hi = [-BIG, -BIG, -BIG]
    ps.forEach(function (q) { for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q.lo[k]); hi[k] = Math.max(hi[k], q.hi[k]) } })
    return { pieces: ps, lo: lo, hi: hi, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] }
  }

  function topPoly(q) {
    if (q.taper === 1) return q.poly
    return q.poly.map(function (v) { return [q.c[0] + (v[0] - q.c[0]) * q.taper, q.c[1] + (v[1] - q.c[1]) * q.taper] })
  }
  /** How much of the base polygon a tapered piece keeps at height w. */
  function kAt(q, w) { return 1 - (1 - q.taper) * (w - q.from) / (q.to - q.from) }

  function world(q, u, v, w) {
    var p = [0, 0, 0]
    p[q.L[0]] = u; p[q.L[1]] = v; p[q.L[2]] = w
    return p
  }

  // ── Inside ────────────────────────────────────────────────────────────────

  function pip(poly, u, v) {
    var c = false
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j]
      if ((a[1] > v) !== (b[1] > v) && u < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0]) c = !c
    }
    return c
  }

  function edgeDist(poly, u, v) {
    var best = BIG
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length]
      var ex = b[0] - a[0], ey = b[1] - a[1]
      var t = ((u - a[0]) * ex + (v - a[1]) * ey) / (ex * ex + ey * ey)
      t = Math.max(0, Math.min(1, t))
      best = Math.min(best, Math.hypot(u - a[0] - t * ex, v - a[1] - t * ey))
    }
    return best
  }

  /** Strictly inside the polygon, at least m from its edges. */
  function in2(poly, u, v, m) {
    return pip(poly, u, v) && (m <= 0 || edgeDist(poly, u, v) > m)
  }

  function insidePiece(q, p, m) {
    var w = p[q.L[2]]
    if (!(w > q.from + m && w < q.to - m)) return false
    if (q.taper === 1) return in2(q.poly, p[q.L[0]], p[q.L[1]], m)
    var k = kAt(q, w)
    if (k < 1e-6) return false
    return in2(q.poly, q.c[0] + (p[q.L[0]] - q.c[0]) / k, q.c[1] + (p[q.L[1]] - q.c[1]) / k, m / k)
  }

  /**
   * A tapered piece's intervals, found by stepping along the ray inside its box and
   * closing in on each crossing. Normals from the face nearest where the ray enters.
   */
  function taperedIntervals(q, o, d, m) {
    var t0 = -BIG, t1 = BIG
    for (var k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-12) { if (o[k] < q.lo[k] - 1e-9 || o[k] > q.hi[k] + 1e-9) return []; continue }
      var a = (q.lo[k] - o[k]) / d[k], b = (q.hi[k] - o[k]) / d[k]
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b))
    }
    if (!(t1 > t0)) return []
    var at = function (t) { return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] }
    var ins = function (t) { return insidePiece(q, at(t), m) }
    var edge = function (lo, hi, want) { for (var i = 0; i < 30; i++) { var mid = (lo + hi) / 2; if (ins(mid) === want) hi = mid; else lo = mid } return hi }
    var N = 120, out = [], prev = ins(t0), start = t0, tp = t0
    for (var i = 1; i <= N; i++) {
      var t = t0 + (t1 - t0) * i / N, cur = ins(t)
      if (cur !== prev) {
        var tb = edge(tp, t, cur)
        if (cur) start = tb
        else out.push([start, tb, normalAt(q, at(start))])
        prev = cur
      }
      tp = t
    }
    if (prev) out.push([start, t1, normalAt(q, at(start))])
    return out
  }

  function normalAt(q, p) {
    var w = p[q.L[2]], n = [0, 0, 0], span = q.to - q.from
    if (Math.abs(w - q.from) < 1e-4 * span) { n[q.L[2]] = -1; return n }
    if (Math.abs(w - q.to) < 1e-4 * span && q.taper > 0) { n[q.L[2]] = 1; return n }
    var k = kAt(q, w), u = q.c[0] + (p[q.L[0]] - q.c[0]) / k, v = q.c[1] + (p[q.L[1]] - q.c[1]) / k, best = 0, bd = BIG
    for (var i = 0; i < q.poly.length; i++) {
      var dd = edgeDist([q.poly[i], q.poly[(i + 1) % q.poly.length]], u, v)
      if (dd < bd) { bd = dd; best = i }
    }
    return q.sideN[best]
  }

  function inside(s, p, m) {
    for (var i = 0; i < s.pieces.length; i++) if (insidePiece(s.pieces[i], p, m || 0)) return true
    return false
  }

  // ── Rays ──────────────────────────────────────────────────────────────────

  /**
   * Where the ray o + t·d is strictly inside the prism, as [[t0, t1, n0], …]
   * with n0 the outward normal where it enters. m keeps a grazing ray outside.
   */
  function intervals(q, o, d, m) {
    if (q.taper !== 1) return taperedIntervals(q, o, d, m)
    var L = q.L
    var ow = o[L[2]], dw = d[L[2]]
    var s0, s1, sn
    if (Math.abs(dw) < 1e-12) {
      if (!(ow > q.from + m && ow < q.to - m)) return []
      s0 = -BIG; s1 = BIG; sn = null
    } else {
      var ta = (q.from - ow) / dw, tb = (q.to - ow) / dw
      s0 = Math.min(ta, tb); s1 = Math.max(ta, tb)
      var nw = [0, 0, 0]; nw[L[2]] = dw > 0 ? -1 : 1
      sn = nw
    }
    var ou = o[L[0]], ov = o[L[1]], du = d[L[0]], dv = d[L[1]]
    var poly = q.poly
    var out = []
    if (Math.abs(du) < 1e-12 && Math.abs(dv) < 1e-12) {
      if (in2(poly, ou, ov, m)) out.push([s0, s1, sn])
      return out
    }
    var ts = []
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length]
      var ex = b[0] - a[0], ey = b[1] - a[1]
      var den = du * ey - dv * ex
      if (Math.abs(den) < 1e-12) continue
      var t = ((a[0] - ou) * ey - (a[1] - ov) * ex) / den
      var sl = ((a[0] - ou) * dv - (a[1] - ov) * du) / den
      if (sl >= -1e-9 && sl <= 1 + 1e-9) ts.push([t, i])
    }
    ts.sort(function (x, y) { return x[0] - y[0] })
    var cuts = [[-BIG, -1]].concat(ts, [[BIG, -1]])
    for (var k = 0; k + 1 < cuts.length; k++) {
      var t0 = cuts[k][0], t1 = cuts[k + 1][0]
      if (t1 - t0 < 1e-9) continue
      var mid = (t0 + t1) / 2
      if (!in2(poly, ou + mid * du, ov + mid * dv, m)) continue
      var a0 = Math.max(t0, s0), a1 = Math.min(t1, s1)
      if (a1 - a0 < 1e-9) continue
      var n
      if (t0 >= s0 && cuts[k][1] >= 0) {
        var e = cuts[k][1], A = poly[e], B = poly[(e + 1) % poly.length]
        var nn = [0, 0, 0]
        var ux = B[1] - A[1], uy = -(B[0] - A[0]), l = Math.hypot(ux, uy) || 1
        nn[L[0]] = ux / l; nn[L[1]] = uy / l
        n = nn
      } else n = sn
      out.push([a0, a1, n])
    }
    return out
  }

  function boxHit(q, o, d) {
    var t0 = -BIG, t1 = BIG
    for (var k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-12) { if (o[k] < q.lo[k] - 1e-9 || o[k] > q.hi[k] + 1e-9) return false; continue }
      var a = (q.lo[k] - o[k]) / d[k], b = (q.hi[k] - o[k]) / d[k]
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b))
    }
    return t1 >= t0 - 1e-9
  }

  /** The first surface the ray meets: { t, n } or null. */
  function hit(s, o, d) {
    var best = null
    for (var i = 0; i < s.pieces.length; i++) {
      var q = s.pieces[i]
      if (!boxHit(q, o, d)) continue
      var iv = intervals(q, o, d, 0)
      for (var k = 0; k < iv.length; k++) {
        if (iv[k][1] <= 1e-9) continue
        var t = Math.max(iv[k][0], 0)
        if (!best || t < best.t) best = { t: t, n: iv[k][2] }
        break
      }
    }
    return best
  }

  // Four sight lines a hair's breadth around the point, turned off the axes so none
  // runs along a face: a line along the joint of two pieces is inside neither.
  var SHIFTS = [[1, 0.37], [-0.37, 1], [-1, -0.37], [0.37, -1]]

  function sightBlocked(s, o, back) {
    for (var i = 0; i < s.pieces.length; i++) {
      var q = s.pieces[i]
      if (!boxHit(q, o, back)) continue
      var iv = intervals(q, o, back, 0)
      for (var k = 0; k < iv.length; k++) {
        var a = Math.max(iv[k][0], 0), b = iv[k][1]
        if (b - a > 5e-3) return true
      }
    }
    return false
  }

  /** Whether a point on the surface is covered by the solid, seen along the view. */
  function covered(s, p, view) {
    var back = [-view.d[0], -view.d[1], -view.d[2]], e = 1e-3
    for (var k = 0; k < SHIFTS.length; k++) {
      var a = SHIFTS[k][0] * e, b = SHIFTS[k][1] * e
      var o = [p[0] + a * view.r[0] + b * view.u[0], p[1] + a * view.r[1] + b * view.u[1], p[2] + a * view.r[2] + b * view.u[2]]
      if (!sightBlocked(s, o, back)) return false
    }
    return true
  }

  // ── Edges ─────────────────────────────────────────────────────────────────

  /** Edges as [A, B, side]: side is the vertex index of a side edge, else -1. */
  function pieceEdges(q) {
    var out = [], n = q.poly.length
    for (var i = 0; i < n; i++) {
      var a = q.poly[i], b = q.poly[(i + 1) % n], ta = q.top[i], tb = q.top[(i + 1) % n]
      out.push([world(q, a[0], a[1], q.from), world(q, b[0], b[1], q.from), -1])
      out.push([world(q, ta[0], ta[1], q.to), world(q, tb[0], tb[1], q.to), -1])
      out.push([world(q, a[0], a[1], q.from), world(q, ta[0], ta[1], q.to), i])
    }
    return out
  }

  /** A smooth piece's side edge counts only where it is the outline: its two faces turn opposite ways. */
  function outline(q, i, view) {
    var n = q.poly.length, a = dot(q.sideN[(i - 1 + n) % n], view.d), b = dot(q.sideN[i], view.d)
    return a * b <= 0
  }

  /** Whether the solid has a crease along direction e at p: not inside, not outside, not flat. */
  function crease(s, p, e) {
    var a = Math.abs(e[0]) < 0.6 ? [1, 0, 0] : Math.abs(e[1]) < 0.6 ? [0, 1, 0] : [0, 0, 1]
    var u1 = norm(cross(e, a)), u2 = cross(e, u1)
    var r = 0.05, n = 0
    for (var k = 0; k < 24; k++) {
      var th = (k + 0.5) * Math.PI / 12, c = Math.cos(th) * r, sn = Math.sin(th) * r
      if (inside(s, [p[0] + c * u1[0] + sn * u2[0], p[1] + c * u1[1] + sn * u2[1], p[2] + c * u1[2] + sn * u2[2]], 0)) n++
    }
    return n !== 0 && n !== 24 && n !== 12
  }

  // 0 none, 1 visible, 2 hidden
  function classify(s, p, e, view) {
    if (!crease(s, p, e)) return 0
    return covered(s, p, view) ? 2 : 1
  }

  /**
   * The solid's edges seen from a view: { visible: [[x1,y1,x2,y2]…], hidden: […] },
   * in the view's own coordinates (right, up), merged and without repeats.
   * With visibleOnly, hidden edges are not worked out.
   */
  function lines(s, view, visibleOnly) {
    var STEP = 1.5
    var buckets = {}
    function add(cls, a, b) {
      var x1 = dot(a, view.r), y1 = dot(a, view.u), x2 = dot(b, view.r), y2 = dot(b, view.u)
      var dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy)
      if (l < 1e-6) return
      dx /= l; dy /= l
      if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy }
      var c = dx * y1 - dy * x1
      var key = Math.round(dx * 1e4) + ',' + Math.round(dy * 1e4) + ',' + Math.round(c * 100)
      var bk = buckets[key] || (buckets[key] = { dx: dx, dy: dy, c: c, iv: [[], []] })
      var s1 = dx * x1 + dy * y1, s2 = dx * x2 + dy * y2
      bk.iv[cls - 1].push([Math.min(s1, s2), Math.max(s1, s2)])
    }
    s.pieces.forEach(function (q) {
      pieceEdges(q).forEach(function (ed) {
        var A = ed[0], B = ed[1], smoothSide = q.smooth && ed[2] >= 0
        if (smoothSide && !outline(q, ed[2], view)) return
        var E = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]
        var len = Math.hypot(E[0], E[1], E[2])
        if (len < 1e-9) return
        if (Math.hypot(dot(E, view.r), dot(E, view.u)) < 1e-6 * len) return
        var e = [E[0] / len, E[1] / len, E[2] / len]
        var at = function (t) { return [A[0] + E[0] * t, A[1] + E[1] * t, A[2] + E[2] * t] }
        var cls = function (t) {
          // An outline of a curved face is no crease; only whether it is covered counts.
          var c = smoothSide ? (inside(s, at(t), 0.02) ? 0 : covered(s, at(t), view) ? 2 : 1) : classify(s, at(t), e, view)
          return visibleOnly && c === 2 ? 0 : c
        }
        var n = Math.max(2, Math.ceil(len / STEP))
        var ts = [], cs = []
        for (var i = 0; i < n; i++) { ts.push((i + 0.5) / n); cs.push(cls((i + 0.5) / n)) }
        var start = 0, cur = cs[0]
        for (var i2 = 1; i2 <= n; i2++) {
          if (i2 < n && cs[i2] === cur) continue
          var end = 1
          if (i2 < n) {
            // the change lies between two samples: find it
            var lo = ts[i2 - 1], hi = ts[i2]
            for (var it = 0; it < 14; it++) { var mid = (lo + hi) / 2; if (cls(mid) === cur) lo = mid; else hi = mid }
            end = (lo + hi) / 2
          }
          if (cur) add(cur, at(start), at(end))
          if (i2 < n) { start = end; cur = cs[i2] }
        }
      })
    })
    var out = { visible: [], hidden: [] }
    Object.keys(buckets).forEach(function (k) {
      var bk = buckets[k]
      var vis = merge(bk.iv[0]), hid = subtract(merge(bk.iv[1]), vis)
      var seg = function (iv) {
        // back from (s along the line, c across it) to x, y
        return [bk.dx * iv[0] - bk.dy * bk.c, bk.dy * iv[0] + bk.dx * bk.c, bk.dx * iv[1] - bk.dy * bk.c, bk.dy * iv[1] + bk.dx * bk.c]
      }
      vis.forEach(function (iv) { if (iv[1] - iv[0] > 0.3) out.visible.push(seg(iv)) })
      hid.forEach(function (iv) { if (iv[1] - iv[0] > 0.8) out.hidden.push(seg(iv)) })
    })
    return out
  }

  function merge(iv) {
    iv = iv.slice().sort(function (a, b) { return a[0] - b[0] })
    var out = []
    iv.forEach(function (x) {
      var last = out[out.length - 1]
      if (last && x[0] <= last[1] + 0.05) last[1] = Math.max(last[1], x[1])
      else out.push([x[0], x[1]])
    })
    return out
  }

  function subtract(a, b) {
    var out = []
    a.forEach(function (x) {
      var pieces = [[x[0], x[1]]]
      b.forEach(function (y) {
        var next = []
        pieces.forEach(function (p) {
          if (y[1] <= p[0] || y[0] >= p[1]) { next.push(p); return }
          if (y[0] > p[0]) next.push([p[0], y[0]])
          if (y[1] < p[1]) next.push([y[1], p[1]])
        })
        pieces = next
      })
      out = out.concat(pieces)
    })
    return out
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  /**
   * Looking from yaw (degrees round the vertical, 0 = from the front, 90 = from
   * the left) and pitch (degrees above the horizon, 90 = from above).
   */
  function camera(yaw, pitch) {
    var y = yaw * Math.PI / 180, p = pitch * Math.PI / 180
    var c = [-Math.sin(y) * Math.cos(p), -Math.cos(y) * Math.cos(p), Math.sin(p)]
    var d = [-c[0], -c[1], -c[2]]
    var r = [Math.cos(y), -Math.sin(y), 0]
    var u = norm(cross(r, d))
    return { d: d, r: r, u: u, yaw: yaw, pitch: pitch }
  }

  /** The faces of every piece, as { v: [corner…], n: outward normal }, for drawing. */
  function faces(s) {
    var out = []
    s.pieces.forEach(function (q) {
      var bot = [], top = []
      q.poly.forEach(function (v, i) { bot.push(world(q, v[0], v[1], q.from)); top.push(world(q, q.top[i][0], q.top[i][1], q.to)) })
      var up = [0, 0, 0], down = [0, 0, 0]
      up[q.L[2]] = 1; down[q.L[2]] = -1
      out.push({ v: top, n: up })
      out.push({ v: bot.slice().reverse(), n: down })
      for (var i = 0; i < q.poly.length; i++) {
        var a = q.poly[i], b = q.poly[(i + 1) % q.poly.length]
        out.push({ v: [bot[i], bot[(i + 1) % q.poly.length], top[(i + 1) % q.poly.length], top[i]], n: q.sideN[i] })
      }
    })
    return out
  }

  var api = {
    box: box, solid: solid, ngon: ngon, lines: lines, hit: hit, inside: inside, camera: camera, faces: faces,
    FRONT: camera(0, 0), SIDE: camera(90, 0), TOP: camera(0, 90), RIGHT: camera(-90, 0), BACK: camera(180, 0),
    dot: dot,
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.Ortho = api
})(this)
