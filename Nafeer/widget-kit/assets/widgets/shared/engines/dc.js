// Engine: DC circuits. Nodal analysis for batteries and resistors: give it the parts
// between numbered nodes (node 0 is the ground) and it returns every node's voltage
// and every part's current. Series, parallel, meters and Kirchhoff all come out of it.
//   engines.dc.solve([{ kind: 'V', a: 1, b: 0, value: 12 }, { kind: 'R', a: 1, b: 2, value: 4 }, …])
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  /** Solves A·x = b by Gaussian elimination with partial pivoting. */
  function gauss(A, b) {
    var n = b.length
    for (var c = 0; c < n; c++) {
      var p = c
      for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
      var t = A[c]; A[c] = A[p]; A[p] = t; var tb = b[c]; b[c] = b[p]; b[p] = tb
      if (Math.abs(A[c][c]) < 1e-12) continue
      for (r = c + 1; r < n; r++) {
        var f = A[r][c] / A[c][c]
        for (var j = c; j < n; j++) A[r][j] -= f * A[c][j]
        b[r] -= f * b[c]
      }
    }
    var x = new Array(n).fill(0)
    for (var i = n - 1; i >= 0; i--) {
      var s = b[i]
      for (var j2 = i + 1; j2 < n; j2++) s -= A[i][j2] * x[j2]
      x[i] = Math.abs(A[i][i]) < 1e-12 ? 0 : s / A[i][i]
    }
    return x
  }

  engines.dc = {
    /**
     * parts: { kind: 'R' (ohms) | 'V' (volts, + at a) | 'S' (switch, value true = closed), a, b, value }.
     * Returns { v: node voltages, i: current through each part from a to b }.
     */
    solve: function (parts) {
      var nodes = 0
      parts.forEach(function (p) { nodes = Math.max(nodes, p.a, p.b) })
      var vs = parts.filter(function (p) { return p.kind === 'V' })
      var n = nodes, m = vs.length, size = n + m
      var A = [], b = new Array(size).fill(0)
      for (var r = 0; r < size; r++) A.push(new Array(size).fill(0))
      var G = function (p) { return p.kind === 'R' ? 1 / Math.max(p.value, 1e-6) : p.kind === 'S' ? (p.value ? 1e6 : 1e-9) : 0 }
      parts.forEach(function (p) {
        if (p.kind === 'V') return
        var g = G(p), a = p.a - 1, c = p.b - 1
        if (a >= 0) A[a][a] += g
        if (c >= 0) A[c][c] += g
        if (a >= 0 && c >= 0) { A[a][c] -= g; A[c][a] -= g }
      })
      vs.forEach(function (p, k) {
        var row = n + k, a = p.a - 1, c = p.b - 1
        if (a >= 0) { A[a][row] += 1; A[row][a] += 1 }
        if (c >= 0) { A[c][row] -= 1; A[row][c] -= 1 }
        b[row] = p.value
      })
      var x = gauss(A, b)
      var v = [0].concat(x.slice(0, n))
      var vi = 0
      var i = parts.map(function (p) {
        if (p.kind === 'V') return -x[n + vi++]
        return (v[p.a] - v[p.b]) * G(p)
      })
      return { v: v, i: i }
    },
    /** The flow's period for a current: more current, faster dots (s per dash step). */
    flowSeconds: function (current, ref) {
      if (Math.abs(current) < 1e-6) return 0
      return Math.max(0.12, Math.min(3, 0.6 * (ref || 1) / Math.abs(current)))
    },
  }
})()
