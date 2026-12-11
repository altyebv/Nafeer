// Developments of surfaces (إفراد السطوح): a cylinder, a cone, a prism or a pyramid
// drawn in isometric or oblique view, and its surface unfolded on the sheet as the
// slider opens it. The lengths that decide the drawing are read: the rectangle's
// length 2πr, the sector's angle 360·r/l. Engine: solids. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var SO = engines.solids
  var P = k.opts({ solid: 'cylinder', r: 3, h: 6, n: 6, view: 'isometric', choose: true })
  k.goal({ unfold: { is: 'unfolded' } })
  var kind = P.solid, view = P.view

  var out = k.readouts([{ id: 'a', name: '' }, { id: 'b', name: '' }])
  if (P.choose) k.choice({ label: 'المجسم', options: [['cylinder', 'أسطوانة'], ['cone', 'مخروط'], ['prism', 'منشور'], ['pyramid', 'هرم']], value: kind, onChange: function (v) { kind = v } })
  k.choice({ label: 'المنظور', options: [['isometric', 'أيزومتري'], ['oblique', 'مائل']], value: view, onChange: function (v) { view = v } })
  var open = k.slider({ label: 'افرد السطح', min: 0, max: 1, step: 0.05, value: 0, format: function (v) { return k.fmt.num(Math.round(v * 100)) + '٪' } })
  k.onReset(function () { kind = P.solid; view = P.view; open.set(0) })

  function name(i, text) { var el = document.querySelectorAll('.k-readout .name')[i]; if (el) el.textContent = text }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var s = { kind: kind, r: P.r, h: P.h, n: P.n }
    SO.draw(k, svg, s, view, { x: 16, y: 12, w: sz.w - 32, h: sz.h * 0.38 })
    S.el('line', { x1: 16, y1: sz.h * 0.44, x2: sz.w - 16, y2: sz.h * 0.44, stroke: 'var(--rule)', 'stroke-width': 1 }, svg)
    var dev = SO.development(s)
    SO.drawDevelopment(k, svg, dev, open.value, { x: 16, y: sz.h * 0.47, w: sz.w - 32, h: sz.h * 0.5 })
    var f = dev.facts, rr = k.fmt.num(P.r), hh = k.fmt.num(P.h)
    if (kind === 'cylinder') { name(0, 'طول المستطيل = ٢ط نق'); out.set('a', k.fmt.num(f.length, 1) + ' سم'); name(1, 'عرضه = الارتفاع'); out.set('b', hh + ' سم') }
    else if (kind === 'cone') { name(0, 'زاوية القطاع = ٣٦٠ نق/ل'); out.set('a', k.fmt.num(f.angle, 0) + '°'); name(1, 'الراسم ل'); out.set('b', k.fmt.num(f.slant, 2) + ' سم') }
    else if (kind === 'prism') { name(0, 'طول الشريط = محيط القاعدة'); out.set('a', k.fmt.num(f.length, 1) + ' سم'); name(1, 'عدد الأوجه الجانبية'); out.set('b', k.fmt.num(P.n)) }
    else { name(0, 'الحرف الجانبي'); out.set('a', k.fmt.num(f.slant, 2) + ' سم'); name(1, 'زاوية المروحة'); out.set('b', k.fmt.num(f.angle, 0) + '°') }
    out.hit('a', k.meet({ unfolded: open.value >= 1 }))
    S.text(svg, sz.w / 2, sz.h - 4, 'نق = ' + rr + '، ع = ' + hh + ' سم', { size: 11, weight: 400, fill: 'var(--ink-2)' })
  })
})
