const assert = require('node:assert/strict');
const { run, sample } = require('./sample.cjs');

// Independent acceptance criteria. The runtime never reads these to produce its answer.
const expected = {
  "id": "public-map",
  "readonly": true,
  "nodes": 1,
  "children": 0
};

if (require.main === module) {
  run(sample).then(actual => {
    assert.deepEqual(actual, expected);
    console.log('careermap.share business checks passed');
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { expected };
