// Adding a hydrogen halide to an alkene: the student taps the carbon of the double
// bond that takes the H; the second bond opens, H and X move in, and the product is
// named and checked against Markovnikov's rule (the H goes to the carbon that already
// has more hydrogens). Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var ALKANE = ['', 'ميثان', 'إيثان', 'بروبان', 'بيوتان', 'بنتان', 'هكسان']
  var HALO = { F: 'فلورو', Cl: 'كلورو', Br: 'برومو', I: 'يودو' }
  var ATOM = { F: 'الفلور', Cl: 'الكلور', Br: 'البروم', I: 'اليود' }
  var P = k.opts({
    alkenes: [{ name: 'بروبين', groups: ['CH3', 'CH', 'CH2'], double: 1 }, { name: 'إيثين', groups: ['CH2', 'CH2'], double: 0 }],
    reagents: ['HCl', 'HBr', 'HI'], reagent: 'HI',
  })
  k.goal({ markovnikov: { is: 'markovnikov' } })
  var alkene = P.alkenes[0], reagent = P.reagent, pick = null, prog = 0
  var hCount = function (g) { var m = g.match(/^CH(\d*)/); return m ? (m[1] ? +m[1] : 1) : 0 }
  var plusH = function (g) { var n = hCount(g) + 1; return 'CH' + (n > 1 ? n : '') }
  var sub = function (s) { return s.replace(/(\d+)/g, '<sub>$1</sub>') }
  var halogen = function () { return reagent.slice(1) }

  var out = k.readouts([{ id: 'eq', name: 'التفاعل' }])
  k.choice({ label: 'الألكين', options: P.alkenes.map(function (a) { return [a, a.name] }), value: alkene, onChange: function (v) { alkene = v; again() } })
  k.choice({ label: 'الكاشف', options: P.reagents.map(function (r) { return [r, r] }), value: reagent, onChange: function (v) { reagent = v; again() } })
  var verdict = k.verdict()
  k.onReset(again)
  k.hint('اضغط على ذرة الكربون التي تأخذ الهيدروجين', function () {
    var t = k.scene.querySelector('.k-tap')
    if (!t) return null
    var r = t.getBoundingClientRect(), s = k.scene.getBoundingClientRect()
    return { x: r.left + r.width / 2 - s.left, y: r.bottom - s.top }
  })

  function again() { k.stopAll(); pick = null; prog = 0; verdict.note('اضغط على ذرة الكربون التي تأخذ ذرة الهيدروجين.') }

  function add(i) {
    if (pick != null) return
    pick = i
    if (k.reducedMotion) { prog = 1; judge(); return }
    k.loop(function (t) { prog = Math.min(1, t / 0.6); k.drawNow(); if (prog >= 1) { judge(); return false } })
  }

  function judge() {
    var g = alkene.groups, n = g.length, a = alkene.double, i = pick, other = i === a ? a + 1 : a, x = halogen()
    var product = g.map(function (s, j) { return j === i ? plusH(s) : j === other ? s + x : s })
    var at = other + 1, loc = Math.min(at, n + 1 - at)
    var name = (n <= 2 ? '' : k.fmt.num(loc) + '-') + HALO[x] + ' ' + ALKANE[n]
    var sym = g[a] === g[a + 1], ok = sym || hCount(g[i]) > hCount(g[other])
    var why = sym ? 'ذرتا الكربون متماثلتان، فالناتج واحد من أي طرف.'
      : ok ? 'الهيدروجين ذهب إلى ذرة الكربون التي عليها أكثر ذرات هيدروجين، و' + ATOM[x] + ' إلى الأخرى.'
        : 'ذرة الهيدروجين تذهب إلى ذرة الكربون التي عليها أكثر ذرات هيدروجين، وهي الأخرى.'
    verdict.show({
      ok: ok, title: sym ? 'ناتج واحد' : ok ? 'صح، حسب قاعدة ماركوفنيكوف' : 'دا عكس القاعدة',
      big: '<span class="k-ltr">' + product.map(sub).join('−') + '</span> ، ' + name, why: why,
      action: ok ? null : { text: 'جرّب الذرة التانية', secondary: true, onClick: function () { var j = pick === a ? a + 1 : a; again(); add(j) } },
    })
    if (!sym) k.answered(alkene.name + '+' + reagent, ok)
    k.meet({ markovnikov: ok && !sym })
    k.refresh()
  }

  var STEP = 92, Y = 120
  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var g = alkene.groups, n = g.length, a = alkene.double, b = a + 1
    out.set('eq', '<span class="k-ltr">' + g.map(function (x, j) { return sub(x) + (j < n - 1 ? (j === a ? '=' : '−') : '') }).join('') + ' + ' + sub(reagent) + '</span>', true)
    var width = 92 + (n - 1) * STEP, scale = Math.min(1, (sz.w - 16) / width)
    var root = S.el('g', { transform: 'translate(' + (sz.w - width * scale) / 2 + ' ' + Math.max(0, sz.h / 2 - 110 * scale) + ') scale(' + scale + ')' }, svg)
    var X = function (j) { return 46 + j * STEP }
    var done = pick != null && prog >= 1, other = pick == null ? null : pick === a ? b : a
    for (var j = 0; j < n - 1; j++) {
      S.el('line', { x1: X(j) + 30, y1: Y - 6, x2: X(j + 1) - 30, y2: Y - 6, stroke: 'var(--ink)', 'stroke-width': 2 }, root)
      if (j === a) S.el('line', { x1: X(j) + 30, y1: Y + 2, x2: X(j + 1) - 30, y2: Y + 2, stroke: 'var(--ink)', 'stroke-width': 2, opacity: 1 - prog }, root)
    }
    g.forEach(function (grp, j) { S.formula(root, done && j === pick ? plusH(grp) : grp, X(j), Y, 22, done && j === pick ? 'var(--first)' : 'var(--ink)') })
    if (pick == null) {
      // The two carbons of the double bond, each with its hydrogens counted, to tap.
      ;[a, b].forEach(function (j) {
        var d = S.disc(root, X(j), Y - 8, function () { add(j) }, { r: 36, label: 'ذرة الكربون ' + g[j] })
        root.insertBefore(d, root.firstChild)
        var hc = hCount(g[j])
        S.text(root, X(j), Y + 46, hc === 0 ? 'لا هيدروجين' : hc === 1 ? 'ذرة H واحدة' : hc === 2 ? 'ذرتا H' : k.fmt.num(hc) + ' ذرات H', { size: 13, fill: 'var(--first)' })
      })
    }
    // H and X above the double bond, moving to their carbons.
    var mid = (X(a) + X(b)) / 2, e = prog * prog * (3 - 2 * prog)
    var hx = pick == null ? mid - 32 : mid - 32 + (X(pick) - (mid - 32)) * e
    var xx = pick == null ? mid + 30 : mid + 30 + (X(other) - (mid + 30)) * e
    var hy = pick == null ? 40 : 40 + (Y - 70 - 40) * e
    if (!done) {
      if (pick == null) S.el('line', { x1: mid - 16, y1: 34, x2: mid + 10, y2: 34, stroke: 'var(--ink)', 'stroke-width': 2 }, root)
      S.formula(root, 'H', hx, hy, 22, 'var(--first)')
    }
    S.formula(root, halogen(), xx, done ? Y - 64 : hy, 22, 'var(--second)')
    if (done) S.el('line', { x1: X(other), y1: Y - 28, x2: X(other), y2: Y - 52, stroke: 'var(--ink)', 'stroke-width': 2 }, root)
  })

  again()
})
