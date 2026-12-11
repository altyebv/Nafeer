// A cycle: a life cycle, the carbon or water cycle. "explore": step round the ring
// and read each stage. "order": the stages are named but the ring is empty; tap them
// in the order they happen. Engine: cycle. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var C = engines.cycle
  var P = k.opts({
    mode: 'explore', flow: false,
    stages: [
      { name: 'بيضة', note: 'تضع الأنثى البيض في الماء.' },
      { name: 'أبو ذنيبة', note: 'يخرج من البيضة ويتنفّس بالخياشيم.' },
      { name: 'ضفدع صغير', note: 'تنمو الأرجل ويضمر الذيل.' },
      { name: 'ضفدع بالغ', note: 'يتنفّس بالرئتين ويعيش على اليابسة والماء.' },
    ],
  })
  k.goal({ all: { is: 'all' } })
  var st = P.stages, now = 0, seen = { 0: true }, order = [], wrong = -1
  var ordering = P.mode === 'order'
  var shuffled = st.map(function (_, i) { return i }).sort(function () { return Math.random() - 0.5 })

  var note = k.verdict()
  var nav = null
  if (!ordering) {
    var row = k.row()
    nav = {
      back: k.action({ parent: row, text: 'السابقة', secondary: true, onClick: function () { now = (now - 1 + st.length) % st.length; seen[now] = true } }),
      next: k.action({ parent: row, text: 'التالية', onClick: function () { now = (now + 1) % st.length; seen[now] = true } }),
    }
  }
  k.onReset(function () { now = 0; seen = { 0: true }; order = []; wrong = -1 })

  function tap(slot) {
    if (!ordering || order.length === st.length || order.indexOf(slot) >= 0) return
    var expect = order.length
    var ok = shuffled[slot] === expect
    k.answered('stage-' + (expect + 1), ok)
    if (ok) { order.push(slot); wrong = -1 } else wrong = slot
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene
    k.svg.clear(svg)
    var pos = C.layout(st.length, sz.w / 2, sz.h / 2 + 4, sz.w / 2 - 64, sz.h / 2 - 34)
    if (ordering) {
      // The names are shuffled round the ring; the right order lights them in turn.
      var shown = shuffled.map(function (i) { return st[i] })
      C.draw(k, svg, shown, pos, {
        state: function (slot) { return order.indexOf(slot) >= 0 ? 'done' : slot === wrong ? 'wrong' : null },
        onTap: tap,
      })
      order.forEach(function (slot, n) { k.svg.text(svg, pos[slot].x + 40, pos[slot].y - 14, k.fmt.num(n + 1), { size: 12, weight: 700, fill: 'var(--right-text)' }) })
      var all = order.length === st.length
      if (all) note.note('صح: ' + st.map(function (s) { return s.name }).join(' ← ') + ' ← ' + st[0].name)
      else if (wrong >= 0) note.note('دي ما المرحلة الجاية: ' + st[shuffled[wrong]].name + ' بتجي بعدين.')
      else note.note('اضغط على المراحل بترتيب حدوثها، من ' + st[0].name + '.')
      k.progress(order.length, st.length)
      k.meet({ all: all })
    } else {
      C.draw(k, svg, st, pos, { flow: P.flow, state: function (i) { return i === now ? 'now' : seen[i] ? 'done' : null }, onTap: function (i) { now = i; seen[i] = true } })
      note.note(st[now].name + ': ' + (st[now].note || ''))
      var count = Object.keys(seen).length
      k.progress(count, st.length)
      k.meet({ all: count === st.length })
    }
  })
})
