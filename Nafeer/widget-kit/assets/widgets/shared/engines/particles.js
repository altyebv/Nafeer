// Engine: particles. Molecules moving in a box: their speed grows with temperature,
// they bounce off the walls, and two that meet hard enough react. Rates, equilibrium,
// half-life, gas pressure and diffusion are all this box with different rules.
// Drawn once and moved by changing attributes, so a hundred particles stay cheap.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  /**
   * A box of w×h px. kinds: { A: { n, r, color }, … }. react(a, b, energy) → product
   * kind or null, called when two particles touch; temperature scales the speeds.
   */
  function Box(w, h, kinds, opts) {
    this.w = w; this.h = h; this.kinds = kinds; this.opts = opts || {}
    this.temp = this.opts.temp || 1
    this.list = []
    this.events = []
    for (var key in kinds) for (var i = 0; i < kinds[key].n; i++) this.add(key)
  }
  Box.prototype.add = function (kind, x, y) {
    var a = Math.random() * Math.PI * 2, s = this.speed()
    var p = { kind: kind, x: x != null ? x : 10 + Math.random() * (this.w - 20), y: y != null ? y : 10 + Math.random() * (this.h - 20), vx: Math.cos(a) * s, vy: Math.sin(a) * s, el: null }
    this.list.push(p)
    return p
  }
  /** A speed drawn around the temperature's mean, px/s. */
  Box.prototype.speed = function () { return 60 * Math.sqrt(this.temp) * (0.5 + Math.random()) }
  Box.prototype.setTemp = function (t) {
    var f = Math.sqrt(t / this.temp)
    this.list.forEach(function (p) { p.vx *= f; p.vy *= f })
    this.temp = t
  }
  /** Moves everything by dt seconds; returns the reactions that happened. */
  Box.prototype.step = function (dt) {
    var self = this, L = this.list, done = []
    L.forEach(function (p) {
      var r = self.kinds[p.kind].r
      p.x += p.vx * dt; p.y += p.vy * dt
      if (p.x < r) { p.x = r; p.vx = Math.abs(p.vx) } else if (p.x > self.w - r) { p.x = self.w - r; p.vx = -Math.abs(p.vx) }
      if (p.y < r) { p.y = r; p.vy = Math.abs(p.vy) } else if (p.y > self.h - r) { p.y = self.h - r; p.vy = -Math.abs(p.vy) }
    })
    var react = this.opts.react
    if (react) {
      // A coarse grid so meetings are found without testing every pair.
      var cell = 24, grid = {}
      L.forEach(function (p, i) { var key = (p.x / cell | 0) + ',' + (p.y / cell | 0); (grid[key] = grid[key] || []).push(i) })
      var gone = {}
      L.forEach(function (p, i) {
        if (gone[i]) return
        var cx = p.x / cell | 0, cy = p.y / cell | 0
        for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
          (grid[(cx + dx) + ',' + (cy + dy)] || []).forEach(function (j) {
            if (j <= i || gone[i] || gone[j]) return
            var q = L[j], rr = self.kinds[p.kind].r + self.kinds[q.kind].r
            if ((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y) > rr * rr) return
            var e = ((p.vx - q.vx) * (p.vx - q.vx) + (p.vy - q.vy) * (p.vy - q.vy)) / 3600
            var product = react(p.kind, q.kind, e)
            if (product) { gone[i] = gone[j] = true; done.push({ a: p, b: q, kind: product }) }
          })
        }
      })
      if (done.length) {
        this.list = L.filter(function (p, i) { return !gone[i] })
        done.forEach(function (d) {
          var n = self.add(d.kind, (d.a.x + d.b.x) / 2, (d.a.y + d.b.y) / 2)
          n.vx = (d.a.vx + d.b.vx) / 2; n.vy = (d.a.vy + d.b.vy) / 2
          if (d.a.el) d.a.el.remove()
          if (d.b.el) d.b.el.remove()
        })
      }
    }
    return done
  }
  Box.prototype.count = function (kind) { return this.list.filter(function (p) { return p.kind === kind }).length }
  /** Puts the particles in [g] (once each) and moves them to where they are. */
  Box.prototype.render = function (k, g, ox, oy) {
    var self = this
    this.list.forEach(function (p) {
      var kd = self.kinds[p.kind]
      if (!p.el || p.el.parentNode !== g) {
        p.el = kd.ring
          ? k.svg.el('circle', { r: kd.r - 1, fill: 'var(--paper)', stroke: kd.color, 'stroke-width': 2 }, g)
          : k.svg.el('circle', { r: kd.r, fill: kd.color }, g)
      }
      p.el.setAttribute('cx', (ox + p.x).toFixed(1))
      p.el.setAttribute('cy', (oy + p.y).toFixed(1))
    })
  }

  engines.particles = { Box: Box }
})()
