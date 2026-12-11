// Naming an alkyl halide: the student picks the end to number the chain from, the
// carbons are numbered from there, and the name is built and checked (lowest numbers
// first; on a tie, the substituent first in the Arabic alphabet takes the lower
// number). Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var ALKANE = ['', 'ميثان', 'إيثان', 'بروبان', 'بيوتان', 'بنتان', 'هكسان', 'هبتان', 'أوكتان']
  var HALO = { Br: 'برومو', F: 'فلورو', Cl: 'كلورو', I: 'يودو' }
  // The Arabic alphabet's order: ب ف ك ي.
  var ALPHA = ['Br', 'F', 'Cl', 'I']
  var COUNT = ['', '', 'ثنائي', 'ثلاثي', 'رباعي']
  var P = k.opts({
    molecules: [
      { chain: ['CH3', 'CH', 'CH', 'CH3'], subs: [{ at: 2, x: 'Br' }, { at: 3, x: 'Cl' }] },
      { chain: ['CH3', 'CH2', 'CH', 'CH3'], subs: [{ at: 3, x: 'Cl' }] },
    ],
  })
  var mols = P.molecules
  k.goal({ all: { is: 'all' } })
  var cur = 0, solved = {}, numbers = null, picked = null

  // ── Naming ──

  function locantsFrom(mol, fromLeft) {
    var n = mol.chain.length
    return mol.subs.map(function (s) { return { x: s.x, at: fromLeft ? s.at : n + 1 - s.at } })
  }
  function sortedNums(subs) { return subs.map(function (s) { return s.at }).sort(function (a, b) { return a - b }) }

  /** Which end is right: side -1 (left), 1 (right) or 0 (both), and why. */
  function rightEnd(mol) {
    var L = locantsFrom(mol, true), R = locantsFrom(mol, false)
    var a = sortedNums(L), b = sortedNums(R)
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return { side: a[i] < b[i] ? -1 : 1, by: 'lowest', a: a, b: b }
    var byAlpha = L.slice().sort(function (p, q) { return ALPHA.indexOf(p.x) - ALPHA.indexOf(q.x) || p.at - q.at })
    var first = byAlpha[0].x
    var low = function (list) { return Math.min.apply(null, list.filter(function (s) { return s.x === first }).map(function (s) { return s.at })) }
    var la = low(L), ra = low(R)
    if (la !== ra) return { side: la < ra ? -1 : 1, by: 'alpha', first: first, a: a, b: b }
    return { side: 0, by: 'same', a: a, b: b }
  }

  /** The name as HTML, its numbers in the accent's ink. */
  function nameOf(mol, fromLeft) {
    var n = mol.chain.length, groups = {}
    locantsFrom(mol, fromLeft).forEach(function (s) { (groups[s.x] = groups[s.x] || []).push(s.at) })
    var parts = ALPHA.filter(function (x) { return groups[x] }).map(function (x) {
      var nums = groups[x].sort(function (a, b) { return a - b })
      var word = (nums.length > 1 ? COUNT[nums.length] + ' ' : '') + HALO[x]
      // One or two carbons need no number.
      return n <= 2 ? word : '<span style="color:var(--accent-text)">' + k.fmt.digits(nums.join('،')) + '</span>-' + word
    })
    return parts.join('-') + ' ' + ALKANE[n]
  }
  var list = function (nums) { return k.fmt.digits(nums.join('، ')) }

  // ── Bands ──

  var steps = k.steps(mols.length, 'المركب')
  var ask = k.answers({ ask: 'من أي طرف نبدأ الترقيم؟', answers: ['← من اليمين', 'من اليسار →'], onPick: function (i) { number(i === 1) } })
  var verdict = k.verdict()
  k.onReset(function () { solved = {}; show(0) })

  function show(i) {
    k.stopAll()
    cur = i; numbers = null; picked = null
    ask.set([null, null])
    verdict.clear()
    steps.set(cur, solved)
    k.refresh()
  }

  function number(fromLeft) {
    if (picked != null) return
    k.stopAll()
    picked = fromLeft
    ask.set(fromLeft ? ['off', 'picked'] : ['picked', 'off'])
    var mol = mols[cur], n = mol.chain.length
    numbers = new Array(n).fill(null)
    // The numbers appear one carbon at a time, from the chosen end.
    var put = function (j) {
      numbers[fromLeft ? j : n - 1 - j] = j + 1
      k.refresh()
      if (j === n - 1) judge(mol, fromLeft)
    }
    for (var j = 0; j < n; j++) {
      if (k.reducedMotion) put(j)
      else k.after(140 * (j + 1), put.bind(null, j))
    }
  }

  function judge(mol, fromLeft) {
    var r = rightEnd(mol), mine = fromLeft ? -1 : 1
    var ok = r.side === 0 || r.side === mine
    var mineNums = fromLeft ? r.a : r.b, other = fromLeft ? r.b : r.a
    ask.set(ok ? (fromLeft ? ['off', 'right'] : ['right', 'off']) : (fromLeft ? ['off', 'wrong'] : ['wrong', 'off']))
    var title, why
    if (r.side === 0) { title = 'صح، الطرفين بيدّوا نفس الأرقام'; why = 'الترقيم من الطرفين يعطي الأرقام نفسها، فالاسم واحد.' }
    else if (ok && r.by === 'lowest') { title = 'صح، دي أصغر أرقام'; why = 'من هذا الطرف تأخذ التفرعات أصغر الأرقام: ' + list(mineNums) + '.' }
    else if (ok) { title = 'صح، ' + HALO[r.first] + ' أسبق هجائياً'; why = 'الأرقام نفسها من الطرفين، فأعطينا ' + HALO[r.first] + '، الأسبق هجائياً، الرقم الأصغر.' }
    else if (r.by === 'lowest') { title = 'الطرف التاني بيدّي أرقام أصغر'; why = 'من الطرف الآخر تأخذ التفرعات ' + list(other) + ' بدل ' + list(mineNums) + '.' }
    else { title = HALO[r.first] + ' أسبق هجائياً'; why = 'الأرقام نفسها من الطرفين، لكن ' + HALO[r.first] + ' أسبق هجائياً، فيأخذ الرقم الأصغر من الطرف الآخر.' }
    var name = nameOf(mol, fromLeft)
    k.answered('compound-' + (cur + 1), ok)
    if (ok) solved[cur] = true
    steps.set(cur, solved)
    var all = mols.every(function (m, i) { return solved[i] })
    k.meet({ all: all })
    var action = null
    if (!ok) action = { text: 'جرّب الطرف التاني', secondary: true, onClick: function () { picked = null; number(!fromLeft) } }
    else if (!all) action = { text: 'المركب التالي', onClick: next }
    verdict.show({ ok: ok, title: title, big: ok ? name : '<s style="color:var(--ink-2)">' + name + '</s>', why: why + (ok && all ? ' سمّيت المركبات كلها.' : ''), action: action })
  }

  function next() {
    for (var d = 1; d <= mols.length; d++) { var i = (cur + d) % mols.length; if (!solved[i]) return show(i) }
  }

  // ── The scene ──

  var STEP = 76
  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var mol = mols[cur], n = mol.chain.length
    var width = 40 + (n - 1) * STEP + 40
    // One drawing size for every compound; a long chain shrinks to fit.
    var scale = Math.min(1, (sz.w - 16) / width)
    var gEl = S.el('g', { transform: 'translate(' + (sz.w - width * scale) / 2 + ' ' + (sz.h / 2 - 20 * scale) + ') scale(' + scale + ')' }, svg)
    var X = function (i) { return 40 + i * STEP }, Y = 10
    for (var i = 0; i < n - 1; i++) S.el('line', { x1: X(i) + 26, y1: Y - 6, x2: X(i + 1) - 26, y2: Y - 6, stroke: 'var(--ink)', 'stroke-width': 2 }, gEl)
    // Substituents: the first on a carbon above it, a second below.
    var seen = {}
    mol.subs.forEach(function (s) {
      var x = X(s.at - 1), down = seen[s.at]
      seen[s.at] = true
      S.el('line', { x1: x, y1: down ? Y + 6 : Y - 26, x2: x, y2: down ? Y + 32 : Y - 50, stroke: 'var(--ink)', 'stroke-width': 2 }, gEl)
      S.formula(gEl, s.x, x, down ? Y + 56 : Y - 60, 18, 'var(--first)')
    })
    mol.chain.forEach(function (c, i) { S.formula(gEl, c, X(i), Y, 18) })
    ;(numbers || []).forEach(function (num, i) {
      if (num == null) return
      S.text(gEl, X(i) - 28, Y + 24, k.fmt.digits(String(num)), { size: 14, weight: 700, fill: 'var(--accent-text)' })
    })
    S.text(svg, sz.w / 2, sz.h - 14, 'أطول سلسلة: ' + k.fmt.digits(String(n)) + ' ذرات، ' + ALKANE[n], { size: 12, weight: 400, fill: 'var(--ink-2)' })
  })

  show(0)
})
