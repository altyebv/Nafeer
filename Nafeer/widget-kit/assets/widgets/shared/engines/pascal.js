// Engine: Pascal tracer. Runs the small Pascal the computer book teaches (assignment,
// writeln, if/else, for, while, repeat/until, begin/end, integer and real arithmetic,
// div, mod, and, or, not) and records a frame before each statement: the line, every
// variable, and the output so far. The widget then steps through the frames.
//   var run = engines.pascal.trace(source, { inputs: [5, 3] })  → { frames, error }
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}
  var KW = ['program', 'var', 'begin', 'end', 'if', 'then', 'else', 'for', 'to', 'downto', 'do', 'while', 'repeat', 'until', 'div', 'mod', 'and', 'or', 'not', 'writeln', 'write', 'readln', 'read', 'true', 'false', 'integer', 'real', 'boolean', 'string', 'char']

  function lex(src) {
    var toks = [], line = 0, i = 0
    while (i < src.length) {
      var c = src[i]
      if (c === '\n') { line++; i++; continue }
      if (/\s/.test(c)) { i++; continue }
      if (c === '{') { while (i < src.length && src[i] !== '}') { if (src[i] === '\n') line++; i++ } i++; continue }
      var m
      var rest = src.slice(i)
      if ((m = /^\d+(\.\d+)?/.exec(rest))) toks.push({ t: 'num', v: parseFloat(m[0]), line: line })
      else if ((m = /^'([^']*)'/.exec(rest))) toks.push({ t: 'str', v: m[1], line: line })
      else if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest))) { var w = m[0].toLowerCase(); toks.push(KW.indexOf(w) >= 0 ? { t: w, line: line } : { t: 'id', v: w, line: line }) }
      else if ((m = /^(:=|<=|>=|<>|[-+*/=<>();,:.])/.exec(rest))) toks.push({ t: m[0], line: line })
      else throw new Error('رمز غير معروف في السطر ' + (line + 1))
      i += m[0].length
    }
    toks.push({ t: 'eof', line: line })
    return toks
  }

  function parse(toks) {
    var p = 0
    var peek = function () { return toks[p] }, next = function () { return toks[p++] }
    var eat = function (t) { if (toks[p].t !== t) throw new Error('توقعنا ' + t + ' في السطر ' + (toks[p].line + 1)); return toks[p++] }
    var accept = function (t) { if (toks[p].t === t) { p++; return true } return false }

    function program() {
      if (accept('program')) { eat('id'); eat(';') }
      if (accept('var')) {
        while (peek().t === 'id') { while (peek().t !== ';') next(); eat(';') }
      }
      var body = block()
      accept('.')
      return body
    }
    function block() { eat('begin'); var list = []; while (peek().t !== 'end') { list.push(statement()); if (!accept(';')) break } eat('end'); return { k: 'block', list: list } }
    function statement() {
      var t = peek(), line = t.line
      if (t.t === 'begin') return block()
      if (t.t === 'if') { next(); var c = expr(); eat('then'); var a = statement(), b = null; if (accept('else')) b = statement(); return { k: 'if', c: c, a: a, b: b, line: line } }
      if (t.t === 'for') { next(); var v = eat('id').v; eat(':='); var from = expr(), down = peek().t === 'downto'; next(); var to = expr(); eat('do'); return { k: 'for', v: v, from: from, to: to, down: down, body: statement(), line: line } }
      if (t.t === 'while') { next(); var wc = expr(); eat('do'); return { k: 'while', c: wc, body: statement(), line: line } }
      if (t.t === 'repeat') { next(); var list = []; while (peek().t !== 'until') { list.push(statement()); accept(';') } eat('until'); return { k: 'repeat', list: list, c: expr(), line: line } }
      if (t.t === 'writeln' || t.t === 'write') { next(); var args = []; if (accept('(')) { if (peek().t !== ')') { args.push(arg()); while (accept(',')) args.push(arg()) } eat(')') } return { k: 'write', nl: t.t === 'writeln', args: args, line: line } }
      if (t.t === 'readln' || t.t === 'read') { next(); var ids = []; if (accept('(')) { ids.push(eat('id').v); while (accept(',')) ids.push(eat('id').v); eat(')') } return { k: 'read', ids: ids, line: line } }
      if (t.t === 'id') { var name = next().v; eat(':='); return { k: 'set', v: name, e: expr(), line: line } }
      return { k: 'empty', line: line }
    }
    function arg() { var e = expr(), w = null, d = null; if (accept(':')) { w = expr(); if (accept(':')) d = expr() } return { e: e, w: w, d: d } }
    function expr() { var a = simple(); var t = peek().t; if (['=', '<>', '<', '>', '<=', '>='].indexOf(t) >= 0) { next(); return { k: 'bin', op: t, a: a, b: simple() } } return a }
    function simple() { var a = term(); while (['+', '-', 'or'].indexOf(peek().t) >= 0) { var op = next().t; a = { k: 'bin', op: op, a: a, b: term() } } return a }
    function term() { var a = factor(); while (['*', '/', 'div', 'mod', 'and'].indexOf(peek().t) >= 0) { var op = next().t; a = { k: 'bin', op: op, a: a, b: factor() } } return a }
    function factor() {
      var t = next()
      if (t.t === 'num') return { k: 'lit', v: t.v }
      if (t.t === 'str') return { k: 'lit', v: t.v }
      if (t.t === 'true' || t.t === 'false') return { k: 'lit', v: t.t === 'true' }
      if (t.t === 'id') return { k: 'var', v: t.v }
      if (t.t === '(') { var e = expr(); eat(')'); return e }
      if (t.t === '-') return { k: 'neg', e: factor() }
      if (t.t === 'not') return { k: 'not', e: factor() }
      throw new Error('تعبير ناقص في السطر ' + (t.line + 1))
    }
    return program()
  }

  function trace(src, opts) {
    opts = opts || {}
    var frames = [], vars = {}, out = '', inputs = (opts.inputs || []).slice(), limit = opts.limit || 400
    var snap = function (line) {
      if (frames.length >= limit) throw new Error('البرنامج طويل أكثر من اللازم، أو فيه حلقة ما بتنتهي')
      frames.push({ line: line, vars: Object.assign({}, vars), out: out })
    }
    function ev(e) {
      switch (e.k) {
        case 'lit': return e.v
        case 'var': if (!(e.v in vars)) throw new Error('المتغير ' + e.v + ' ما عنده قيمة'); return vars[e.v]
        case 'neg': return -ev(e.e)
        case 'not': return !ev(e.e)
        case 'bin':
          var a = ev(e.a), b = ev(e.b)
          switch (e.op) {
            case '+': return a + b; case '-': return a - b; case '*': return a * b
            case '/': if (b === 0) throw new Error('قسمة على صفر'); return a / b
            case 'div': if (b === 0) throw new Error('قسمة على صفر'); return Math.trunc(a / b)
            case 'mod': return a % b
            case 'and': return a && b; case 'or': return a || b
            case '=': return a === b; case '<>': return a !== b; case '<': return a < b
            case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b
          }
      }
    }
    function fmt(v, w, d) {
      var s = typeof v === 'number' && d != null ? v.toFixed(ev(d)) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v)
      if (w != null) while (s.length < ev(w)) s = ' ' + s
      return s
    }
    function run(s) {
      switch (s.k) {
        case 'block': s.list.forEach(run); return
        case 'set': snap(s.line); vars[s.v] = ev(s.e); return
        case 'write': snap(s.line); out += s.args.map(function (a) { return fmt(ev(a.e), a.w, a.d) }).join('') + (s.nl ? '\n' : ''); return
        case 'read': snap(s.line); s.ids.forEach(function (id) { vars[id] = inputs.length ? inputs.shift() : 0 }); return
        case 'if': snap(s.line); if (ev(s.c)) run(s.a); else if (s.b) run(s.b); return
        case 'for':
          snap(s.line)
          var from = ev(s.from), to = ev(s.to)
          for (var i = from; s.down ? i >= to : i <= to; i += s.down ? -1 : 1) { vars[s.v] = i; snap(s.line); run(s.body) }
          return
        case 'while': snap(s.line); while (ev(s.c)) { run(s.body); snap(s.line) } return
        case 'repeat': do { s.list.forEach(run); snap(s.line) } while (!ev(s.c)); return
      }
    }
    try {
      run(parse(lex(src)))
      frames.push({ line: -1, vars: Object.assign({}, vars), out: out, end: true })
      return { frames: frames }
    } catch (err) {
      frames.push({ line: -1, vars: Object.assign({}, vars), out: out, end: true })
      return { frames: frames, error: err.message }
    }
  }

  engines.pascal = { trace: trace }
})()
