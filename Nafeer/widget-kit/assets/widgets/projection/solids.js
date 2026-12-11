// The solids the projection widget knows by name. A lesson names one
// ({"solid":"step"}) or gives its own pieces ({"pieces":[…]}), as ortho.js reads them:
// a box is [x0,y0,z0,x1,y1,z1]; a prism is {axis, poly, from, to}.
// x is the length, y the depth (away from the front), z the height; millimetres.
// Every corner sits on a 10 mm grid unless noted, so the views can be drawn on one.
(function (root) {
  'use strict'
  var SOLIDS = {
    // A block with one step: the first solid of the lesson.
    step: [[0, 0, 0, 60, 40, 20], [0, 20, 20, 60, 40, 40]],
    // The same front and top as step, but the riser leans: a slope instead of a step.
    'step-slope': [[0, 0, 0, 60, 40, 20], { axis: 'x', poly: [[0, 20], [40, 20], [40, 40], [20, 40]], from: 0, to: 60 }],
    // The same front as step; the riser stands further back.
    'step-deep': [[0, 0, 0, 60, 40, 20], [0, 10, 20, 60, 40, 40]],
    // The same front as step; the upper block is narrower from above.
    'step-narrow': [[0, 0, 0, 60, 40, 20], [0, 20, 20, 60, 30, 40]],
    // Stairs with a stepped back wall (5 mm grid), after the book's first example.
    stairs: [[0, 0, 0, 70, 40, 15], [0, 25, 15, 45, 40, 45], [45, 25, 15, 70, 40, 35], [0, 0, 15, 25, 25, 30]],
    // A tall block with a slope falling to the right: an inclined face.
    wedge: [[0, 0, 0, 60, 40, 20], [0, 0, 20, 20, 40, 50], { axis: 'y', poly: [[20, 20], [60, 20], [20, 50]], from: 0, to: 40 }],
    // A base, a back wall and a cap: after the book's fourth example.
    tee: [[0, 0, 0, 50, 40, 10], [0, 30, 10, 50, 40, 40], [10, 30, 40, 40, 40, 50]],
    // A block with a slot cut from the back: hidden from the front.
    groove: [[0, 0, 0, 60, 20, 40], [0, 20, 0, 20, 40, 40], [40, 20, 0, 60, 40, 40], [20, 20, 0, 40, 40, 10]],
    // A block with its top front corner taken out: after the book's example (1-6).
    corner: [[0, 0, 0, 50, 40, 30], [0, 0, 30, 30, 40, 50], [30, 20, 30, 50, 40, 50]],
    // A ramp: the side profile has a slope, pushed along the length.
    ramp: [{ axis: 'x', poly: [[0, 0], [40, 0], [40, 40], [30, 40], [10, 20], [0, 20]], from: 0, to: 50 }],
    // A plain block, and a block with a channel under it (5 mm grid).
    block: [[0, 0, 0, 60, 40, 30]],
    channel: [{ axis: 'y', poly: [[0, 0], [15, 0], [15, 15], [35, 15], [35, 0], [50, 0], [50, 30], [0, 30]], from: 0, to: 40 }],
    // Curved and pointed solids (ortho.js: round and tapered pieces). Their outlines
    // do not sit on the 10 mm grid, so they suit explore, place and choose, not derive.
    cylinder: [{ cylinder: { axis: 'z', at: [20, 20], r: 20, from: 0, to: 50 } }],
    'cylinder-lying': [{ cylinder: { axis: 'x', at: [20, 20], r: 20, from: 0, to: 60 } }],
    cone: [{ cone: { axis: 'z', at: [20, 20], r: 20, from: 0, to: 50 } }],
    'hex-prism': [{ prism: { axis: 'z', at: [20, 20], r: 20, n: 6, from: 0, to: 40 } }],
    'hex-pyramid': [{ pyramid: { axis: 'z', at: [20, 20], r: 20, n: 6, from: 0, to: 50 } }],
    // A block with a round boss on top: a curved face meeting flat ones.
    boss: [[0, 0, 0, 60, 40, 15], { cylinder: { axis: 'z', at: [30, 20], r: 12, from: 15, to: 40 } }],
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = SOLIDS
  else root.SOLIDS = SOLIDS
})(this)
