const assert = require('node:assert/strict');
require('./course_assets/robot-motion/gcode.js');
const {compile} = globalThis.MotionCode;
const sample = compile('G21 G90\nG00 X20 Y40\nG91\ng1z10f600 ; lift\nX-5\nG90 G1 Y0');
assert.deepEqual(sample.map(s => s.to), [[20,40,20],[20,40,30],[15,40,30],[15,0,30]]);
assert.equal(sample[1].duration, 1000);
assert.equal(sample[2].duration, 500);
assert.equal(sample[1].line, 4);
for (const code of ['G2 X20', 'G1 X121', 'G91 G0 Z-21', 'G1 X0 X5', 'G1 X1 F0', 'G90 G91 X1', 'G0 Xbad']) {
  assert.throws(() => compile(code), /第 1 行/);
}
console.log('Motion code coordinates, feed, modal commands and diagnostics passed');
