/**
 * 世界规则的断言测试，不调用模型。
 * 覆盖：选择与情境的结构、状态与时间累计、五条规则、露面与上限、作废旧内容、增量布局、校验规则、画像统计、只读视图。
 *
 * 用法：npm run test:world
 */
const assert = require('assert');
const path = require('path');

const dist = (p) => require(path.resolve(__dirname, '../dist', p));
const types = dist('contracts/careermap.types.js');
const W = dist('modules/careermap/careermap.world.js');
const L = dist('modules/careermap/careermap.layout.js');
const V = dist('modules/careermap/careermap.validate.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  通过  ${name}`);
  } catch (err) {
    console.error(`  失败  ${name}\n        ${err.message}`);
    process.exitCode = 1;
  }
}

const brief = {
  title: '两个 offer 怎么选',
  question: '大厂和创业公司选哪个',
  start: '后端 5 年 · 深圳',
  facts: ['后端 5 年', '大厂 offer 薪资涨两成', '创业公司 30 人', '现在月薪 30k'],
  cares: '怕干得没意思',
  assumptions: [],
};

function freshWorld() {
  const world = W.newWorld();
  const root = W.createRoot(world, { ...brief });
  return { world, root };
}

const R = dist('modules/careermap/careermap.rules.js');
const cdraft = (title, over = {}) => ({
  title, summary: '到了这里的处境', category: '公司', look: 'office', fromUser: false, end: false,
  insight: '两年后想回头，原来的位置已经有人了', label: '接受这个安排', gain: ['得到一样东西'], giveUp: ['放弃一样东西'],
  stance: 'on', ...over,
});
const facet = (dim, change, topic = '某件事') => ({ topic, text: '一句话', dim, change });
const sdraft = (title, facets, over = {}) => ({
  title, category: '日子', moment: '晚上十点，你还在回消息', cond: '如果公司拿到下一轮', duration: 'one', place: 'night',
  facets, cause: 'path', crosses: [], ...over,
});
/** 起点 → 一个选择 → 若干情境，小人已走到选择，情境已露面 */
function v3World(sceneFacets, brief3 = {}) {
  const world = W.newWorld();
  const root = W.createRoot(world, { ...brief, ...brief3 });
  const [c] = W.addChoices(world, root.id, [cdraft('选择 A'), cdraft('选择 B')]);
  root.status = 'expanded';
  W.reveal(world, root.id);
  W.moveTo(world, c.id);
  const scenes = W.addScenes(world, c.id, sceneFacets.map((f, i) => sdraft(`情境 ${i}`, f)));
  c.status = 'expanded';
  W.reveal(world, c.id);
  return { world, root, c, scenes };
}
const UP_DOWN = [facet('growth', 1), facet('life', -1)];

/** 给 node 加 n 个子节点（不露面） */
function addKids(world, node, n) {
  const base = node.children.length;
  return node.kind === 'choice'
    ? W.addScenes(world, node.id, Array.from({ length: n }, (_, i) => sdraft(`${node.id}-${base + i}`, UP_DOWN)))
    : W.addChoices(world, node.id, Array.from({ length: n }, (_, i) => cdraft(`${node.id}-${base + i}`)));
}
/** 模拟“生成并走到”：给 node 加 n 个子节点并让它们露面（情境要先表态） */
function grow(world, node, n) {
  const added = addKids(world, node, n);
  node.status = 'expanded';
  if (node.kind === 'scene' && !node.reaction) node.reaction = { verdict: 'ok', at: 'x' };
  W.reveal(world, node.id);
  return added;
}

console.log('露面、上限与作废');
test('预先生成的节点没有位置，走到父节点才露面', () => {
  const { world, root } = freshWorld();
  const [a] = grow(world, root, 3);
  assert.ok(a.pos, '起点的子节点应当直接露面');
  const kids = addKids(world, a, 2);
  a.status = 'expanded';
  assert.ok(kids.every((k) => !k.pos), '没走到的节点，子节点不露面');
  assert.throws(() => W.moveTo(world, kids[0].id), /还没有露面/);
  W.moveTo(world, a.id);
  assert.ok(kids.every((k) => k.pos));
});
test(`露面的节点到 ${types.WORLD_LIMITS.maxNodes} 个之后，新走到的节点到头并说明原因`, () => {
  const { world, root } = freshWorld();
  let frontier = [root];
  while (W.shownCount(world) + 4 <= types.WORLD_LIMITS.maxNodes) {
    const node = frontier.shift();
    if (node.round >= 5) continue;
    node.visited = true;
    frontier.push(...grow(world, node, node.kind === 'choice' ? 3 : 4));
  }
  const node = frontier.find((n) => n.round < 5 && n.kind === 'choice');
  addKids(world, node, 3);
  addKids(world, node, 3);
  node.status = 'expanded';
  W.moveTo(world, node.id);
  assert.strictEqual(node.status, 'end');
  assert.match(node.endReason, new RegExp(`${types.WORLD_LIMITS.maxNodes} 个节点`));
  assert.ok(W.shownCount(world) <= types.WORLD_LIMITS.maxNodes);
});
test('修正处境后：当前节点下没走过的路删掉，走过的线保留，没露面的全删', () => {
  const { world, root } = freshWorld();
  const [a, b, c] = grow(world, root, 3);
  W.moveTo(world, a.id);
  const [a1] = grow(world, a, 2);
  addKids(world, b, 2);
  b.status = 'expanded';
  W.moveTo(world, a1.id);
  W.moveTo(world, root.id);
  const removed = W.discardStale(world, root.id);
  assert.ok(world.nodes[a.id] && world.nodes[a1.id], '走过的线保留');
  assert.ok(!world.nodes[b.id] && !world.nodes[c.id], '起点下没走过的路删掉');
  assert.strictEqual(removed, 4);
  assert.strictEqual(root.status, 'expanded');
  assert.deepStrictEqual(root.children, [a.id]);
});

