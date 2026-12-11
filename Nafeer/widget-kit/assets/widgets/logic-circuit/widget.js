// A logic circuit to play with: tap a switch (or an input), watch the current flow
// or the signals change, and fill in the truth table. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var S = k.svg
  var P = k.opts({ circuit: 'S(a,b)', labels: null, start: {}, columns: [], table: true, still: false, bare: false })
  var OPS = { S: 'and', P: 'or', AND: 'and', OR: 'or', NOT: 'not', NAND: 'nand', NOR: 'nor', XOR: 'xor' }
  k.goal({ light: { is: 'light' }, 'all-rows': { is: 'allRows' }, 'all-lit': { is: 'allLit' } })

  // ── Parsing and evaluating ──
  function parse(src) {
    var s = src.replace(/\s+/g, ''), i = 0
    function node() {
      if (s[i] === '!') { i++; var n = node(); if (n.op) throw 'bad'; n.neg = !n.neg; return n }
      var m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); if (!m) throw 'bad'
      i += m[0].length
      if (s[i] === '(') {
        var op = m[0].toUpperCase(); if (!OPS[op]) throw 'bad'
        i++
        var kids = [node()]
        while (s[i] === ',') { i++; kids.push(node()) }
        if (s[i] !== ')') throw 'bad'
        i++
        return { op: op, kids: kids }
      }
      return { key: m[0], neg: false }
    }
    var t = node()
    if (i !== s.length) throw 'bad'
    return t
  }
  function ev(n, v) {
    if (!n.op) return !!v[n.key] !== n.neg
    var x = n.kids.map(function (c) { return ev(c, v) })
    switch (OPS[n.op]) {
      case 'and': return x.every(Boolean)
      case 'or': return x.some(Boolean)
      case 'not': return !x[0]
      case 'nand': return !x.every(Boolean)
      case 'nor': return !x.some(Boolean)
      case 'xor': return x.filter(Boolean).length % 2 === 1
    }
  }
  function keysOf(n, out) {
    out = out || []
    if (!n.op) { if (out.indexOf(n.key) < 0) out.push(n.key) } else n.kids.forEach(function (c) { keysOf(c, out) })
    return out
  }
  function isSwitches(n) { return !n.op || ((n.op === 'S' || n.op === 'P') && n.kids.every(isSwitches)) }
  function label(key) { return (P.labels && P.labels[key]) || ({ a: 'م١', b: 'م٢', c: 'م٣', d: 'م٤' })[key] || key }
  function bit(b) { return b ? '١' : '٠' }
  var bar = function (s) { return '<span style="text-decoration:overline">' + s + '</span>' }

  // The expression as the book writes it: ∧ for series and AND, ∨ for parallel and OR, a bar for NOT.
  function exprHtml(n, top) {
    if (!n.op) return n.neg ? bar(label(n.key)) : label(n.key)
    if (n.op === 'NOT') return bar(exprHtml(n.kids[0], true))
    var sym = { S: ' ∧ ', AND: ' ∧ ', P: ' ∨ ', OR: ' ∨ ', XOR: ' ⊻ ', NAND: ' ∧ ', NOR: ' ∨ ' }[n.op]
    var inner = n.kids.map(function (c) { return exprHtml(c, false) }).join(sym)
    if (n.op === 'NAND' || n.op === 'NOR') return bar('(' + inner + ')')
    return top ? inner : '(' + inner + ')'
  }

  var tree
  try { tree = parse(P.circuit) } catch (e) { tree = parse('S(a,b)') }
  var keys = keysOf(tree).sort()   // the book orders them م١، م٢، م٣
  var cols = (P.columns || []).map(function (c) { var t; try { t = parse(c.circuit) } catch (e) { t = tree } return { label: c.label, tree: t } })
  var vals = {}, seen = {}
  keys.forEach(function (key) { vals[key] = !!(P.start || {})[key] })
  var switches = isSwitches(tree)

  function rows() {
    var n = keys.length, out = []
    for (var r = 0; r < (1 << n); r++) {
      var v = {}
      keys.forEach(function (key, i) { v[key] = ((r >> (n - 1 - i)) & 1) === 1 })
      out.push(v)
    }
    return out
  }
  var ROWS = rows()
  var rowKey = function (v) { return keys.map(function (key) { return v[key] ? 1 : 0 }).join('') }
  function toggle(key) { vals[key] = !vals[key]; changed() }

  // ── Bands ──
  var out = null, inputs = null, table = null
  if (!P.still) {
    out = k.readouts([{ id: 'out', name: switches ? 'المصباح' : 'الناتج' }])
    inputs = k.toggles({
      label: switches ? 'المفاتيح' : 'المداخل',
      items: keys.map(function (key) { return [key, label(key)] }),
      on: function (key) { return vals[key] },
      onToggle: toggle,
    })
    if (P.table !== false) {
      table = k.table({
        note: 'اضغط على أي صف لتجرّبه',
        head: keys.map(label).concat(cols.map(function (c) { return c.label }), [switches ? 'المصباح' : 'الناتج']),
        rows: ROWS.map(function (v) {
          return keys.map(function (key) { return bit(v[key]) })
            .concat(cols.map(function (c) { return { text: bit(ev(c.tree, v)), hidden: true } }), [{ text: bit(ev(tree, v)), hidden: true }])
        }),
        onPick: function (i) { var v = ROWS[i]; keys.forEach(function (key) { vals[key] = v[key] }); changed() },
      })
    }
    k.onReset(function () { keys.forEach(function (key) { vals[key] = !!(P.start || {})[key] }); seen = {}; changed() })
    k.hint(switches ? 'اضغط على المفتاح' : 'اضغط على أي مدخل', function () {
      var t = k.scene.querySelector('.k-tap')
      if (!t) return null
      var r = t.getBoundingClientRect(), s = k.scene.getBoundingClientRect()
      return { x: r.left + r.width / 2 - s.left, y: r.bottom - s.top }
    })
  } else {
    document.body.style.overflow = 'hidden'
  }

  function changed() {
    seen[rowKey(vals)] = true
    k.refresh()
  }

  // ── Drawing: switch circuits, series side by side, parallel stacked between rails ──
  var SW = 96, SH = 74, RAIL = 22, GAP = 6
  function measure(n) {
    if (!n.op) return (n.size = { w: SW, h: SH })
    var ss = n.kids.map(measure)
    if (n.op === 'S') return (n.size = { w: ss.reduce(function (a, s) { return a + s.w }, 0), h: Math.max.apply(null, ss.map(function (s) { return s.h })) })
    return (n.size = { w: Math.max.apply(null, ss.map(function (s) { return s.w })) + 2 * RAIL, h: ss.reduce(function (a, s) { return a + s.h }, 0) + GAP * (ss.length - 1) })
  }
  function name(x, y, n, parent) {
    S.text(parent, x, y, label(n.key), { size: 15, weight: 700, baseline: 'central' })
    if (n.neg) { var w = label(n.key).length * 8; S.el('line', { x1: x - w / 2, y1: y - 12, x2: x + w / 2, y2: y - 12, stroke: 'var(--ink)', 'stroke-width': 2 }, parent) }
  }
  // Draws n with its left end at (x, y), y being the line the current runs along.
  function drawSw(n, x, y, live, g) {
    var on = ev(n, vals)
    if (!n.op) {
      var lit = live && on, a = x + 26, b = x + SW - 26
      S.wire(g, 'M' + x + ',' + y + ' L' + a + ',' + y, lit)
      S.wire(g, 'M' + b + ',' + y + ' L' + (x + SW) + ',' + y, lit)
      S.disc(g, (a + b) / 2, y, function () { toggle(n.key) }, { r: 26, label: label(n.key) })
      S.el('circle', { cx: a, cy: y, r: 4.5, fill: 'var(--ink)' }, g)
      S.el('circle', { cx: b, cy: y, r: 4.5, fill: 'var(--ink)' }, g)
      var ang = on ? 0 : -28, rad = ang * Math.PI / 180, len = b - a + 2
      S.el('line', { x1: a, y1: y, x2: a + Math.cos(rad) * len, y2: y + Math.sin(rad) * len, stroke: lit ? 'var(--first)' : 'var(--ink)', 'stroke-width': lit ? 4 : 3, 'stroke-linecap': 'round', 'pointer-events': 'none' }, g)
      if (lit) S.el('path', { d: 'M' + a + ',' + y + ' L' + b + ',' + y, class: 'k-flow live', 'pointer-events': 'none' }, g)
      name(x + SW / 2, y - 34, n, g)
      return
    }
    if (n.op === 'S') {
      var cx = x
      n.kids.forEach(function (c) { drawSw(c, cx, y, live && on, g); cx += c.size.w })
      return
    }
    var cy = y - n.size.h / 2, ys = []
    n.kids.forEach(function (c) {
      var ky = cy + c.size.h / 2, kOn = live && ev(c, vals)
      ys.push(ky)
      S.wire(g, 'M' + x + ',' + ky + ' L' + (x + RAIL) + ',' + ky, kOn)
      drawSw(c, x + RAIL, ky, live, g)
      S.wire(g, 'M' + (x + RAIL + c.size.w) + ',' + ky + ' L' + (x + n.size.w) + ',' + ky, kOn)
      cy += c.size.h + GAP
    })
    S.wire(g, 'M' + x + ',' + ys[0] + ' L' + x + ',' + ys[ys.length - 1], live && on)
    S.wire(g, 'M' + (x + n.size.w) + ',' + ys[0] + ' L' + (x + n.size.w) + ',' + ys[ys.length - 1], live && on)
  }
  function bulb(g, cx, cy, r, on) {
    if (on) S.el('circle', { cx: cx, cy: cy, r: r * 1.9, fill: 'var(--light)', opacity: 0.45 }, g)
    S.el('circle', { cx: cx, cy: cy, r: r, fill: on ? 'var(--light)' : 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2.5 }, g)
  }
  function drawSwitchCircuit(svg) {
    var s = measure(tree), pad = 26, lead = 30
    var W = s.w + 2 * lead + 2 * pad, top = 48, y = top + s.h / 2, bottom = top + s.h + 46, H = bottom + 50
    var on = ev(tree, vals), g = S.el('g', {}, svg)
    var x0 = pad, x1 = pad + lead, x2 = x1 + s.w, x3 = x2 + lead
    // From the battery's + up and along the top, through the switches, down, and back through the bulb.
    var bx = W / 2 + 40, cx = W / 2 - 70
    S.wire(g, 'M' + (cx - 14) + ',' + bottom + ' L' + x0 + ',' + bottom + ' L' + x0 + ',' + y + ' L' + x1 + ',' + y, on)
    drawSw(tree, x1, y, true, g)
    S.wire(g, 'M' + x2 + ',' + y + ' L' + x3 + ',' + y + ' L' + x3 + ',' + bottom + ' L' + (bx + 20) + ',' + bottom, on)
    S.wire(g, 'M' + (bx - 20) + ',' + bottom + ' L' + (cx + 14) + ',' + bottom, on)
    S.el('line', { x1: cx - 10, y1: bottom - 20, x2: cx - 10, y2: bottom + 20, stroke: 'var(--ink)', 'stroke-width': 3 }, g)
    S.el('line', { x1: cx + 10, y1: bottom - 11, x2: cx + 10, y2: bottom + 11, stroke: 'var(--ink)', 'stroke-width': 6 }, g)
    S.text(g, cx - 22, bottom - 18, '+', { size: 13, weight: 400, fill: 'var(--ink-2)' })
    bulb(g, bx, bottom, 20, on)
    S.el('path', { d: 'M' + (bx - 9) + ',' + (bottom + 6) + ' l4,-12 l5,10 l5,-10 l4,12', fill: 'none', stroke: on ? 'var(--accent-text)' : 'var(--ink-2)', 'stroke-width': 2 }, g)
    return { w: W, h: H }
  }

  // ── Drawing: gate circuits, inputs on the left, the output on the right ──
  var GW = 64, GH = 50, LEAF = 54, COL = 46
  function gmeasure(n) {
    if (!n.op) return (n.size = { w: 48, h: LEAF })
    var ss = n.kids.map(gmeasure)
    var hh = ss.reduce(function (a, s) { return a + s.h }, 0) + 8 * (ss.length - 1)
    return (n.size = { w: Math.max.apply(null, ss.map(function (s) { return s.w })) + COL + GW, h: Math.max(hh, GH + 10) })
  }
  function gate(op, x, y, g) {
    var hh = GH, l = x, r = x + GW, t = y - hh / 2, b = y + hh / 2, d
    var kind = op === 'NAND' ? 'AND' : op === 'NOR' ? 'OR' : op
    if (kind === 'AND') d = 'M' + l + ',' + t + ' L' + (l + 28) + ',' + t + ' A25,25 0 0 1 ' + (l + 28) + ',' + b + ' L' + l + ',' + b + ' Z'
    else if (kind === 'OR' || kind === 'XOR') d = 'M' + l + ',' + t + ' Q' + (l + 40) + ',' + t + ' ' + (r - 6) + ',' + y + ' Q' + (l + 40) + ',' + b + ' ' + l + ',' + b + ' Q' + (l + 16) + ',' + y + ' ' + l + ',' + t + ' Z'
    else d = 'M' + (l + 6) + ',' + (t + 6) + ' L' + (r - 16) + ',' + y + ' L' + (l + 6) + ',' + (b - 6) + ' Z'
    S.el('path', { d: d, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2 }, g)
    if (kind === 'XOR') S.el('path', { d: 'M' + (l - 7) + ',' + t + ' Q' + (l + 9) + ',' + y + ' ' + (l - 7) + ',' + b, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2 }, g)
    var bubble = op === 'NOT' || op === 'NAND' || op === 'NOR'
    if (bubble) S.el('circle', { cx: op === 'NOT' ? r - 11 : r - 2, cy: y, r: 5, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2 }, g)
    if (!P.bare) S.text(g, l + (op === 'NOT' ? 20 : 24), y + 4, op, { size: 11, weight: 700, fill: 'var(--ink-2)', rtl: false })
    return op === 'NOT' ? r - 6 : bubble ? r + 3 : r - 6
  }
  function drawGate(n, x, y, g) {
    var v = ev(n, vals)
    if (!n.op) {
      var box = S.el('g', { class: 'k-tap', role: 'button', tabindex: 0, 'aria-label': label(n.key) }, g)
      S.el('rect', { x: x - 46, y: y - 22, width: 44, height: 44, rx: 10, fill: 'var(--sunken)', stroke: v ? 'var(--first)' : 'var(--rule-2)', 'stroke-width': 2 }, box)
      name(x - 24, y, n, box)
      box.addEventListener('click', function () { toggle(n.key) })
      return
    }
    var gx = x - GW - 4, cy = y - n.size.h / 2, ins = []
    n.kids.forEach(function (c) { ins.push([c, cy + c.size.h / 2]); cy += c.size.h + 8 })
    ins.forEach(function (p, i) {
      var c = p[0], ky = p[1], kv = ev(c, vals)
      var ey = ins.length === 1 ? y : y - GH / 2 + 10 + i * (GH - 20) / (ins.length - 1)
      var kx = gx - COL
      S.wire(g, 'M' + kx + ',' + ky + ' L' + (gx - COL / 2) + ',' + ky + ' L' + (gx - COL / 2) + ',' + ey + ' L' + gx + ',' + ey, kv)
      S.text(g, gx - COL / 2 - 9, ky - 8, bit(kv), { size: 12, weight: 700, fill: kv ? 'var(--first)' : 'var(--ink-2)' })
      drawGate(c, kx, ky, g)
    })
    var o = gate(n.op, gx, y, g)
    S.wire(g, 'M' + o + ',' + y + ' L' + x + ',' + y, v)
  }
  function drawGateCircuit(svg) {
    var s = gmeasure(tree), pad = 16, tail = 70
    var W = s.w + tail + 2 * pad + 50, H = s.h + 30, y = H / 2
    var g = S.el('g', {}, svg), on = ev(tree, vals), x = W - pad - tail
    drawGate(tree, x, y, g)
    S.wire(g, 'M' + x + ',' + y + ' L' + (x + 36) + ',' + y, on)
    bulb(g, x + 52, y, 16, on)
    S.text(g, x + 52, y + 5, bit(on), { size: 13, weight: 700, fill: on ? 'var(--on-light)' : 'var(--ink-2)' })
    return { w: W, h: H }
  }

  // The circuit sets its own viewBox; the scene scales it to fit, keeping its shape.
  k.draw(function () {
    var svg = k.scene
    S.clear(svg)
    var box = switches ? drawSwitchCircuit(svg) : drawGateCircuit(svg)
    svg.setAttribute('viewBox', '0 0 ' + box.w + ' ' + box.h)
    if (P.still) {
      // The block's picture: one fixed scale, so a small circuit is not blown up.
      svg.style.flex = 'none'
      svg.style.width = Math.round(box.w * 1.2) + 'px'
      svg.style.height = Math.round(box.h * 1.2) + 'px'
      return
    }
    var on = ev(tree, vals), key = rowKey(vals)
    out.set('out', '<span>' + exprHtml(tree, true) + '</span> = ' + bit(on), true)
    inputs.set()
    if (table) table.set(ROWS.findIndex(function (v) { return rowKey(v) === key }), function (i) { return !!seen[rowKey(ROWS[i])] })
    var lit = ROWS.filter(function (v) { return ev(tree, v) })
    var seenAll = ROWS.filter(function (v) { return seen[rowKey(v)] }).length
    var seenLit = lit.filter(function (v) { return seen[rowKey(v)] }).length
    var r = k.rule
    if (r && r.is === 'allRows') k.progress(seenAll, ROWS.length)
    if (r && r.is === 'allLit') k.progress(seenLit, lit.length)
    var hit = k.meet({ light: on, allRows: seenAll === ROWS.length, allLit: seenLit === lit.length })
    out.hit('out', r && r.is === 'light' ? on && hit : hit)
  })

  changed()
})
