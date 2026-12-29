const assert = require('node:assert/strict');
const sample = 'map-01';

async function run(target) {
  assert.equal(target, sample);
  const { shareView } = require('../../dist/modules/careermap/careermap.share');
  const view = shareView({
    id: 'private-world', shareId: 'public-map', rootId: 'root', currentId: 'root',
    messages: ['private-dialogue'], brief: { title: 'Path', facts: ['private-fact'] },
    nodes: { root: { id: 'root', children: ['hidden'], pos: { x: 1, y: 2 }, reaction: 'private-choice' },
      hidden: { id: 'hidden', children: [], title: 'private-branch' } }
  });
  assert.doesNotMatch(JSON.stringify(view), /private-|hidden/);
  return { id: view.id, readonly: view.readonly, nodes: Object.keys(view.nodes).length, children: view.nodes.root.children.length };
}

module.exports = { run, sample };