console.log('布局');
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function randomWorld(seed) {
  const rand = rng(seed);
  const { world, root } = freshWorld();
  const open = [root];
  while (open.length) {
    // 偏向沿着一条线往深处走，同时不时回头开别的支线，接近真实用法
    const i = rand() < 0.6 ? open.length - 1 : Math.floor(rand() * open.length);
    const [node] = open.splice(i, 1);
    const n = 2 + Math.floor(rand() * 3);
    if (W.shownCount(world) + n > types.WORLD_LIMITS.maxNodes) break;
    node.visited = true;
    const kids = grow(world, node, n);
    open.push(...kids.filter((k) => k.status !== 'end'));
  }
  return world;
}
function cross(o, a, b) {
  return (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
}
function segmentsCross(a, b, c, d) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}
function layoutProblems(world) {
  const shown = Object.values(world.nodes).filter((n) => n.pos);
  const problems = [];
  for (let i = 0; i < shown.length; i += 1) {
    for (let k = i + 1; k < shown.length; k += 1) {
      if (L.overlaps(shown[i].pos, shown[k].pos)) problems.push('建筑重叠');
    }
  }
  // 每条路拆成线段，记下它属于哪个父节点：同一个父节点的路共用一段主干，不算交叉
  const segs = [];
  for (const n of shown) {
    if (!n.parentId) continue;
    const path = L.roadPath(world.nodes[n.parentId].pos, n.pos);
    for (let i = 1; i < path.length; i += 1) segs.push({ a: path[i - 1], b: path[i], node: n });
  }
  for (let i = 0; i < segs.length; i += 1) {
    for (let k = i + 1; k < segs.length; k += 1) {
      if (segs[i].node.parentId === segs[k].node.parentId) continue;
      if (segmentsCross(segs[i].a, segs[i].b, segs[k].a, segs[k].b)) problems.push('两条路交叉');
    }
    for (const n of shown) {
      if (n === segs[i].node || n.id === segs[i].node.parentId) continue;
      if (L.distToSegment(n.pos, segs[i].a, segs[i].b) < L.LAYOUT.roadClear) problems.push('路压到建筑');
    }
  }
  return { problems, count: shown.length };
}
test('200 个随机长成的世界（情境点和建筑一样占位）：建筑不重叠，路不交叉，路不压建筑', () => {
  let total = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const { problems, count } = layoutProblems(randomWorld(seed));
    total += count;
    assert.strictEqual(problems.length, 0, `种子 ${seed}（${count} 个节点）：${[...new Set(problems)].slice(0, 3).join('；')}（共 ${problems.length} 处）`);
  }
  assert.ok(total / 200 > 70, `平均每个世界 ${total / 200} 个节点，应接近 ${types.WORLD_LIMITS.maxNodes}`);
  const zs = Object.values(randomWorld(1).nodes).map((n) => n.pos.z);
  console.log(`        （种子 1 的世界沿 z 方向占 ${((Math.max(...zs) - Math.min(...zs)) / L.LAYOUT.row + 1).toFixed(1)} 行）`);
});
test('每走一步前进一列：节点的 x 等于步数乘以列宽', () => {
  const world = randomWorld(7);
  for (const n of Object.values(world.nodes)) assert.strictEqual(n.pos.x, n.depth * L.LAYOUT.col);
});
test('展开一个节点后，已有建筑只在本列里挪动，不会换列；起点不动', () => {
  const { world, root } = freshWorld();
  const kids = grow(world, root, 3);
  const before = kids.map((k) => ({ ...k.pos }));
  W.moveTo(world, kids[0].id);
  grow(world, kids[0], 3);
  W.moveTo(world, kids[1].id);
  grow(world, kids[1], 3);
  kids.forEach((k, i) => assert.strictEqual(k.pos.x, before[i].x));
  assert.ok(kids[1].pos.z - kids[0].pos.z > before[1].z - before[0].z, '两棵子树挨着时，它们的根应该被推开');
  assert.deepStrictEqual(root.pos, { x: 0, z: 0 });
});
test('同一棵树每次排出来的位置相同', () => {
  const world = randomWorld(11);
  const before = JSON.stringify(Object.values(world.nodes).map((n) => n.pos));
  W.relayout(world);
  assert.strictEqual(JSON.stringify(Object.values(world.nodes).map((n) => n.pos)), before);
});
test('后来补加的路排在已有子节点的外侧', () => {
  const { world, root } = freshWorld();
  const kids = grow(world, root, 3);
  const [extra] = grow(world, root, 1);
  assert.ok(extra.pos.z > Math.max(...kids.map((k) => k.pos.z)));
});
test('沿一条线走 8 步、每步 3 个选择的世界，沿 z 方向不超过 8 行', () => {
  const { world, root } = freshWorld();
  let node = root;
  for (let i = 0; i < 8; i += 1) {
    node.visited = true;
    const kids = grow(world, node, 3);
    node = kids[i % 3];
  }
  const zs = Object.values(world.nodes).map((n) => n.pos.z);
  const rows = (Math.max(...zs) - Math.min(...zs)) / L.LAYOUT.row + 1;
  assert.ok(rows <= 8, `占了 ${rows.toFixed(1)} 行`);
});

