// A Mendel cross: pick each parent's genotype, read the Punnett square and the ratio
// it predicts, then breed offspring by chance (× ١، × ١٠، × ١٠٠) and watch the counts
// come close to the ratio. Engine: genetics. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var G = engines.genetics
  var P = k.opts({ gene: 'A', traits: { D: 'طويل', r: 'قصير' }, p1: 'Aa', p2: 'Aa', options: ['AA', 'Aa', 'aa'] })
  k.goal({ hundred: { is: 'children', atLeast: 100 } })
  var g = P.gene, lo = g.toLowerCase()
  var opt = function (s) { return s.replace(/A/g, g).replace(/a/g, lo) }
  var p1 = opt(P.p1), p2 = opt(P.p2), counts = {}, total = 0

  var out = k.readouts([
    { id: 'exp', name: 'المتوقّع' },
    { id: 'got', name: 'الأبناء' },
  ])
  var options = P.options.map(function (o) { return [opt(o), opt(o)] })
  k.choice({ label: 'الأب', options: options, value: p1, onChange: function (v) { p1 = v; clear() } })
  k.choice({ label: 'الأم', options: options, value: p2, onChange: function (v) { p2 = v; clear() } })
  k.repeat(function (n) { for (var i = 0; i < n; i++) { var ph = G.phenotype(G.child(p1, p2)); counts[ph] = (counts[ph] || 0) + 1 } total += n })
  k.onReset(clear)
  function clear() { counts = {}; total = 0 }
  var name = function (ph) { return P.traits[ph] || ph }
  var ratioText = function (e) {
    var keys = Object.keys(e).sort(), min = Math.min.apply(null, keys.map(function (x) { return e[x] }))
    return keys.map(function (x) { return k.fmt.num(Math.round(e[x] / min)) }).join(' : ')
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var sq = G.square(p1, p2), n = sq.cols.length, m = sq.rows.length
    var cell = Math.min(58, (sz.w - 90) / n, (sz.h * 0.55) / (m + 1))
    var x0 = (sz.w - cell * (n + 1)) / 2, y0 = 16
    // Gametes on the top (the mother's) and the side (the father's), as the books draw it.
    sq.cols.forEach(function (c, j) { S.text(svg, x0 + cell * (j + 1.5), y0 + cell * 0.6, c, { size: 16, weight: 700, fill: 'var(--second)', rtl: false }) })
    sq.rows.forEach(function (r, i) { S.text(svg, x0 + cell * 0.5, y0 + cell * (i + 1.6), r, { size: 16, weight: 700, fill: 'var(--first)', rtl: false }) })
    sq.cells.forEach(function (row, i) {
      row.forEach(function (c, j) {
        var dom = G.phenotype(c).indexOf('D') >= 0
        S.el('rect', { x: x0 + cell * (j + 1), y: y0 + cell * (i + 1), width: cell, height: cell, fill: dom ? 'var(--accent-tint)' : 'var(--surface)', stroke: 'var(--rule-2)' }, svg)
        S.text(svg, x0 + cell * (j + 1.5), y0 + cell * (i + 1.6), c, { size: 15, weight: 600, rtl: false })
      })
    })
    // The offspring so far against what the square expects.
    var e = G.expected(p1, p2), keys = Object.keys(e).sort()
    var by = y0 + cell * (m + 1) + 28, bw = sz.w - 140
    keys.forEach(function (ph, i) {
      var y = by + i * 34, got = total ? (counts[ph] || 0) / total : 0
      S.text(svg, sz.w - 16, y + 12, name(ph), { size: 13, anchor: 'start' })
      S.el('rect', { x: 24, y: y, width: bw, height: 16, rx: 4, fill: 'var(--sunken)' }, svg)
      S.el('rect', { x: 24 + bw * (1 - got), y: y, width: bw * got, height: 16, rx: 4, fill: 'var(--first)' }, svg)
      S.el('line', { x1: 24 + bw * (1 - e[ph]), y1: y - 4, x2: 24 + bw * (1 - e[ph]), y2: y + 20, stroke: 'var(--accent-text)', 'stroke-width': 2 }, svg)
    })
    out.set('exp', keys.map(name).join(' : ') + '  ' + ratioText(e))
    out.set('got', total ? keys.map(function (x) { return k.fmt.num(counts[x] || 0) }).join(' : ') + ' من ' + k.fmt.num(total) : '—')
    out.hit('got', k.meet({ children: total }))
  })
})
