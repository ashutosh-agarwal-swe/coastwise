// The simulation as the tests use it: everything the page gets, and the inner parts sim.js sets aside for tests, on one
// object. Every map size is opened, so Sim.sized(n) hands back the same.
'use strict';
const Sim = require('../../sim.js');
for (const n of [100, 160, 220]) {
  const S = Sim.sized(n);
  Object.assign(S, S.forTests);
}
module.exports = Sim;