console.log('校验');
const known = V.knownText(brief);
const cneed = { min: 2, max: 4, taken: [], first: false, mend: null, idea: false };
const cbody = (list) => ({ nodes: list.map((d) => ({
  title: d.title, summary: d.summary, category: d.category, look: d.look, fromUser: d.fromUser, insight: d.insight,
  choice: { label: d.label, gain: d.gain, giveUp: d.giveUp, stance: d.stance, ...(d.mend ? { mend: d.mend } : {}) },
})) });
const cok = () => cbody([cdraft('接着干'), cdraft('调整一下', { stance: 'adjust' })]);
const crejects = (input, pattern, n = cneed) => assert.throws(() => V.validateChoices(input, n, known), pattern);

test('选择：合格通过；数量、得失必填、外观枚举、重名被拒绝', () => {
  assert.strictEqual(V.validateChoices(cok(), cneed, known).nodes.length, 2);
  crejects(cbody([cdraft('只有一个')]), /2 到 4 条/);
  const bad = cok();
  bad.nodes[0].choice.giveUp = [];
  crejects(bad, /giveUp/);
  const look = cok();
  look.nodes[0].look = 'castle';
  crejects(look, /look 只能是/);
  crejects(cok(), /重名/, { ...cneed, taken: ['接着干'] });
});
test('选择：一批里要有接着走的也要有调整或调头的；第一批全部算接着走', () => {
  crejects(cbody([cdraft('甲'), cdraft('乙')]), /调整或调头/);
  crejects(cbody([cdraft('甲', { stance: 'adjust' }), cdraft('乙', { stance: 'turn' })]), /接着走/);
  const first = V.validateChoices(cbody([cdraft('甲'), cdraft('乙', { stance: 'turn' })]), { ...cneed, first: true }, known);
  assert.deepStrictEqual(first.nodes.map((n) => n.stance), ['on', 'on']);
  assert.doesNotThrow(() => V.validateChoices(cbody([cdraft('甲', { stance: 'turn' })]), { ...cneed, min: 1, idea: true }, known));
});
test('选择：吃紧时必须有一条修复该维度', () => {
  crejects(cok(), /choice\.mend/, { ...cneed, mend: 'body' });
  const withMend = cbody([cdraft('接着干'), cdraft('休整三个月', { stance: 'adjust', mend: 'body' })]);
  assert.doesNotThrow(() => V.validateChoices(withMend, { ...cneed, mend: 'body' }, known));
});
test('选择：没有时长和状态升降字段也能通过；用户没说过的金额、比例、概率被拒绝，说过的可以引用', () => {
  const money = cok();
  money.nodes[0].summary = '入职后月薪 45k，比现在高不少';
  crejects(money, /没有说过的金额/);
  const pct = cok();
  pct.nodes[0].choice.gain = ['薪资涨 30%'];
  crejects(pct, /没有说过的比例/);
  const prob = cok();
  prob.nodes[0].summary = '拿到下一轮的可能性很大';
  crejects(prob, /成功概率/);
  const told = cok();
  told.nodes[0].summary = '薪资涨两成，离开现在月薪 30k 的岗位';
  assert.doesNotThrow(() => V.validateChoices(told, cneed, known));
});
test('选择：没想到的事必须写；还缺什么写得不合格就丢掉，不报错；主动指出的一点允许时才收', () => {
  const none = cok();
  delete none.nodes[0].insight;
  crejects(none, /insight/);
  const input = cok();
  input.nodes[0].gap = ['带过团队', '月薪 80k 的经历', '还没定目标专业和院校层次'];
  assert.deepStrictEqual(V.validateChoices(input, cneed, known).nodes[0].gap, ['带过团队', '还没定目标']);
  const withNotice = { ...cok(), notice: '我注意到你连续两次在生活上说勉强，这是你想要的吗？' };
  assert.strictEqual(V.validateChoices(withNotice, cneed, known).notice, undefined);
  assert.strictEqual(V.validateChoices(withNotice, { ...cneed, notice: true }, known).notice, withNotice.notice);
});

const sneed = { min: 2, max: 3, taken: [], outside: null, idea: false, limitCount: 2 };
const sjson = (d) => ({ ...d, moment: d.moment, facets: d.facets });
const sbody = (list) => ({ scenes: list.map(sjson) });
const sa = (title, over = {}) => sdraft(title, [facet('income', 2), facet('life', -1, '在家的时间')], over);
const sb = (title, over = {}) => sdraft(title, [facet('income', -1), facet('growth', -1), facet('body', 1, '睡眠')], over);
const srejects = (input, pattern, n = sneed) => assert.throws(() => V.validateScenes(input, n, known), pattern);

