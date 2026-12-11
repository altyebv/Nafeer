// Engine: algorithm stepper. An algorithm is run once ahead of time into a list of
// frames (which code line, which cells are compared, the variables); the widget then
// steps through the frames forwards and backwards, so nothing is computed while the
// student watches. Searches, sorts and binary arithmetic are recorders written here.
(function () {
  'use strict'
  var engines = window.engines = window.engines || {}

  function frame(line, arr, o) { return Object.assign({ line: line, arr: arr.slice(), look: [], done: [], vars: {}, note: '' }, o || {}) }

  engines.algo = {
    sequential: {
      code: ['for i := 1 to n do', '  if a[i] = x then', '    found at i; stop', 'not found'],
      run: function (arr, x) {
        var f = []
        for (var i = 0; i < arr.length; i++) {
          f.push(frame(0, arr, { vars: { i: i + 1 }, ptr: { i: i } }))
          f.push(frame(1, arr, { vars: { i: i + 1 }, look: [i], ptr: { i: i }, compare: true }))
          if (arr[i] === x) { f.push(frame(2, arr, { vars: { i: i + 1 }, done: [i], ptr: { i: i }, found: i })); return f }
        }
        f.push(frame(3, arr, { found: -1 }))
        return f
      },
    },
    binary: {
      code: ['low := 1; high := n', 'while low <= high do', '  mid := (low + high) div 2', '  if a[mid] = x then found', '  else if a[mid] < x then low := mid + 1', '  else high := mid - 1'],
      run: function (arr, x) {
        var f = [], lo = 0, hi = arr.length - 1
        f.push(frame(0, arr, { ptr: { low: lo, high: hi }, vars: { low: lo + 1, high: hi + 1 } }))
        while (lo <= hi) {
          var mid = (lo + hi) >> 1, out = []
          for (var o = 0; o < arr.length; o++) if (o < lo || o > hi) out.push(o)
          f.push(frame(2, arr, { ptr: { low: lo, high: hi, mid: mid }, vars: { low: lo + 1, high: hi + 1, mid: mid + 1 }, out: out }))
          f.push(frame(3, arr, { ptr: { low: lo, high: hi, mid: mid }, look: [mid], compare: true, out: out, vars: { mid: mid + 1 } }))
          if (arr[mid] === x) { f.push(frame(3, arr, { ptr: { mid: mid }, done: [mid], found: mid, out: out })); return f }
          if (arr[mid] < x) { lo = mid + 1; f.push(frame(4, arr, { ptr: { low: lo, high: hi }, vars: { low: lo + 1 }, out: out })) }
          else { hi = mid - 1; f.push(frame(5, arr, { ptr: { low: lo, high: hi }, vars: { high: hi + 1 }, out: out })) }
        }
        f.push(frame(1, arr, { found: -1 }))
        return f
      },
    },
    bubble: {
      code: ['for i := 1 to n - 1 do', '  for j := 1 to n - i do', '    if a[j] > a[j+1] then', '      swap(a[j], a[j+1])'],
      run: function (arr) {
        var a = arr.slice(), f = [], n = a.length, sorted = []
        for (var i = 0; i < n - 1; i++) {
          for (var j = 0; j < n - 1 - i; j++) {
            f.push(frame(2, a, { look: [j, j + 1], compare: true, done: sorted.slice(), vars: { i: i + 1, j: j + 1 } }))
            if (a[j] > a[j + 1]) { var t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; f.push(frame(3, a, { look: [j, j + 1], swapped: true, done: sorted.slice(), vars: { i: i + 1, j: j + 1 } })) }
          }
          sorted.push(n - 1 - i)
        }
        sorted.push(0)
        f.push(frame(-1, a, { done: sorted }))
        return f
      },
    },
    /** Decimal to binary by repeated division: frames of (number, remainder). */
    toBinary: function (n) {
      var f = [], bits = []
      while (n > 0) { bits.unshift(n % 2); f.push({ n: n, q: Math.floor(n / 2), r: n % 2, bits: bits.slice() }); n = Math.floor(n / 2) }
      return f
    },
  }
})()
