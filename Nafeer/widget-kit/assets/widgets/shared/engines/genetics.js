// Engine: genetics. Mendel's crosses: a parent's genotype ("Aa", "AaBb"), its gametes,
// the Punnett square, the expected ratio, and offspring drawn by chance so the ratio
// can be seen to emerge. Upper case is dominant; X-linked genes are written XA, Xa, Y.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  /** "AaBb" → [["A","a"],["B","b"]]; "XAY" → [["XA","Y"]]. */
  function pairs(g) {
    if (/^X/.test(g)) { var m = g.match(/X[A-Za-z]|Y/g); return [m] }
    var out = []
    for (var i = 0; i < g.length; i += 2) out.push([g[i], g[i + 1]])
    return out
  }
  function gametes(g) {
    return pairs(g).reduce(function (acc, p) {
      var next = []
      acc.forEach(function (a) { p.forEach(function (al) { next.push(a + al) }) })
      return next
    }, [''])
  }
  /** Joins two gametes into a genotype written the usual way (dominant first). */
  function zygote(a, b) {
    if (/^X|^Y/.test(a + b)) { var all = (a + b).match(/X[A-Za-z]|Y/g); return all.sort(function (p, q) { return p === 'Y' ? 1 : q === 'Y' ? -1 : p < q ? -1 : 1 }).join('') }
    var out = ''
    for (var i = 0; i < a.length; i++) out += [a[i], b[i]].sort().join('')
    return out
  }
  /** The phenotype key: which genes show their dominant form. */
  function phenotype(g) {
    if (/X/.test(g)) {
      var xs = g.match(/X[A-Za-z]/g), male = /Y/.test(g)
      return (male ? 'ذكر ' : 'أنثى ') + (xs.some(function (x) { return x[1] === x[1].toUpperCase() }) ? 'D' : 'r')
    }
    return pairs(g).map(function (p) { return p[0] === p[0].toUpperCase() || p[1] === p[1].toUpperCase() ? 'D' : 'r' }).join('')
  }

  engines.genetics = {
    gametes: gametes, zygote: zygote, phenotype: phenotype,
    /** The square: rows are the first parent's gametes, columns the second's. */
    square: function (p1, p2) {
      var g1 = gametes(p1), g2 = gametes(p2)
      return { rows: g1, cols: g2, cells: g1.map(function (a) { return g2.map(function (b) { return zygote(a, b) }) }) }
    },
    /** Expected share of each phenotype, { key: fraction }. */
    expected: function (p1, p2) {
      var sq = engines.genetics.square(p1, p2), n = sq.rows.length * sq.cols.length, out = {}
      sq.cells.forEach(function (r) { r.forEach(function (c) { var ph = phenotype(c); out[ph] = (out[ph] || 0) + 1 / n }) })
      return out
    },
    /** One offspring by chance. */
    child: function (p1, p2) {
      var a = gametes(p1), b = gametes(p2)
      return zygote(a[Math.random() * a.length | 0], b[Math.random() * b.length | 0])
    },
  }
})()