test('情境：合格通过，序号越界的红线被忽略', () => {
  const out = V.validateScenes(sbody([sa('甲', { crosses: [1, 9] }), sb('乙')]), sneed, known);
  assert.strictEqual(out.scenes.length, 2);
  assert.deepStrictEqual(out.scenes[0].crosses, [1]);
});
test('情境：画面里要有“你”，条件要以“如果”开头', () => {
  srejects(sbody([sa('甲', { moment: '晚上十点，还在回消息' }), sb('乙')]), /“你”/);
  srejects(sbody([sa('甲', { cond: '公司拿到下一轮' }), sb('乙')]), /“如果”开头/);
});
test('情境：每个情境有升有降，至少一件落在生活、家庭、身体上', () => {
  srejects(sbody([sdraft('甲', [facet('income', 1), facet('life', 1)]), sb('乙')]), /变差/);
  srejects(sbody([sdraft('甲', [facet('income', -1), facet('life', -1)]), sb('乙')]), /变好/);
  srejects(sbody([sdraft('甲', [facet('income', 1), facet('growth', -1)]), sb('乙')]), /生活、家庭、身体/);
  srejects(sbody([sdraft('甲', [facet('income', 1)]), sb('乙')]), /2 到 4 条/);
  srejects(sbody([sdraft('甲', [facet('income', 1), facet('life', -3)]), sb('乙')]), /-2、-1、1、2/);
  srejects(sbody([sdraft('甲', [{ ...facet('income', 1), dim: 'luck' }, facet('life', -1)]), sb('乙')]), /dim 只能是/);
});
test('情境：一批里事业向好和不如预期的都要有', () => {
  srejects(sbody([sa('甲'), sa('乙')]), /事业不如预期/);
  srejects(sbody([sb('甲'), sb('乙')]), /事业向好/);
  assert.doesNotThrow(() => V.validateScenes(sbody([sa('甲')]), { ...sneed, min: 1, idea: true }, known));
});
test('情境：要求写外面的事时正好一个；没要求时一个都不能有', () => {
  srejects(sbody([sa('甲'), sb('乙')]), /必须正好有一个/, { ...sneed, outside: 'bad' });
  srejects(sbody([sa('甲', { cause: 'outside' }), sb('乙', { cause: 'outside' })]), /必须正好有一个/, { ...sneed, outside: 'bad' });
  assert.doesNotThrow(() => V.validateScenes(sbody([sa('甲', { cause: 'outside' }), sb('乙')]), { ...sneed, outside: 'bad' }, known));
  srejects(sbody([sa('甲', { cause: 'outside' }), sb('乙')]), /不要写外面发生的事/);
});
test('情境：枚举、金额、概率、重名', () => {
  srejects(sbody([sa('甲', { place: 'castle' }), sb('乙')]), /place 只能是/);
  srejects(sbody([sa('甲', { duration: '5年' }), sb('乙')]), /duration 只能是/);
  srejects(sbody([sa('甲', { moment: '你每月多拿 8000 元' }), sb('乙')]), /没有说过的金额/);
  srejects(sbody([sa('甲', { cond: '如果成功率不低' }), sb('乙')]), /成功概率/);
  srejects(sbody([sa('同名'), sb('同名')]), /重名/);
});
test('情境：顺带的问题只在允许时收，不合格就丢掉', () => {
  const q = { q: '伴侣能和你一起去吗？', options: ['能', '不能'] };
  assert.strictEqual(V.validateScenes({ ...sbody([sa('甲'), sb('乙')]), ask: q }, sneed, known).ask, undefined);
  assert.deepStrictEqual(V.validateScenes({ ...sbody([sa('甲'), sb('乙')]), ask: q }, { ...sneed, ask: true }, known).ask.options, ['能', '不能']);
});

