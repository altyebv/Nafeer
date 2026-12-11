// Engine: cycle. Stages around a ring joined by arrows: a life cycle, the carbon or
// water cycle, a process's states. Lays the stages out and draws them; the widget
// decides what lighting a stage means (stepping through, or putting them in order).
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  engines.cycle = {
    /** Where n stages sit on a ring of radius r about (cx, cy), the first at the top, going clockwise. */
    layout: function (n, cx, cy, rx, ry) {
      var out = []
      for (var i = 0; i < n; i++) {
        var a = -Math.PI / 2 + i * 2 * Math.PI / n
        out.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) })
      }
      return out
    },
    /**
     * Draws the ring: arrows between neighbours (flowing when o.flow), each stage a
     * box with its name. state(i) → 'now' | 'done' | 'wrong' | null. onTap(i).
     */
    draw: function (k, parent, stages, pos, o) {
      var S = k.svg, w = o.w || 96, h = 40
      pos.forEach(function (p, i) {
        var q = pos[(i + 1) % pos.length]
        var dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len
        var pad = Math.min(len / 2 - 6, Math.abs(ux) * w / 2 + Math.abs(uy) * h / 2 + 8)
        var x1 = p.x + ux * pad, y1 = p.y + uy * pad, x2 = q.x - ux * pad, y2 = q.y - uy * pad
        if (o.flow) S.wire(parent, 'M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2, true)
        S.arrow(parent, x1, y1, x2, y2, { color: o.flow ? 'var(--first)' : 'var(--ink-2)', width: 1.5 })
      })
      stages.forEach(function (st, i) {
        var p = pos[i], s = o.state ? o.state(i) : null
        var g = S.el('g', { class: o.onTap ? 'k-tap' : null, role: o.onTap ? 'button' : null, tabindex: o.onTap ? 0 : null }, parent)
        S.el('rect', {
          x: p.x - w / 2, y: p.y - h / 2, width: w, height: h, rx: 10,
          fill: s === 'now' ? 'var(--accent-tint)' : s === 'done' ? 'var(--right-tint)' : s === 'wrong' ? 'var(--wrong-tint)' : 'var(--surface)',
          stroke: s === 'now' ? 'var(--ink)' : s === 'done' ? 'var(--right)' : s === 'wrong' ? 'var(--wrong)' : 'var(--rule-2)', 'stroke-width': s ? 2 : 1,
        }, g)
        S.text(g, p.x, p.y + 5, st.name, { size: 13, weight: s === 'now' ? 700 : 600, fill: s === 'now' ? 'var(--on-tint)' : 'var(--ink)' })
        if (o.onTap) g.addEventListener('click', function () { o.onTap(i); k.refresh() })
      })
    },
  }
})()
