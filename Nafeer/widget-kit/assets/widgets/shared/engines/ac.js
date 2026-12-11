// Engine: AC. Alternating current in a series R-L-C circuit (reactances, impedance,
// current, phase, resonance), the e.m.f. of a coil turning in a field, and the ideal
// transformer. Works with motion.js's graph for the waves.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}
  var TAU = 2 * Math.PI

  engines.ac = {
    /** Series R (Ω), L (H), C (F) at f (Hz) on a supply of V (rms). C = 0 means no capacitor. */
    series: function (R, L, C, f, V) {
      var XL = TAU * f * L, XC = C > 0 ? 1 / (TAU * f * C) : 0
      var X = XL - XC, Z = Math.hypot(R, X), I = Z > 0 ? V / Z : 0
      return { XL: XL, XC: XC, X: X, Z: Z, I: I, phase: Math.atan2(X, R) * 180 / Math.PI, VR: I * R, VL: I * XL, VC: I * XC, f0: L > 0 && C > 0 ? 1 / (TAU * Math.sqrt(L * C)) : null }
    },
    /** A coil of N turns, area A (m²), in B (T), turning at n rev/min: the peak e.m.f. and its frequency. */
    generator: function (N, A, B, rpm, poles) {
      var f = (poles || 2) / 2 * rpm / 60, w = TAU * rpm / 60
      return { f: f, peak: N * B * A * w, omega: w }
    },
    /** The e.m.f. at angle θ (rad): a sine for AC; with a commutator (DC), its size. */
    emf: function (peak, theta, dc) { var e = peak * Math.sin(theta); return dc ? Math.abs(e) : e },
    /** An ideal transformer: Vs = Vp·Ns/Np, Is = Ip·Np/Ns. */
    transformer: function (Vp, Np, Ns, Ip) { return { Vs: Vp * Ns / Np, Is: Ip != null ? Ip * Np / Ns : null } },
    /** Draws a phasor diagram: V_R along +x, V_L up, V_C down, V the sum, at (cx, cy), px per volt. */
    phasors: function (k, parent, cx, cy, r, scale) {
      var V = engines.vectors
      V.draw(k, parent, cx, cy, { x: r.VR, y: 0 }, scale, { color: 'var(--first)', label: 'جـم' })
      if (r.VL) V.draw(k, parent, cx, cy, { x: 0, y: r.VL }, scale, { color: 'var(--second)', label: 'جـل' })
      if (r.VC) V.draw(k, parent, cx, cy, { x: 0, y: -r.VC }, scale, { color: 'var(--ink-2)', label: 'جـس' })
      V.draw(k, parent, cx, cy, { x: r.VR, y: r.VL - r.VC }, scale, { width: 3.5, label: 'جـ' })
    },
  }
})()