test('处境：事实不能为空；假设最多 6 条；红线最多 3 条，维度不认识的当作不带维度', () => {
  assert.throws(() => V.validateBrief({ ...brief, facts: [] }), /facts/);
  assert.deepStrictEqual(V.validateBrief({ ...brief, assumptions: undefined }).assumptions, []);
  const out = V.validateBrief({ ...brief, assumptions: Array(8).fill('先按边工作边学来推'), limits: [{ text: '收入不能降', dim: 'income', floor: 2 }, { text: '不离开成都', dim: 'luck' }, { text: 'c' }, { text: 'd' }], strained: ['body', 'body', 'x'] });
  assert.strictEqual(out.assumptions.length, 6);
  assert.deepStrictEqual(out.limits, [{ text: '收入不能降', dim: 'income', floor: 2 }, { text: '不离开成都' }, { text: 'c' }]);
  assert.deepStrictEqual(out.strained, ['body']);
});
test('卡片：3 到 6 项，每项有一个猜的值和 1 到 3 个别的可能，且必须有“不能动的事”', () => {
  const item = (label, value = '一线城市', options = ['新一线', '二线及以下']) => ({ label, value, options });
  const limit = item('不能动的事', '收入不能降', ['不能离开本地']);
  assert.throws(() => V.validateCard({ known: [], items: [item('城市'), item('方向')] }), /3 到 6 条/);
  assert.throws(() => V.validateCard({ known: [], items: [limit, item('方向'), item('时间', '半年', ['半年'])] }), /1 到 3 个/);
  assert.throws(() => V.validateCard({ known: [], items: [item('城市'), item('方向'), item('时间')] }), /不能动的事/);
  const out = V.validateCard({ known: ['前端 5 年'], items: [limit, item('方向'), item('时间', '半年', ['半年', '一年以上'])] });
  assert.deepStrictEqual(out.items[2].options, ['一年以上']);
});
test('追问：选项不给或给 2 到 4 个；红线、担心题和私人问题自动加“不想说”', () => {
  assert.throws(() => V.validateQuestions({ questions: [] }), /1 到 3 条/);
  assert.throws(() => V.validateQuestions({ questions: [{ q: '问', options: ['只有一个'] }] }), /2 到 4 个/);
  const [a, b, c] = V.validateQuestions({ questions: [
    { q: '你更看重哪个？', options: ['收入', '成长'], kind: 'fact' },
    { q: '有什么不能动？', options: ['收入不能降', '不能离开本地'], kind: 'limit', about: '红线' },
    { q: '伴侣怎么看？', options: ['支持', '反对'], personal: true },
  ] });
  const [d] = V.validateQuestions({ questions: [{ q: '现在在哪个城市？' }] });
  assert.deepStrictEqual(a.options, ['收入', '成长']);
  assert.deepStrictEqual(b.options, ['收入不能降', '不能离开本地', '不想说']);
  assert.strictEqual(b.about, '红线');
  assert.deepStrictEqual(c.options, ['支持', '反对', '不想说']);
  assert.deepStrictEqual(d.options, []);
});
test('画像：不足三次表态时 Skill 会拒绝（见画像一节）；每句必须指向图上的节点，不贴标签', () => {
  const shown = new Set(['n1', 'n2']);
  const ok = { lines: [{ text: '从你这几次的反应看，在家的时间比收入重要。', from: ['n1'] }, { text: '你在身体上更能忍。', from: ['n2'] }], ask: '这是你想要的吗？' };
  assert.strictEqual(V.validatePortrait(ok, shown, known).lines.length, 2);
  assert.throws(() => V.validatePortrait({ ...ok, lines: [ok.lines[0]] }, shown, known), /2 到 4 条/);
  assert.throws(() => V.validatePortrait({ ...ok, lines: [{ text: '甲', from: [] }, ok.lines[1]] }, shown, known), /至少要指向/);
  assert.throws(() => V.validatePortrait({ ...ok, lines: [{ text: '甲', from: ['n9'] }, ok.lines[1]] }, shown, known), /不是图上已有/);
  assert.throws(() => V.validatePortrait({ ...ok, lines: [{ text: '你是一个很看重家庭的人', from: ['n1'] }, ok.lines[1]] }, shown, known), /类型标签/);
  assert.throws(() => V.validatePortrait({ ...ok, ask: '' }, shown, known), /不能为空/);
});

console.log('v3：选择与情境');


