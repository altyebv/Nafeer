// Reaction rate: A and B move in a box and react to C when they meet with enough
// energy. Temperature, how many there are, and a catalyst change how often that
// happens; the product's count against time is drawn as it grows. Engine: particles.
basheer.widget(function (k) {
  'use strict'
  var PB = engines.particles
  var M = engines.motion
  var P = k.opts({ temp: 1, n: 24, ea: 1.2, catalyst: false, seconds: 20 })
  k.goal({ faster: { is: 'speedup', atLeast: 2 } })
  var box = null, frame = null, layer = null, t = 0, run = null, made = 0, cat = P.catalyst
  var tr = M.trace(P.seconds), firstRate = null

  var out = k.readouts([
    { id: 'c', name: 'الناتج ج', unit: 'جزيء' },
    { id: 'rate', name: 'السرعة', unit: 'جزيء/ث' },
  ])
  var temp = k.slider({ label: 'درجة الحرارة', min: 0.5, max: 3, step: 0.5, value: P.temp, start: true, format: function (v) { return '×' + k.fmt.num(v, 1) }, onInput: function (v) { if (box) box.setTemp(v) } })
  var count = k.slider({ label: 'عدد جزيئات كل مادة', swatch: 'first', min: 8, max: 40, step: 4, value: P.n, start: true, onInput: function () { reset() } })
  k.choice({ label: 'العامل', options: [[false, 'بدون حفّاز'], [true, 'مع حفّاز']], value: cat, onChange: function (v) { cat = v } })
  var go = k.action({ text: 'ابدأ التفاعل', icon: 'play', onClick: toggle })
  k.onReset(function () { temp.set(P.temp); count.set(P.n); reset() })

  function react(a, b, e) { return a !== b && a !== 'C' && b !== 'C' && e > (cat ? P.ea / 3 : P.ea) ? 'C' : null }
  function reset() {
    if (run) run.stop()
    run = null; t = 0; made = 0; tr.clear()
    box = null
    go.set({ text: 'ابدأ التفاعل', icon: 'play', secondary: false })
    k.refresh()
  }
  function toggle() {
    if (run) { run.stop(); run = null; go.set({ text: 'كمّل', icon: 'play', secondary: false }); return }
    if (t >= P.seconds || (box && box.count('A') === 0)) { reset(); return }
    go.set({ text: 'وقّف', icon: 'pause', secondary: true })
    run = k.loop(function (_, dt) {
      made += box.step(dt).length
      t += dt
      tr.push(t, made)
      if (t >= P.seconds || box.count('A') === 0) { run = null; go.set({ text: 'من جديد', icon: 'again', secondary: false }) }
      k.drawNow()
      return t < P.seconds && box.count('A') > 0
    })
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    var bw = sz.w - 32, bh = sz.h * 0.55
    if (!box || box.w !== bw) {
      box = new PB.Box(bw, bh, {
        A: { n: count.value, r: 5, color: 'var(--first)' },
        B: { n: count.value, r: 5, color: 'var(--second)', ring: true },
        C: { n: 0, r: 7, color: 'var(--accent)' },
      }, { temp: temp.value, react: react })
      S.clear(svg)
      frame = S.el('g', {}, svg)
      layer = S.el('g', {}, svg)
    }
    // The frame and the graph are redrawn; the particles only move.
    S.clear(frame)
    S.el('rect', { x: 16, y: 8, width: bw, height: bh, rx: 4, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5 }, frame)
    var g = { x: 16, y: bh + 32, w: bw, h: sz.h - bh - 48 }
    M.live(k, frame, g, tr, [0, count.value * 1.05], 'ج مع الزمن')
    box.render(k, layer, 16, 8)
    var rate = t > 0.5 ? made / t : 0
    if (t >= 3 && firstRate == null && temp.value === P.temp && !cat) firstRate = rate
    out.set('c', k.fmt.num(made))
    out.set('rate', k.fmt.num(rate, 1))
    out.hit('rate', k.meet({ speedup: firstRate ? rate / firstRate : 0 }))
  })
})
