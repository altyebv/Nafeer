// A titration: a base runs from the burette into an acid with an indicator; the
// flask's colour and the pH curve follow every drop. The task is to stop at the end
// point: the first lasting colour change. Engine: lab, motion's graph. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var L = engines.lab
  var P = k.opts({ acid: 0.1, acidMl: 25, base: 0.1, indicator: 'phenolphthalein', cap: 50 })
  k.goal({ endpoint: { is: 'endpoint' } })
  var added = 0, history = [[0, L.titrationPH(P.acid, P.acidMl, P.base, 0)]]
  var eq = P.acid * P.acidMl / P.base

  var out = k.readouts([
    { id: 'v', name: 'القاعدة المضافة', unit: 'مل' },
    { id: 'ph', name: 'الرقم الهيدروجيني' },
  ])
  var row = k.row()
  ;[[0.1, 'نقطة'], [1, '+١ مل'], [5, '+٥ مل']].forEach(function (a, i) {
    k.action({ parent: row, text: a[1], secondary: i > 0, onClick: function () { add(a[0]) } })
  })
  var note = k.verdict()
  k.onReset(function () { added = 0; history = [[0, history[0][1]]] })

  function add(ml) {
    added = Math.min(P.cap, Math.round((added + ml) * 10) / 10)
    history.push([added, L.titrationPH(P.acid, P.acidMl, P.base, added)])
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var pH = L.titrationPH(P.acid, P.acidMl, P.base, added)
    var colour = L.colour(P.indicator, pH)
    // The bench on the right, the curve on the left.
    var bx = sz.w - 70
    L.burette(k, svg, bx, 16, sz.h * 0.55, P.cap - added, P.cap)
    L.flask(k, svg, bx, sz.h - 20, 92, sz.h * 0.36, 0.45 + 0.4 * added / P.cap, colour === 'rgba(255,255,255,0)' ? 'var(--sunken)' : colour)
    var box = { x: 20, y: 20, w: sz.w - 170, h: sz.h - 60 }
    var pl = S.plot(svg, box, [0, P.cap], [0, 14])
    pl.grid(5, 7)
    pl.axes()
    var d = history.slice().sort(function (a, b) { return a[0] - b[0] }).map(function (p, i) { return (i ? 'L' : 'M') + pl.X(p[0]).toFixed(1) + ' ' + pl.Y(p[1]).toFixed(1) }).join(' ')
    S.el('path', { d: d, fill: 'none', stroke: 'var(--first)', 'stroke-width': 2.5 }, pl.g)
    pl.point(added, pH)
    pl.tick('y', 7, k.fmt.num(7)); pl.tick('y', 14, k.fmt.num(14))
    pl.tick('x', 0, k.fmt.num(0)); pl.tick('x', P.cap, k.fmt.num(P.cap) + ' مل')
    out.set('v', k.fmt.num(added, 1))
    out.set('ph', k.fmt.num(pH, 1))
    // The end point: the colour has just turned, within half a millilitre past equivalence.
    var turned = pH >= (L.indicators[P.indicator] || L.indicators.phenolphthalein).turn
    var endpoint = turned && added - eq <= 0.5 && added >= eq - 0.1
    if (endpoint) note.note('وقفت عند نقطة التعادل: ' + k.fmt.num(added, 1) + ' مل، واللون اتغيّر ' + (L.indicators[P.indicator] || {}).name + '.')
    else if (turned) note.note('فات نقطة التعادل: القاعدة زادت عن اللازم بـ ' + k.fmt.num(added - eq, 1) + ' مل. ابدأ من جديد ونقّط قرب النهاية.')
    else note.clear()
    out.hit('ph', k.meet({ endpoint: endpoint }))
  })
})