test('新世界带版本号和分享编号', () => {
  const w = W.newWorld();
  assert.strictEqual(w.version, 3);
  assert.match(w.shareId, /^s[a-f0-9]{12}$/);
});
test('父子关系：起点和情境后面是选择，选择后面是情境，别的都报错', () => {
  const { world, root, c, scenes } = v3World([UP_DOWN, UP_DOWN]);
  assert.deepStrictEqual([root.kind, c.kind, scenes[0].kind], ['start', 'choice', 'scene']);
  assert.throws(() => W.addScenes(world, root.id, [sdraft('x', UP_DOWN)]), /不能挂在起点/);
  assert.throws(() => W.addScenes(world, scenes[0].id, [sdraft('x', UP_DOWN)]), /不能挂在情境/);
  assert.throws(() => W.addChoices(world, c.id, [cdraft('x')]), /不能挂在选择/);
  assert.doesNotThrow(() => W.addChoices(world, scenes[0].id, [cdraft('下一个选择')]));
});
test('选择不改变状态也不花时间；状态和时间只在情境上累计', () => {
  const { c, scenes, world } = v3World([[facet('income', 2), facet('life', -1), facet('body', -2)]]);
  assert.deepStrictEqual(c.state, { income: 3, growth: 3, stability: 3, life: 3, time: 3, family: 3, body: 3 });
  assert.strictEqual(c.elapsedMonths, 0);
  assert.deepStrictEqual(scenes[0].state, { income: 5, growth: 3, stability: 3, life: 2, time: 3, family: 3, body: 1 });
  assert.strictEqual(scenes[0].elapsedMonths, 12);
  const [next] = W.addChoices(world, scenes[0].id, [cdraft('下一个')]);
  assert.deepStrictEqual(next.state, scenes[0].state);
  assert.strictEqual(next.elapsedMonths, 12);
  assert.strictEqual(next.round, 2);
  assert.strictEqual(scenes[0].round, 1);
});
test('同一维度的变化相加后限制在 ±2；天气由升降之和定', () => {
  assert.deepStrictEqual(R.sumDelta([facet('life', -2), facet('life', -1), facet('income', 1)]).life, -2);
  const d = (o) => ({ income: 0, growth: 0, stability: 0, life: 0, time: 0, family: 0, body: 0, ...o });
  assert.strictEqual(R.weatherOf(d({ income: 2, life: -1 })), 'sun');
  assert.strictEqual(R.weatherOf(d({ income: 1, life: -1 })), 'cloud');
  assert.strictEqual(R.weatherOf(d({ income: 1, life: -2, body: -1 })), 'rain');
  const { scenes } = v3World([[facet('income', 1), facet('life', -2), facet('body', -1)]]);
  assert.strictEqual(scenes[0].scene.weather, 'rain');
});
test('走进情境不表态，后面的选择不露面；表态后露面；改表态不重复露面', () => {
  const { world, scenes } = v3World([UP_DOWN, UP_DOWN]);
  const s = scenes[0];
  const [k] = W.addChoices(world, s.id, [cdraft('下一个选择'), cdraft('另一个')]);
  s.status = 'expanded';
  W.moveTo(world, s.id);
  assert.ok(!k.pos, '没表态不露面');
  const r = W.react(world, s.id, { verdict: 'ok' });
  assert.strictEqual(r.revealed.length, 2);
  assert.ok(k.pos);
  assert.strictEqual(W.react(world, s.id, { verdict: 'hard' }).revealed.length, 0);
  assert.strictEqual(s.reaction.verdict, 'hard');
});
test('没走进去也可以表态，但后面的选择先不露面；之后走进去才露面', () => {
  const { world, scenes } = v3World([UP_DOWN, UP_DOWN]);
  const s = scenes[1];
  const [k] = W.addChoices(world, s.id, [cdraft('下一个选择'), cdraft('另一个')]);
  assert.strictEqual(W.react(world, s.id, { verdict: 'ok' }).revealed.length, 0);
  W.moveTo(world, s.id);
  assert.ok(k.pos);
});
test('表态的输入不合法被拒绝', () => {
  const { world, scenes, c } = v3World([UP_DOWN, UP_DOWN]);
  assert.throws(() => W.react(world, scenes[0].id, { verdict: 'meh' }), /态度只能是/);
  assert.throws(() => W.react(world, scenes[0].id, { verdict: 'ok', facet: 5 }), /不在这个情境里/);
  assert.throws(() => W.react(world, c.id, { verdict: 'ok' }), /只能对情境表态/);
});
test('一条线最多 6 轮：第 6 轮情境后面不再长选择', () => {
  const { world, scenes } = v3World([UP_DOWN, UP_DOWN]);
  let scene = scenes[0];
  for (let i = 2; i <= types.WORLD_LIMITS.maxRounds; i += 1) {
    const [c] = W.addChoices(world, scene.id, [cdraft(`选${i}`)]);
    [scene] = W.addScenes(world, c.id, [sdraft(`景${i}`, UP_DOWN)]);
  }
  assert.strictEqual(scene.round, 6);
  assert.strictEqual(W.capacity(world, scene).max, 0);
  assert.match(W.capacity(world, scene).reason, /6 轮/);
});

