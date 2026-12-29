const assert = require('node:assert/strict');
const {TraceService} = require('@fsiaonma/elpis/nest');
const { CareermapService: Service } = require('../dist/modules/careermap/careermap.service');

async function check() {
  let reads = 0;
  const sample = {runId:'deadbeef', steps:[]};
  const service = Object.create(Service.prototype);
  service.moduleRef = {get(type) {
    assert.equal(type,TraceService);
    return {load(id) {
      reads++;
      assert.equal(id,sample.runId);
      return sample;
    }};
  }};
  const load = id => service.loadTrace(id);
  assert.equal(await load('../invalid'),null);
  assert.equal(reads,0);
  assert.deepEqual(await load(sample.runId),sample);
  assert.equal(reads,1);
  console.log('public TraceService lookup + rejected read OK');
}
check().catch(error=>{ console.error(error); process.exitCode=1; });
