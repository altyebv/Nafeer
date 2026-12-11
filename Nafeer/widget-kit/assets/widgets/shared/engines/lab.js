// Engine: lab bench. Solutions and what they look like: the pH of a strong acid being
// neutralised by a strong base, the colour an indicator takes, the glassware. The
// colours are real things (an indicator's pink is pink), so they live here.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  var INDICATORS = {
    phenolphthalein: { name: 'الفينولفثالين', turn: 8.2, low: 'rgba(255,255,255,0)', high: '#E11D74' },
    'methyl-orange': { name: 'الميثيل البرتقالي', turn: 4.0, low: '#DC2626', high: '#F59E0B' },
    litmus: { name: 'عباد الشمس', turn: 7.0, low: '#DC2626', high: '#2563EB' },
  }

  engines.lab = {
    indicators: INDICATORS,
    /**
     * pH after adding vb mL of a strong base (cb mol/L) to va mL of a strong acid
     * (ca mol/L), monoprotic, at 25 °C.
     */
    titrationPH: function (ca, va, cb, vb) {
      var acid = ca * va, base = cb * vb, vol = (va + vb) / 1000
      if (Math.abs(acid - base) < 1e-9) return 7
      if (acid > base) return -Math.log10((acid - base) / 1000 / vol)
      return 14 + Math.log10((base - acid) / 1000 / vol)
    },
    /** The indicator's colour at a pH, blending over about one unit around its turn. */
    colour: function (name, pH) {
      var ind = INDICATORS[name] || INDICATORS.phenolphthalein
      var f = Math.max(0, Math.min(1, (pH - ind.turn + 0.5)))
      return f < 0.5 ? ind.low : ind.high
    },
    /** A conical flask with liquid to [level] (0–1) of colour [fill]. */
    flask: function (k, parent, cx, bottom, w, h, level, fill) {
      var S = k.svg, neck = w * 0.28, top = bottom - h
      var d = 'M' + (cx - neck / 2) + ' ' + top + ' L' + (cx - neck / 2) + ' ' + (top + h * 0.3) + ' L' + (cx - w / 2) + ' ' + bottom +
        ' L' + (cx + w / 2) + ' ' + bottom + ' L' + (cx + neck / 2) + ' ' + (top + h * 0.3) + ' L' + (cx + neck / 2) + ' ' + top
      var ly = bottom - h * 0.7 * level, lw = w * (1 - 0.7 * level * 0.9)
      S.el('path', { d: 'M' + (cx - w / 2) + ' ' + bottom + ' L' + (cx - lw / 2) + ' ' + ly + ' L' + (cx + lw / 2) + ' ' + ly + ' L' + (cx + w / 2) + ' ' + bottom + ' Z', fill: fill, opacity: 0.85 }, parent)
      S.el('path', { d: d, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2, 'stroke-linejoin': 'round' }, parent)
    },
    /** A burette from top to bottom at x, with [left] of its [cap] mL still in it, marked every 5 mL. */
    burette: function (k, parent, x, top, bottom, left, cap) {
      var S = k.svg, w = 18, liquidTop = top + (bottom - top) * (1 - left / cap)
      S.el('rect', { x: x - w / 2, y: liquidTop, width: w, height: bottom - liquidTop, fill: 'var(--first)', opacity: 0.25 }, parent)
      S.el('rect', { x: x - w / 2, y: top, width: w, height: bottom - top, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5 }, parent)
      for (var v = 0; v <= cap; v += 5) {
        var y = top + (bottom - top) * v / cap
        S.el('line', { x1: x - w / 2, y1: y, x2: x - w / 2 + (v % 10 ? 4 : 8), y2: y, stroke: 'var(--ink-2)', 'stroke-width': 1 }, parent)
      }
      S.el('path', { d: 'M' + (x - 3) + ' ' + bottom + ' L' + (x - 2) + ' ' + (bottom + 18) + ' L' + (x + 2) + ' ' + (bottom + 18) + ' L' + (x + 3) + ' ' + bottom, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5 }, parent)
    },
  }
})()