console.log('v3：规则');
test('外来的事：第一轮没有；上一个情境是外来的就没有；同一世界结果固定；约四成、好坏都有', () => {
  const { world, c, scenes } = v3World([UP_DOWN, UP_DOWN]);
  assert.strictEqual(R.plannedOutside(world, c), null);
  let count = 0;
  const tones = new Set();
  let prev = scenes[0];
  for (let i = 0; i < 400; i += 1) {
    const [k] = W.addChoices(world, prev.id, [cdraft(`k${i}`)]);
    const tone = R.plannedOutside(world, k);
    assert.strictEqual(R.plannedOutside(world, k), tone);
    if (tone) { count += 1; tones.add(tone); }
  }
  assert.ok(count > 120 && count < 200, `400 个里有 ${count} 个`);
  assert.deepStrictEqual([...tones].sort(), ['bad', 'good']);
  scenes[0].scene.cause = 'outside';
  const [k2] = W.addChoices(world, scenes[0].id, [cdraft('紧接着')]);
  assert.strictEqual(R.plannedOutside(world, k2), null);
});
test('越线：带维度的按状态判断，不带维度的看模型标的序号；序号越界或指向带维度的忽略', () => {
  const brief3 = { limits: [{ text: '收入不能低于现在', dim: 'income', floor: 3 }, { text: '不离开深圳' }] };
  const { world } = v3World([UP_DOWN], brief3);
  const high = { income: 3, growth: 3, stability: 3, life: 3, time: 3, family: 3, body: 3 };
  assert.deepStrictEqual(R.crossedLimits(world.brief, high, []), []);
  assert.deepStrictEqual(R.crossedLimits(world.brief, { ...high, income: 2 }, []), ['收入不能低于现在']);
  assert.deepStrictEqual(R.crossedLimits(world.brief, high, [1]), ['不离开深圳']);
  assert.deepStrictEqual(R.crossedLimits(world.brief, high, [0, 7]), []);
});
test('越线：情境挂上时就算好，并写明原因', () => {
  const { scenes } = v3World([[facet('income', -1), facet('growth', 1)], UP_DOWN], { limits: [{ text: '收入不能低于现在', dim: 'income', floor: 3 }] });
  assert.deepStrictEqual(scenes[0].scene.crossed, ['收入不能低于现在']);
  assert.ok(scenes[0].hits.some((h) => h.rule === 'cross' && /收入不能低于现在/.test(h.text)));
  assert.deepStrictEqual(scenes[1].scene.crossed, []);
});
test('吃紧：状态在最低一档触发；用户说过吃紧的维度第 2 档就触发；多个取最低的', () => {
  const r = v3World([[facet('life', -1), facet('income', 1)]]);
  assert.strictEqual(R.strain(r.world, r.scenes[0]), null, '第 2 档还没到最低');
  // 把状态压到最低一档
  const { world, scenes } = v3World([[facet('life', -2), facet('income', 1)]]);
  const [k] = W.addChoices(world, scenes[0].id, [cdraft('k')]);
  const [s2] = W.addScenes(world, k.id, [sdraft('再降', [facet('life', -2), facet('growth', 1)])]);
  const hit = R.strain(world, s2);
  assert.strictEqual(hit.dim, 'life');
  assert.ok(s2.hits.some((h) => h.rule === 'strain'));
  const strained = v3World([[facet('body', -1), facet('income', 1)]], { strained: ['body'] });
  assert.strictEqual(R.strain(strained.world, strained.scenes[0]).dim, 'body');
  const both = v3World([[facet('body', -1), facet('income', 1)]]);
  assert.strictEqual(R.strain(both.world, both.scenes[0]), null);
});
test('吃紧：同一维度连着两个情境在降（即使都还没到最低一档）', () => {
  const { world, scenes } = v3World([[facet('life', 2), facet('income', -1)]]);
  const [k1] = W.addChoices(world, scenes[0].id, [cdraft('k1')]);
  const [s2] = W.addScenes(world, k1.id, [sdraft('降一次', [facet('life', -1), facet('income', 1)])]);
  assert.strictEqual(R.strain(world, s2), null, '前一个情境在升，不算连降');
  const [k2] = W.addChoices(world, s2.id, [cdraft('k2')]);
  const [s3] = W.addScenes(world, k2.id, [sdraft('又降', [facet('life', -1), facet('growth', 1)])]);
  assert.strictEqual(s3.state.life, 3);
  assert.match(R.strain(world, s3).text, /连着两段在降/);
  const [s4] = W.addScenes(world, k2.id, [sdraft('这次升', [facet('life', 1), facet('growth', -1)])]);
  assert.strictEqual(R.strain(world, s4), null);
});
test('不接受：点“不行”触发一次，写明针对哪一点；点“勉强”不触发；改回再点不重复', () => {
  const { world, scenes } = v3World([[facet('life', -1, '在家的时间'), facet('income', 1)], UP_DOWN]);
  const s = scenes[0];
  s.pos && W.moveTo(world, s.id);
  assert.strictEqual(W.react(world, s.id, { verdict: 'hard' }).refuse, null);
  const r = W.react(world, s.id, { verdict: 'no', facet: 0 });
  assert.strictEqual(r.refuse.rule, 'refuse');
  assert.match(r.refuse.text, /在家的时间/);
  assert.strictEqual(r.refuse.dim, 'life');
  assert.strictEqual(W.react(world, s.id, { verdict: 'no' }).refuse, null);
  assert.strictEqual(s.hits.filter((h) => h.rule === 'refuse').length, 1);
});
test('不接受：标出后面选择里调整和调头的那几条', () => {
  const { world, scenes } = v3World([UP_DOWN, UP_DOWN]);
  W.addChoices(world, scenes[0].id, [cdraft('接着干'), cdraft('谈一个新角色', { stance: 'adjust' }), cdraft('回大厂', { stance: 'turn' })]);
  assert.deepStrictEqual(W.turnChoices(world, scenes[0].id).map((n) => n.title), ['谈一个新角色', '回大厂']);
});
test('反复：同一维度第二次勉强或不行时提醒一次，之后不再重复；不同维度不算', () => {
  const lifeDown = [facet('life', -1, '在家的时间'), facet('income', 1)];
  const { world, scenes } = v3World([lifeDown]);
  const first = scenes[0];
  W.moveTo(world, first.id);
  assert.strictEqual(W.react(world, first.id, { verdict: 'hard' }).hits.length, 0);
  W.addChoices(world, first.id, [cdraft('下一步')]);
  const k = world.nodes[first.children[0]];
  k.status = 'expanded';
  const second = W.addScenes(world, k.id, [sdraft('又是生活', lifeDown), sdraft('这次是健康', [facet('body', -1), facet('income', 1)])]);
  second.forEach((s) => { s.pos = { x: 0, z: 0 }; });
  const a = W.react(world, second[0].id, { verdict: 'hard' });
  assert.strictEqual(a.hits.length, 1);
  assert.strictEqual(a.hits[0].rule, 'repeat');
  assert.match(a.hits[0].text, /两次在“生活”上/);
  assert.strictEqual(W.react(world, second[0].id, { verdict: 'no' }).hits.some((h) => h.rule === 'repeat'), false);
  assert.strictEqual(W.react(world, second[1].id, { verdict: 'hard' }).hits.length, 0);
});
test('v2 世界（没有 version）不会被当成当前版本', () => {
  assert.notStrictEqual(({ id: 'x' }).version, types.WORLD_VERSION);
  assert.strictEqual(types.WORLD_VERSION, 3);
});

console.log('v3：个人信息');
const S = dist('modules/careermap/careermap.share.js');
const P = dist('modules/careermap/careermap.portrait.js');
const store = dist('modules/careermap/careermap.store.js');
const fs = require('fs');
const os = require('os');

