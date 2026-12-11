// The widget kit. A widget built on it is three files in assets/widgets/<name>/:
//
//   index.html   the same few lines for every widget: kit.css, kit.js, widget.js
//   widget.js    basheer.widget(function (k, params) { … }): the scene and the rules
//   widget.json  what it is: its kind, its params with their defaults, its goals
//
// The kit draws everything the canvas page "Widget kit" defines (the bands, the
// controls, readouts, verdicts, steps, the table, the one-time hint) and the scene's
// common marks (bodies, arrows, measures, wires with flowing current, a graph), so a
// widget writes only what is its own. See docs/features/widgets.md.
//
// The app starts a widget once its page has loaded, as it always did:
//   window.basheer.start({ params, dark, colors, reducedMotion })
// and hears back through window.BasheerHost: ready(), progress(done, total), reached().
// Opened in a browser, a widget starts on its own; params go after # as JSON.
(function () {
  'use strict'
  var NS = 'http://www.w3.org/2000/svg'
  var AR = '٠١٢٣٤٥٦٧٨٩'
  var host = function () { return window.BasheerHost || null }
  var setup = null, started = false, reachedOnce = false, lastProgress = ''

  // ── Numbers ────────────────────────────────────────────────────────────────

  /** Western digits to Arabic-Indic ones, the point to ٫, and a true minus. */
  function digits(s) {
    return String(s).replace(/[0-9]/g, function (d) { return AR[+d] }).replace(/\./g, '٫').replace(/-/g, '−')
  }
  /** x with [places] decimals, in Arabic-Indic digits; never "−٠". */
  function num(x, places) {
    var s = Number(x).toFixed(places || 0)
    if (/^-0(\.0+)?$/.test(s)) s = s.slice(1)
    return digits(s)
  }
  /** x as m × ١٠ⁿ, as HTML, the way the books write it. */
  function sci(x, places) {
    if (x === 0) return digits('0')
    var e = Math.floor(Math.log10(Math.abs(x))), m = x / Math.pow(10, e)
    if (Math.abs(m) >= 9.95) { m /= 10; e += 1 }
    return '<span class="k-ltr">' + num(m, places == null ? 1 : places) + ' × ' + digits('10') + '<sup>' + digits(String(e)) + '</sup></span>'
  }

  // ── Small DOM helpers ──────────────────────────────────────────────────────

  function h(tag, cls, parent, text) {
    var n = document.createElement(tag)
    if (cls) n.className = cls
    if (text != null) n.textContent = text
    if (parent) parent.appendChild(n)
    return n
  }
  function svgEl(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag)
    for (var a in attrs) if (attrs[a] != null) n.setAttribute(a, attrs[a])
    if (parent) parent.appendChild(n)
    return n
  }
  var ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z" fill="currentColor"/></svg>',
    again: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  }

  // ── Start ──────────────────────────────────────────────────────────────────

  function start(opts) {
    if (started) return
    started = true
    opts = opts || {}
    var root = document.documentElement
    var colors = opts.colors || {}
    for (var c in colors) if (Object.prototype.hasOwnProperty.call(colors, c)) root.style.setProperty('--' + c, colors[c])
    if (opts.dark) root.classList.add('dark')
    var reduced = !!opts.reducedMotion || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (reduced) root.classList.add('still-motion')
    var params = opts.params || {}
    if (typeof setup === 'function') {
      var k = makeKit(params, !!opts.dark, reduced)
      setup(k, params)
      k.refresh()
    } else if (typeof window.basheer.onStart === 'function') {
      // A widget written before the kit (projection) draws itself from onStart.
      window.basheer.params = params
      window.basheer.dark = !!opts.dark
      window.basheer.onStart(params)
    }
    var bh = host()
    if (bh && typeof bh.ready === 'function') bh.ready()
  }

  function reached() {
    if (reachedOnce) return
    reachedOnce = true
    var bh = host()
    if (bh && typeof bh.reached === 'function') bh.reached()
  }

  // What the app's analytics learn: controls used and resets, sent at most once a
  // second and when the page is hidden; step answers as they happen.
  var tally = { interactions: 0, resets: 0 }, tallyTimer = 0
  function sendTally() {
    tallyTimer = 0
    var bh = host()
    if (bh && typeof bh.summary === 'function') bh.summary(JSON.stringify(tally))
  }
  function count(key) {
    tally[key]++
    if (!tallyTimer) tallyTimer = setTimeout(sendTally, 1000)
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden && tallyTimer) { clearTimeout(tallyTimer); sendTally() } })
  /** A step answered: [id] names it within the widget (a compound, a stage). */
  function answered(id, correct) {
    var bh = host()
    if (bh && typeof bh.step === 'function') bh.step(String(id), !!correct)
  }

  function progress(done, total) {
    var key = done + '/' + total
    if (key === lastProgress) return
    lastProgress = key
    var bh = host()
    if (bh && typeof bh.progress === 'function') bh.progress(done, total)
  }

  /** The widget's folder name, from its address: used to remember its hint. */
  function widgetName() {
    var parts = location.pathname.split('/').filter(Boolean)
    return parts.length > 1 ? parts[parts.length - 2] : 'widget'
  }

  // ── The kit handed to a widget ─────────────────────────────────────────────

  function makeKit(params, dark, reduced) {
    var body = document.body
    var stage = h('div', 'k-stage', body)
    var steps = null
    var scene = svgEl('svg', { class: 'k-scene', role: 'img' }, stage)
    var readoutsBox = null
    var dock = null, dockTop = null
    var drawer = null, pending = false
    var timers = [], loops = []
    var resets = []

    function ensureDock() {
      if (!dock) {
        dock = h('div', 'k-dock', body)
        dockTop = h('div', 'k-dock-top', dock)
        dockTop.hidden = true
      }
      return dock
    }

    var k = {
      params: params,
      dark: dark,
      reducedMotion: reduced,
      fmt: { digits: digits, num: num, sci: sci },
      icons: ICONS,

      /** params over these defaults; a nested object is merged one level deep. */
      opts: function (defaults) {
        var out = {}
        for (var d in defaults) out[d] = defaults[d]
        for (var p in params) {
          var v = params[p]
          out[p] = (v && typeof v === 'object' && !Array.isArray(v) && defaults[p] && typeof defaults[p] === 'object') ? Object.assign({}, defaults[p], v) : v
        }
        return out
      },

      // ── Drawing ──

      scene: scene,
      stage: stage,
      /** The scene's size in px; its viewBox is set to match, so 1 unit is 1 px. */
      size: function () {
        var w = scene.clientWidth || 340, hh = scene.clientHeight || 300
        scene.setAttribute('viewBox', '0 0 ' + w + ' ' + hh)
        return { w: w, h: hh }
      },
      /** The function that draws the scene. Called once per frame at most. */
      draw: function (fn) { drawer = fn },
      /** Ask for a redraw on the next frame. Many calls in one frame draw once. */
      refresh: function () {
        if (pending || !drawer) return
        pending = true
        requestAnimationFrame(function () { pending = false; drawer() })
      },
      /** Draw now, in this frame (a running animation draws every frame itself). */
      drawNow: function () { if (drawer) drawer() },
      svg: null, // set below

      // ── Bands ──

      /** A series of items: bars on top of the scene and "{noun} ٢ من ٤". */
      steps: function (total, noun) {
        if (!steps) {
          steps = h('div', 'k-steps')
          stage.insertBefore(steps, scene)
        }
        steps.innerHTML = ''
        var bars = h('div', 'bars', steps)
        bars.style.gridTemplateColumns = 'repeat(' + total + ', minmax(0, 1fr))'
        var list = []
        for (var i = 0; i < total; i++) list.push(h('div', 'bar', bars))
        var label = h('span', 'label', steps)
        return {
          set: function (now, done) {
            list.forEach(function (b, i) { b.classList.toggle('done', !!done[i]); b.classList.toggle('now', i === now && !done[i]) })
            label.textContent = noun + ' ' + digits(String(now + 1)) + ' من ' + digits(String(total))
          },
        }
      },

      /** Readouts under the scene: [{ id, name, unit, swatch }]. */
      readouts: function (list) {
        readoutsBox = h('div', 'k-readouts' + (list.length === 1 ? ' one' : ''))
        body.insertBefore(readoutsBox, dock || null)
        readoutsBox.style.gridTemplateColumns = 'repeat(' + list.length + ', minmax(0, 1fr))'
        readoutsBox.setAttribute('aria-live', 'polite')
        var byId = {}
        list.forEach(function (r) {
          var cell = h('div', 'k-readout', readoutsBox)
          var name = h('span', 'name', cell)
          if (r.swatch) h('span', 'k-swatch ' + r.swatch, name)
          name.appendChild(document.createTextNode(r.name))
          var val = h('span', 'val', cell)
          var big = h('span', 'big', val)
          if (r.unit) h('span', 'unit', val, r.unit)
          var check = h('span', 'check', val)
          check.innerHTML = ICONS.check
          byId[r.id] = { cell: cell, big: big, html: null }
        })
        return {
          /** Sets a readout's value, as text or HTML (for powers of ten). */
          set: function (id, value, asHtml) {
            var r = byId[id]
            if (!r || r.html === value) return
            r.html = value
            if (asHtml) r.big.innerHTML = value
            else r.big.textContent = value
          },
          hit: function (id, on) { if (byId[id]) byId[id].cell.classList.toggle('hit', !!on) },
        }
      },

      // ── Controls (the dock) ──

      /** "من البداية", always at the top of the dock. fn puts the widget back. */
      onReset: function (fn) {
        ensureDock()
        resets.push(fn)
        if (dockTop.hidden) {
          dockTop.hidden = false
          dock.classList.add('has-reset')
          var b = h('button', 'k-quiet', dockTop)
          b.type = 'button'
          b.innerHTML = ICONS.again + '<span>من البداية</span>'
          b.addEventListener('click', function () {
            count('resets')
            k.stopAll()
            resets.forEach(function (r) { r() })
            k.refresh()
          })
        }
      },

      /** A row to put controls side by side (an action and a choice). */
      row: function () { return h('div', 'k-row', ensureDock()) },

      /**
       * A slider. { label, unit, min, max, step, value, swatch: 'first'|'second'|'measure',
       * start: true (marks where it began), format(v) → text, onInput(v) }.
       */
      slider: function (o) {
        var box = h('div', 'k-slider', o.parent || ensureDock())
        var head = h('div', 'head', box)
        if (o.swatch) h('span', 'k-swatch ' + o.swatch, head)
        var id = 'k-s' + Math.random().toString(36).slice(2, 8)
        var label = h('label', null, head, o.label)
        label.htmlFor = id
        var value = h('span', 'value', head)
        if (o.unit) h('span', 'unit', head, o.unit)
        var track = h('div', 'k-track', box)
        h('span', 'rail', track); h('span', 'fill', track)
        var startMark = null
        var thumb = h('span', 'thumb', track)
        var input = h('input', null, track)
        input.type = 'range'; input.id = id
        input.min = o.min; input.max = o.max; input.step = o.step || 1
        var fmt = o.format || function (v) { return num(v, (String(o.step || 1).split('.')[1] || '').length) }
        function pct(v) { return 100 * (v - o.min) / (o.max - o.min) }
        if (o.start) {
          box.classList.add('has-start')
          startMark = h('span', 'start', track)
          var sl = h('span', 'start-label', track, 'البداية')
          startMark.style.right = pct(o.value) + '%'
          sl.style.right = pct(o.value) + '%'
        }
        // The thumb is drawn over the start mark.
        track.appendChild(thumb); track.appendChild(input)
        function show(v) {
          track.style.setProperty('--p', pct(v))
          value.textContent = fmt(v)
          input.setAttribute('aria-valuetext', fmt(v) + (o.unit ? ' ' + o.unit : ''))
        }
        var api = {
          value: +o.value,
          set: function (v) { api.value = +v; input.value = v; show(+v) },
        }
        input.addEventListener('input', function () {
          api.value = +input.value
          show(api.value)
          if (o.onInput) o.onInput(api.value)
          k.refresh()
        })
        var drag = function (on) { return function () { box.classList.toggle('drag', on) } }
        input.addEventListener('pointerdown', drag(true))
        input.addEventListener('pointerup', drag(false))
        input.addEventListener('pointercancel', drag(false))
        input.addEventListener('blur', drag(false))
        api.set(o.value)
        return api
      },

      /** A choice of two to four: { label, options: [[value, text]], value, onChange(v) }. */
      choice: function (o) {
        var parent = o.parent || ensureDock()
        var box = parent.classList.contains('k-row') ? parent : h('div', 'k-choice', parent)
        if (o.label && box !== parent) h('span', 'name', box, o.label)
        var seg = h('div', 'k-seg', box)
        seg.setAttribute('role', 'group')
        if (o.label) seg.setAttribute('aria-label', o.label)
        var buttons = o.options.map(function (opt) {
          var b = h('button', null, seg, opt[1])
          b.type = 'button'
          b.addEventListener('click', function () {
            if (api.value === opt[0]) return
            api.set(opt[0])
            if (o.onChange) o.onChange(opt[0])
            k.refresh()
          })
          return b
        })
        var api = {
          value: o.value,
          set: function (v) {
            api.value = v
            buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', o.options[i][0] === v ? 'true' : 'false') })
          },
          lock: function (on) { buttons.forEach(function (b) { b.disabled = !!on }) },
        }
        api.set(o.value)
        return api
      },

      /**
       * Inputs that are each on or off, side by side (switches, a circuit's inputs):
       * { label, items: [[key, text]], on(key) → bool, onToggle(key) }. A pressed one
       * reads "text = ١".
       */
      toggles: function (o) {
        var box = h('div', 'k-choice', o.parent || ensureDock())
        if (o.label) h('span', 'name', box, o.label)
        var seg = h('div', 'k-seg', box)
        seg.setAttribute('role', 'group')
        if (o.label) seg.setAttribute('aria-label', o.label)
        var buttons = o.items.map(function (it) {
          var b = h('button', null, seg)
          b.type = 'button'
          b.addEventListener('click', function () { o.onToggle(it[0]); k.refresh() })
          return b
        })
        var api = {
          set: function () {
            buttons.forEach(function (b, i) {
              var on = !!o.on(o.items[i][0])
              b.setAttribute('aria-pressed', on ? 'true' : 'false')
              b.textContent = o.items[i][1] + ' = ' + digits(on ? '1' : '0')
            })
          },
        }
        api.set()
        return api
      },

      /**
       * Code with the current line lit: lines (left to right, as the book prints
       * them). Returns at(i) to light line i (-1 for none).
       */
      code: function (lines, parent) {
        var box = h('div', 'k-code', parent || ensureDock())
        box.setAttribute('dir', 'ltr')
        var rows = lines.map(function (l, i) {
          var r = h('div', 'line', box)
          h('span', 'n', r, String(i + 1))
          h('span', 't', r, l)
          return r
        })
        return { at: function (i) { rows.forEach(function (r, j) { r.classList.toggle('now', j === i) }) } }
      },

      /**
       * Repeat buttons for anything decided by chance: [1, 10, 100] by default.
       * onRepeat(n) is called with the count tapped.
       */
      repeat: function (onRepeat, counts, parent) {
        var row = h('div', 'k-row', parent || ensureDock())
        ;(counts || [1, 10, 100]).forEach(function (n, i) {
          k.action({ parent: row, text: '× ' + digits(String(n)), secondary: i > 0, onClick: function () { onRepeat(n) } })
        })
        return row
      },

      /** A whole number: { label, unit, min, max, value, onChange(v) }. */
      stepper: function (o) {
        var box = h('div', 'k-choice', o.parent || ensureDock())
        if (o.label) h('span', 'name', box, o.label)
        var st = h('div', 'k-stepper', box)
        var minus = h('button', null, st, '−'); minus.type = 'button'; minus.setAttribute('aria-label', 'أنقص')
        var n = h('span', 'n', st)
        var plus = h('button', null, st, '+'); plus.type = 'button'; plus.setAttribute('aria-label', 'زِد')
        if (o.unit) h('span', 'k-note', box, o.unit)
        var api = {
          value: o.value,
          set: function (v) {
            api.value = Math.max(o.min, Math.min(o.max, v))
            n.textContent = digits(String(api.value))
            minus.disabled = api.value <= o.min; plus.disabled = api.value >= o.max
          },
        }
        function step(d) { return function () { api.set(api.value + d); if (o.onChange) o.onChange(api.value); k.refresh() } }
        minus.addEventListener('click', step(-1)); plus.addEventListener('click', step(1))
        api.set(o.value)
        return api
      },

      /** A button. { text, icon: 'play'|'pause'|'again', secondary, onClick }. */
      action: function (o) {
        var b = h('button', 'k-btn', o.parent || ensureDock())
        b.type = 'button'
        var api = {
          el: b,
          set: function (p) {
            if (p.text != null || p.icon !== undefined) b.innerHTML = (p.icon ? ICONS[p.icon] : '') + '<span></span>'
            if (p.text != null) b.querySelector('span').textContent = p.text
            if (p.secondary != null) b.classList.toggle('secondary', !!p.secondary)
            if (p.disabled != null) b.disabled = !!p.disabled
          },
        }
        b.addEventListener('click', function () { if (o.onClick) o.onClick(); k.refresh() })
        api.set({ text: o.text, icon: o.icon || null, secondary: !!o.secondary })
        return api
      },

      /** A step's question and its answers: { ask, answers: [text], onPick(i) }. */
      answers: function (o) {
        var parent = o.parent || ensureDock()
        var ask = o.ask ? h('div', 'k-ask', parent, o.ask) : null
        var grid = h('div', 'k-answers', parent)
        var buttons = o.answers.map(function (text, i) {
          var b = h('button', 'k-answer', grid)
          b.type = 'button'
          b.innerHTML = ICONS.check.replace('<svg', '<svg class="ok"') + ICONS.cross.replace('<svg', '<svg class="no"') + '<span></span>'
          b.querySelector('span').textContent = text
          b.addEventListener('click', function () { if (o.onPick) o.onPick(i); k.refresh() })
          return b
        })
        return {
          /** states[i]: null, 'picked', 'right', 'wrong' or 'off'. */
          set: function (states) {
            buttons.forEach(function (b, i) {
              var s = states[i] || ''
              b.className = 'k-answer' + (s ? ' ' + s : '')
              b.disabled = s === 'off'
              b.setAttribute('aria-pressed', s === 'picked' || s === 'right' || s === 'wrong' ? 'true' : 'false')
            })
          },
          ask: function (text) { if (ask) ask.textContent = text },
        }
      },

      /** Where a verdict appears: show({ ok, title, big (HTML), why (HTML), action: { text, secondary, onClick } }). */
      verdict: function (parent) {
        var box = h('div', 'k-verdict', parent || ensureDock())
        box.hidden = true
        box.setAttribute('aria-live', 'polite')
        return {
          show: function (v) {
            box.hidden = false
            box.className = 'k-verdict' + (v.ok ? '' : ' no')
            box.innerHTML = ''
            h('div', 'title', box, v.title)
            if (v.big) h('div', 'big', box).innerHTML = v.big
            if (v.why) h('p', 'why k-read', box).innerHTML = v.why
            if (v.action) k.action({ parent: box, text: v.action.text, secondary: v.action.secondary, onClick: v.action.onClick })
          },
          note: function (text) {
            box.hidden = false
            box.className = 'k-note'
            box.textContent = text
          },
          clear: function () { box.hidden = true; box.innerHTML = '' },
        }
      },

      /**
       * A table whose rows the student taps: { note, head: [text], rows: [[cell]], onPick(i) }.
       * A cell given as { text, hidden: true } shows ؟ until revealed.
       */
      table: function (o) {
        var box = h('div', 'k-table-box', o.parent || ensureDock())
        if (o.note) h('div', 'note', box, o.note)
        var t = h('table', 'k-table', box)
        var tr = h('tr', null, h('thead', null, t))
        o.head.forEach(function (c) { h('th', null, tr, c) })
        var tb = h('tbody', null, t)
        var rows = o.rows.map(function (row, i) {
          var r = h('tr', null, tb)
          var cells = row.map(function (c) {
            var td = h('td', null, r)
            td.dataset.text = typeof c === 'object' ? c.text : c
            td.dataset.hide = typeof c === 'object' && c.hidden ? '1' : ''
            return td
          })
          r.addEventListener('click', function () { if (o.onPick) o.onPick(i); k.refresh() })
          return { el: r, cells: cells }
        })
        var api = {
          /** now: the lit row; seen(i): whether its hidden cells show. */
          set: function (now, seen) {
            rows.forEach(function (r, i) {
              r.el.classList.toggle('now', i === now)
              r.cells.forEach(function (td) {
                var hide = td.dataset.hide && !(seen && seen(i))
                td.textContent = hide ? '؟' : td.dataset.text
                td.classList.toggle('hidden', !!hide)
              })
            })
          },
        }
        api.set(-1, null)
        return api
      },

      /**
       * The one-time hint: ink on paper, pointing at a spot in the scene (px from its
       * top-left). Shown on the widget's first open only; gone at the first touch.
       */
      hint: function (text, at) {
        var key = 'basheer.hint.' + widgetName()
        try { if (localStorage.getItem(key)) return } catch (e) { /* no storage: show it */ }
        var tip = h('div', 'k-hint', stage)
        h('span', 'tip', tip)
        h('span', 'text', tip, text)
        var tries = 0
        function place() {
          var p = typeof at === 'function' ? at() : at
          // The scene may not be drawn yet: look again on the next frames.
          if (!p) { if (tries++ < 30) requestAnimationFrame(place); return }
          var w = tip.offsetWidth, sw = stage.clientWidth
          tip.style.left = Math.max(8, Math.min(sw - w - 8, p.x - w / 2)) + 'px'
          // An SVG element has no offsetTop: measure the scene against the stage.
          var sceneTop = scene.getBoundingClientRect().top - stage.getBoundingClientRect().top
          tip.style.top = (p.y + sceneTop + 6) + 'px'
          tip.querySelector('.tip').style.marginLeft = (2 * (p.x - (parseFloat(tip.style.left) + w / 2))) + 'px'
        }
        requestAnimationFrame(place)
        window.addEventListener('resize', place)
        function gone() {
          tip.classList.add('gone')
          setTimeout(function () { tip.remove() }, 260)
          try { localStorage.setItem(key, '1') } catch (e) { /* fine */ }
          document.removeEventListener('pointerdown', gone, true)
        }
        document.addEventListener('pointerdown', gone, true)
      },

      // ── Time ──

      /** fn after ms; cleared by stopAll (and so by "من البداية"). */
      after: function (ms, fn) { var t = setTimeout(fn, ms); timers.push(t); return t },
      /**
       * A run: step(t, dt) every frame, t in seconds since it began, until it returns
       * false. Pauses while the app is in the background or the page is hidden.
       */
      loop: function (step) {
        var l = { raf: 0, t: 0, last: null, on: true }
        function frame(now) {
          if (!l.on) return
          if (l.last != null) l.t += Math.min(0.1, (now - l.last) / 1000)
          var dt = l.last == null ? 0 : Math.min(0.1, (now - l.last) / 1000)
          l.last = now
          if (step(l.t, dt) === false) { l.on = false; return }
          l.raf = requestAnimationFrame(frame)
        }
        l.resume = function () { if (l.on) { l.last = null; l.raf = requestAnimationFrame(frame) } }
        l.pause = function () { cancelAnimationFrame(l.raf) }
        l.stop = function () { l.on = false; cancelAnimationFrame(l.raf) }
        loops.push(l)
        l.raf = requestAnimationFrame(frame)
        return l
      },
      stopAll: function () {
        timers.forEach(clearTimeout); timers = []
        loops.forEach(function (l) { l.stop() }); loops = []
      },

      // ── The challenge ──

      /**
       * The challenge, from params.goal: a name from [presets], true for the preset
       * "default", or a rule written in the lesson: { is: 'ratio', equals: 0.25,
       * within: 0.01 } (within is a share of equals), { is: 'named', atLeast: 3 }, or
       * { is: 'together' } for a yes/no value. [fallback] is used when params.goal is
       * missing (for older params such as goalRatio). Returns the rule, or null.
       */
      goal: function (presets, fallback) {
        var g = params.goal
        if (g === true) g = 'default'
        if (typeof g === 'string') g = presets && presets[g]
        if (!g || typeof g !== 'object') g = fallback || null
        k.rule = g
        return g
      },
      rule: null,
      /** Checks the widget's values against the rule; reaching it reports once. */
      meet: function (values) {
        var r = k.rule
        if (!r) return false
        var v = values[r.is]
        var ok
        if (r.equals != null) ok = typeof v === 'number' && Math.abs(v - r.equals) <= Math.abs(r.equals) * (r.within != null ? r.within : 0.01)
        else if (r.atLeast != null) ok = typeof v === 'number' && v >= r.atLeast
        else if (r.atMost != null) ok = typeof v === 'number' && v <= r.atMost
        else ok = !!v
        if (ok) reached()
        return ok
      },
      /** done of total, for a challenge with several parts ("١ من ٣" under the widget). */
      progress: progress,
      /** A step answered (a compound named, a carbon picked): counts toward the block's concept. */
      answered: answered,
      reached: reached,
    }

    // ── Scene marks ──
    k.svg = {
      el: svgEl,
      clear: function (n) { while (n.firstChild) n.removeChild(n.firstChild) },
      /** Text in the scene. o: size, weight, fill, anchor ('middle'), rtl. */
      text: function (parent, x, y, s, o) {
        o = o || {}
        var t = svgEl('text', {
          x: x, y: y, 'font-size': o.size || 13, 'font-weight': o.weight || 600, fill: o.fill || 'var(--ink)',
          'text-anchor': o.anchor || 'middle', direction: o.rtl === false ? null : 'rtl', 'dominant-baseline': o.baseline || null,
        }, parent)
        t.textContent = s
        return t
      },
      /** A formula such as CH3, its digits set as subscripts. */
      formula: function (parent, s, x, y, size, fill) {
        var t = svgEl('text', { x: x, y: y, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 600, fill: fill || 'var(--ink)', direction: 'ltr' }, parent)
        String(s).split(/(\d+)/).forEach(function (part, i) {
          if (!part) return
          var ts = svgEl('tspan', i % 2 ? { 'font-size': size * 0.68, dy: size * 0.28 } : { dy: i ? -size * 0.28 : 0 }, t)
          ts.textContent = part
        })
        return t
      },
      /** The first thing (filled) or the second (outlined), as a round body. */
      body: function (parent, cx, cy, r, role) {
        return role === 'second'
          ? svgEl('circle', { cx: cx, cy: cy, r: r - 1.5, fill: 'var(--paper)', stroke: 'var(--second)', 'stroke-width': 3 }, parent)
          : svgEl('circle', { cx: cx, cy: cy, r: r, fill: 'var(--first)' }, parent)
      },
      /** An arrow with an open head, from (x1, y1) to (x2, y2). o: color, width, label. */
      arrow: function (parent, x1, y1, x2, y2, o) {
        o = o || {}
        var g = svgEl('g', {}, parent), col = o.color || 'var(--ink)', wd = o.width || 2
        var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy)
        if (len < 2) return g
        var ux = dx / len, uy = dy / len, hl = Math.min(10, len * 0.45), hw = hl * 0.6
        svgEl('line', { x1: x1, y1: y1, x2: x2 - ux, y2: y2 - uy, stroke: col, 'stroke-width': wd, 'stroke-linecap': 'round' }, g)
        svgEl('path', {
          d: 'M' + (x2 - ux * hl - uy * hw) + ' ' + (y2 - uy * hl + ux * hw) + ' L' + x2 + ' ' + y2 + ' L' + (x2 - ux * hl + uy * hw) + ' ' + (y2 - uy * hl - ux * hw),
          fill: 'none', stroke: col, 'stroke-width': wd, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        }, g)
        if (o.label) k.svg.text(g, (x1 + x2) / 2, Math.min(y1, y2) - 8, o.label, { fill: col })
        return g
      },
      /** A measure between two points on one line, end ticks, its label in a gap. */
      measure: function (parent, x1, x2, y, label) {
        var g = svgEl('g', {}, parent)
        svgEl('line', { x1: x1, y1: y, x2: x2, y2: y, stroke: 'var(--ink-2)', 'stroke-width': 1 }, g)
        svgEl('line', { x1: x1, y1: y - 8, x2: x1, y2: y + 8, stroke: 'var(--ink-2)', 'stroke-width': 1 }, g)
        svgEl('line', { x1: x2, y1: y - 8, x2: x2, y2: y + 8, stroke: 'var(--ink-2)', 'stroke-width': 1 }, g)
        if (label) {
          var w = label.length * 7.5 + 16
          svgEl('rect', { x: (x1 + x2) / 2 - w / 2, y: y - 12, width: w, height: 24, fill: 'var(--paper)' }, g)
          k.svg.text(g, (x1 + x2) / 2, y + 5, label, { fill: 'var(--ink-2)' })
        }
        return g
      },
      /** A wire along path d: grey when dead, blue with flowing current when live. */
      wire: function (parent, d, live) {
        svgEl('path', { d: d, class: 'k-wire' + (live ? ' live' : '') }, parent)
        svgEl('path', { d: d, class: 'k-flow' + (live ? ' live' : '') }, parent)
      },
      /**
       * A handle the student drags on the scene: a ringed dot with a 44 px reach.
       * onMove(x, y) gets scene coordinates; o.lock(x, y) → [x, y] constrains it
       * (to a line, a circle, a step). The drag survives the scene being redrawn.
       */
      handle: function (parent, x, y, onMove, o) {
        o = o || {}
        scene.style.touchAction = 'none'
        var g = svgEl('g', { class: 'k-tap k-handle', role: 'slider', tabindex: 0, 'aria-label': o.label || '' }, parent)
        svgEl('circle', { cx: x, cy: y, r: 22, fill: 'transparent' }, g)
        svgEl('circle', { cx: x, cy: y, r: o.r || 10, fill: o.fill || 'var(--surface)', stroke: o.color || 'var(--ink)', 'stroke-width': 2.5 }, g)
        g.addEventListener('pointerdown', function (e) {
          e.preventDefault()
          dragging = { onMove: onMove, lock: o.lock }
        })
        return g
      },

      /** Something to tap: a sunken disc at least 44 across. o: r, pressed. */
      disc: function (parent, cx, cy, onTap, o) {
        o = o || {}
        var g = svgEl('g', { class: 'k-tap', role: 'button', tabindex: 0 }, parent)
        svgEl('circle', { cx: cx, cy: cy, r: o.r || 24, fill: o.pressed ? 'var(--rule)' : 'var(--sunken)', stroke: o.pressed ? 'var(--ink)' : null, 'stroke-width': 2 }, g)
        if (o.label) g.setAttribute('aria-label', o.label)
        g.addEventListener('click', function () { onTap(); k.refresh() })
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); k.refresh() } })
        return g
      },
      /**
       * A graph in a box { x, y, w, h } over the ranges xr = [min, max], yr = [min, max].
       * The x axis grows to the left, as the page reads. Returns X(v), Y(v) and the
       * pieces to draw: grid, axes, curve(f), point(x, y), band(y), ticks, title.
       * Leave 40 px under the box: 16 for the x ticks, then a line for the title.
       */
      plot: function (parent, box, xr, yr) {
        var g = svgEl('g', {}, parent)
        var X = function (v) { return box.x + box.w - (v - xr[0]) / (xr[1] - xr[0]) * box.w }
        var Y = function (v) { return box.y + box.h - (v - yr[0]) / (yr[1] - yr[0]) * box.h }
        return {
          g: g, X: X, Y: Y,
          grid: function (nx, ny) {
            for (var i = 1; i < nx; i++) { var x = box.x + box.w * i / nx; svgEl('line', { x1: x, y1: box.y, x2: x, y2: box.y + box.h, stroke: 'var(--rule)', 'stroke-width': 1 }, g) }
            for (var j = 1; j < ny; j++) { var y = box.y + box.h * j / ny; svgEl('line', { x1: box.x, y1: y, x2: box.x + box.w, y2: y, stroke: 'var(--rule)', 'stroke-width': 1 }, g) }
          },
          axes: function () {
            svgEl('line', { x1: box.x, y1: box.y + box.h, x2: box.x + box.w, y2: box.y + box.h, stroke: 'var(--ink)', 'stroke-width': 1.5 }, g)
            svgEl('line', { x1: box.x + box.w, y1: box.y, x2: box.x + box.w, y2: box.y + box.h, stroke: 'var(--ink)', 'stroke-width': 1.5 }, g)
          },
          curve: function (f, n) {
            var pts = []
            n = n || 60
            for (var i = 0; i <= n; i++) { var v = xr[0] + (xr[1] - xr[0]) * i / n; pts.push(X(v).toFixed(1) + ',' + Y(f(v)).toFixed(1)) }
            return svgEl('polyline', { points: pts.join(' '), fill: 'none', stroke: 'var(--first)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, g)
          },
          point: function (x, y) {
            svgEl('line', { x1: X(x), y1: Y(y), x2: X(x), y2: box.y + box.h, stroke: 'var(--first)', 'stroke-width': 1, 'stroke-dasharray': '3 3' }, g)
            return svgEl('circle', { cx: X(x), cy: Y(y), r: 7, fill: 'var(--first)', stroke: 'var(--paper)', 'stroke-width': 2 }, g)
          },
          band: function (y, label) {
            svgEl('rect', { x: box.x, y: Y(y) - 12, width: box.w, height: 24, fill: 'var(--accent-tint)' }, g)
            svgEl('line', { x1: box.x, y1: Y(y), x2: box.x + box.w, y2: Y(y), stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-dasharray': '5 5' }, g)
            if (label) k.svg.text(g, box.x + box.w + 6, Y(y) + 4, label, { size: 12, weight: 700, fill: 'var(--accent-text)', anchor: 'start', rtl: false })
          },
          tick: function (axis, v, label) {
            if (axis === 'x') k.svg.text(g, X(v), box.y + box.h + 16, label, { size: 12, weight: 400, fill: 'var(--ink-2)' })
            else k.svg.text(g, box.x + box.w + 6, Y(v) + 4, label, { size: 12, weight: 400, fill: 'var(--ink-2)', anchor: 'start', rtl: false })
          },
          /** The x axis's name, on its own line under the ticks, from where the axis starts. */
          title: function (label) {
            k.svg.text(g, box.x + box.w, box.y + box.h + 34, label, { size: 12, weight: 400, fill: 'var(--ink-2)', anchor: 'start' })
          },
        }
      },
    }

    // Every control or tap on the scene counts as one interaction.
    document.addEventListener('pointerup', function (e) { if (e.target.closest && e.target.closest('button, input, .k-tap, tr')) count('interactions') }, true)

    // Drags: the scene listens, so a handle redrawn mid-drag keeps following the finger.
    var dragging = null
    function scenePoint(e) {
      var m = scene.getScreenCTM()
      if (!m) return null
      var p = scene.createSVGPoint()
      p.x = e.clientX; p.y = e.clientY
      return p.matrixTransform(m.inverse())
    }
    window.addEventListener('pointermove', function (e) {
      if (!dragging) return
      var p = scenePoint(e)
      if (!p) return
      var xy = dragging.lock ? dragging.lock(p.x, p.y) : [p.x, p.y]
      dragging.onMove(xy[0], xy[1])
      k.refresh()
    })
    var endDrag = function () { dragging = null }
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)

    // Redraw on a new size; stop running while hidden.
    window.addEventListener('resize', function () { k.refresh() })
    document.addEventListener('visibilitychange', function () {
      document.documentElement.classList.toggle('paused', document.hidden)
      loops.forEach(function (l) { if (document.hidden) l.pause(); else l.resume() })
    })
    return k
  }

  window.basheer = {
    /** A widget registers its setup; the app (or the browser preview) starts it. */
    widget: function (fn) { setup = fn },
    start: start,
    reached: reached,
    digits: digits,
    num: num,
  }

  // Opened with no app around it: start on its own, with params from the address.
  window.addEventListener('load', function () {
    if (window.BasheerHost) return
    var params = {}
    try { if (location.hash.length > 1) params = JSON.parse(decodeURIComponent(location.hash.slice(1))) } catch (e) { params = {} }
    var dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches && !params.light
    setTimeout(function () { start({ params: params, dark: !!(params.dark || dark) }) }, 0)
  })
})()
