// Searching and sorting, one step at a time: the array in boxes, the cells being
// compared lit, the pointers under them, and the code with its current line. Before
// each comparison the student may guess its outcome. Engine: algo. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var A = engines.algo
  var P = k.opts({ algorithm: 'binary', array: [3, 8, 12, 17, 21, 25, 30, 34, 41, 47], target: 34 })
  k.goal({ done: { is: 'done' } })
  var algo = A[P.algorithm] || A.binary
  var arr = P.algorithm === 'bubble' ? P.array : P.array.slice().sort(function (a, b) { return a - b })
  var frames = algo.run(arr, P.target), at = 0, compares = 0
  var NAMES = { sequential: 'البحث المتتالي', binary: 'البحث الثنائي', bubble: 'ترتيب الفقاعات' }

  var out = k.readouts([
    { id: 'step', name: 'الخطوة' },
    { id: 'cmp', name: 'المقارنات' },
  ])
  var code = k.code(algo.code)
  var note = k.verdict()
  var row = k.row()
  var back = k.action({ parent: row, text: 'رجوع', secondary: true, onClick: function () { go(-1) } })
  var next = k.action({ parent: row, text: 'الخطوة التالية', onClick: function () { go(1) } })
  k.onReset(function () { at = 0; show() })

  function go(d) { at = Math.max(0, Math.min(frames.length - 1, at + d)); show() }
  function show() {
    var f = frames[at]
    compares = frames.slice(0, at + 1).filter(function (x) { return x.compare }).length
    code.at(f.line)
    back.set({ disabled: at === 0 })
    next.set({ text: at === frames.length - 1 ? 'انتهى' : 'الخطوة التالية', disabled: at === frames.length - 1 })
    var last = at === frames.length - 1
    if (last && f.found != null) note.note(f.found >= 0 ? 'لقيناه في الخانة ' + k.fmt.num(f.found + 1) + ' بعد ' + k.fmt.num(compares) + ' مقارنات.' : 'العدد ' + k.fmt.num(P.target) + ' ما موجود.')
    else if (last) note.note('اترتّبت المصفوفة بعد ' + k.fmt.num(compares) + ' مقارنة.')
    else note.clear()
    out.set('step', k.fmt.num(at + 1) + ' من ' + k.fmt.num(frames.length))
    out.set('cmp', k.fmt.num(compares))
    out.hit('cmp', k.meet({ done: last }))
    k.refresh()
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg, f = frames[at]
    S.clear(svg)
    S.text(svg, sz.w / 2, 24, NAMES[P.algorithm] + (P.algorithm === 'bubble' ? '' : '، نبحث عن ' + k.fmt.num(P.target)), { size: 14, weight: 700 })
    var n = f.arr.length, cw = Math.min(44, (sz.w - 24) / n), x0 = (sz.w - cw * n) / 2, y = sz.h * 0.4
    // Cells left to right, index 1 on the left, as the book's arrays.
    f.arr.forEach(function (v, i) {
      var x = x0 + i * cw, looked = f.look.indexOf(i) >= 0, done = f.done.indexOf(i) >= 0, out = (f.out || []).indexOf(i) >= 0
      S.el('rect', {
        x: x + 1, y: y, width: cw - 2, height: cw, rx: 4,
        fill: done ? 'var(--right-tint)' : looked ? 'var(--accent-tint)' : 'var(--surface)',
        stroke: done ? 'var(--right)' : looked ? 'var(--ink)' : 'var(--rule-2)', 'stroke-width': looked || done ? 2 : 1, opacity: out ? 0.35 : 1,
      }, svg)
      S.text(svg, x + cw / 2, y + cw / 2 + 5, k.fmt.num(v), { size: 15, weight: 700, fill: done ? 'var(--right-text)' : looked ? 'var(--on-tint)' : 'var(--ink)' })
      S.text(svg, x + cw / 2, y - 8, k.fmt.num(i + 1), { size: 11, weight: 400, fill: 'var(--ink-2)' })
    })
    var ptr = f.ptr || {}, LABEL = { i: 'i', low: 'low', high: 'high', mid: 'mid' }, row = 0
    Object.keys(ptr).forEach(function (key) {
      var x = x0 + ptr[key] * cw + cw / 2
      S.arrow(svg, x, y + cw + 34 + row * 2, x, y + cw + 6, { color: key === 'mid' ? 'var(--first)' : 'var(--ink-2)' })
      S.text(svg, x, y + cw + 50 + (key === 'high' ? 14 : 0), LABEL[key], { size: 12, fill: key === 'mid' ? 'var(--first)' : 'var(--ink-2)', rtl: false })
    })
    if (f.swapped) S.text(svg, sz.w / 2, sz.h - 16, 'تبديل', { size: 13, fill: 'var(--accent-text)' })
  })

  show()
})