function sensitiveWorld() {
  const { world, scenes, c } = v3World([[facet('income', 1, '收入'), facet('life', -1, '在家的时间')], UP_DOWN], {
    limits: [{ text: '绝对不离开成都' }, { text: '收入不能降', dim: 'income', floor: 3 }],
    fear: '怕回不了头', withheld: ['伴侣'], cares: '最在意家人',
  });
  world.messages.push({ role: 'user', kind: 'text', text: '我老婆怀孕了，欠了一笔房贷', at: 'x' });
  world.leans = [{ q: '问', chose: '准点下班', others: ['随时在线'] }];
  world.runIds.push({ agent: 'host', runId: 'abc12345-run' });
  world.portrait = { lines: [], ask: 'q', at: 'x' };
  scenes[0].scene.crosses = [0];
  W.moveTo(world, scenes[0].id);
  W.react(world, scenes[0].id, { verdict: 'no', facet: 1, note: '孩子才是最重要的' });
  c.ask = { q: '伴侣在本地吗？', options: ['在', '不在'] };
  return { world, scenes, c };
}

test('只读视图里没有对话、事实、红线、担心、表态、画像、触发的规则、运行编号', () => {
  const { world } = sensitiveWorld();
  const text = JSON.stringify(S.shareView(world));
  for (const leak of ['怀孕', '房贷', '绝对不离开成都', '收入不能降', '怕回不了头', '伴侣', '最在意家人', '孩子才是最重要的', '准点下班', 'abc12345-run', 'reaction', 'hits', 'runIds', 'messages', 'facts', 'limits', 'portrait', 'crossed', 'crosses', 'assumed']) {
    assert.ok(!text.includes(leak), `只读视图里出现了“${leak}”`);
  }
  assert.match(text, /晚上十点/, '图本身要在');
  assert.ok(Object.values(S.shareView(world).nodes).every((n) => n.pos));
});
test('只读视图只包含已经露面的节点', () => {
  const { world, c } = sensitiveWorld();
  W.addChoices(world, c.children[0], [cdraft('还没露面的选择')]);
  assert.ok(!JSON.stringify(S.shareView(world)).includes('还没露面的选择'));
});
test('删除：世界文件、分享索引、Trace 一起删掉；找不到的再删返回 found: false', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'careermap-'));
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    fs.mkdirSync(path.join(dir, '.elpis/trace'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.elpis/trace/abc12345-run.json'), '{}');
    fs.writeFileSync(path.join(dir, '.elpis/trace/keep.json'), '{}');
    store.resetCache();
    const { world } = sensitiveWorld();
    store.saveWorld(world);
    assert.ok(fs.existsSync(path.join(dir, 'data/worlds', `${world.id}.json`)));
    assert.strictEqual(store.findByShare(world.shareId).id, world.id);
    assert.deepStrictEqual(store.deleteWorld(world.id), { found: true, traces: 1 });
    assert.ok(!fs.existsSync(path.join(dir, 'data/worlds', `${world.id}.json`)));
    assert.ok(!fs.existsSync(path.join(dir, '.elpis/trace/abc12345-run.json')));
    assert.ok(fs.existsSync(path.join(dir, '.elpis/trace/keep.json')), '别的 Trace 不动');
    store.resetCache();
    assert.strictEqual(store.findWorld(world.id), null);
    assert.strictEqual(store.findByShare(world.shareId), null);
    assert.strictEqual(store.deleteWorld(world.id).found, false);
  } finally {
    process.chdir(cwd);
    store.resetCache();
  }
});

console.log('v3：画像统计');
test('表态按维度计数：不行、勉强各几次，降的时候说能接受几次；不足三次不算 ready', () => {
  const { world, scenes } = v3World([
    [facet('life', -1, '在家的时间'), facet('income', 1)],
    [facet('income', -1, '收入'), facet('body', 1)],
    [facet('life', -1, '在家的时间'), facet('income', 2)],
  ]);
  scenes.forEach((s) => W.moveTo(world, s.id));
  W.react(world, scenes[0].id, { verdict: 'no', facet: 0 });
  W.react(world, scenes[1].id, { verdict: 'ok', facet: 0 });
  assert.ok(P.reactions(world).length < P.PORTRAIT_MIN);
  W.react(world, scenes[2].id, { verdict: 'hard', facet: 0 });
  assert.strictEqual(P.reactions(world).length, 3);
  const t = P.tally(world);
  const life = t.byDim.find((d) => d.dim === 'life');
  const income = t.byDim.find((d) => d.dim === 'income');
  assert.deepStrictEqual([life.no, life.hard, life.okWhenFell], [1, 1, 0]);
  assert.deepStrictEqual([income.no, income.hard, income.okWhenFell], [0, 0, 1]);
  assert.strictEqual(P.signals(world).length, 3);
});
test('走过的选择和没走的选择按轮记录', () => {
  const { world } = v3World([UP_DOWN, UP_DOWN]);
  const picks = P.picks(world);
  assert.strictEqual(picks.length, 1);
  assert.deepStrictEqual([picks[0].round, picks[0].took, picks[0].passed], [1, '选择 A', ['选择 B']]);
});

console.log(process.exitCode ? '\n有断言失败' : `\n全部通过，共 ${passed} 项`);
