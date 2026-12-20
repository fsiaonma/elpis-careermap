/**
 * 给在线体验录示例数据：用真实模型把几个固定处境推演出来，存到 demo/worlds/<名字>.json。
 * 在线体验（docs/demo/）里没有模型，沙盘上的内容全部来自这里录下的结果。
 * 需要服务已经启动（npm start）并配置了模型 Key。
 *
 * 每个处境录三条线，每条都走到头：
 *   A 主线：从起点走到头。在线体验里的“自动演示”回放的就是这条线，走完后要一张画像
 *   B 从起点换一个选择，再走到头
 *   C 在 A 的中段换一种日子，再走到头
 * 线上每个选择后面的日子都会写出来，所以在线体验里每个选择都点得进去。
 * 三条线走完后，剩下的节点预算用来补全开头：第一轮每种日子后面的选择都写出来，
 * 再尽量多写几个这些选择后面的日子。这样用户一开始不管怎么选，都能走上两轮。
 * 再往后没写的节点，在线体验里标为“示例数据只录到这里”。
 *
 * 用法：
 *   npm run demo:record              录全部处境（一个一个来）
 *   npm run demo:record -- offer     只录名字是 offer 的处境
 *   npm run demo:record -- offer --fill   不重录，只在上次录好的世界上补全开头（世界还在服务上时可用）
 *   BASE=http://localhost:8033 npm run demo:record
 */
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:8033';
const only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '';
const fillOnly = process.argv.includes('--fill');
const outDir = path.resolve(__dirname, '../demo/worlds');
/** 一个世界最多 300 个节点，留一点余量，免得最后几个节点被判成“世界已经足够大” */
const NODE_BUDGET = 285;

const CASES = [
  {
    id: 'offer',
    label: '两个 offer 怎么选',
    opener: '我手上有两个 offer',
    say: '我手上有两个 offer，后端 5 年，在深圳，单身，没有房贷。一个是大厂做支付，级别平移，薪资涨两成；一个是 30 人的 AI 创业公司，薪资和现在差不多，给期权。现在的工作太安稳了，我更怕干得没意思，很纠结。',
  },
  {
    id: 'hometown',
    label: '要不要回老家',
    opener: '我在纠结要不要回老家',
    say: '我在纠结要不要回老家，在北京做 Java 后端 6 年，老家成都，北京没买房。父母年纪大了，女朋友也想回去。但成都的机会少，最担心回去之后技术上没有成长。',
  },
  {
    id: 'layoff',
    label: '刚被裁，往哪走',
    opener: '我刚被裁',
    say: '我刚被裁，测试工程师 8 年，上个月被裁了，拿了 N+1。34 岁，在杭州，有房贷，老婆有稳定工作，存款够撑半年。会写自动化脚本，Python 熟。不知道是继续找测试的工作，还是趁机换个方向。',
  },
];

async function api(url, body) {
  const res = await fetch(BASE + url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const json = await res.json();
  if (!json.success) throw new Error(json.message || `HTTP ${res.status}`);
  return json.data;
}

/** 发一句话，等这一轮结束，返回最终的世界 */
async function chat(worldId, text, force = false) {
  const res = await fetch(`${BASE}/api/careermap/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ worldId, text, force }),
  });
  const raw = await res.text();
  let world = null;
  for (const block of raw.split('\n\n')) {
    const event = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    if (!event || !data) continue;
    const payload = JSON.parse(data);
    if (event === 'error') throw new Error(payload.message);
    if (event === 'done' || event === 'world') world = payload;
  }
  if (!world) throw new Error('对话接口没有返回世界');
  return world;
}

const total = (world) => Object.keys(world.nodes).length;
const shownKids = (world, node) => node.children.map((id) => world.nodes[id]).filter((n) => n && n.pos);

/** 展开一个节点，失败重试两次。返回最新的世界 */
async function expand(worldId, nodeId) {
  let world;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    world = await api('/api/careermap/world/expand', { id: worldId, nodeId, priority: true });
    if (world.nodes[nodeId].status !== 'failed') return world;
    console.log(`    展开「${world.nodes[nodeId].title}」失败（${world.nodes[nodeId].error}），重试`);
  }
  return world;
}

/** 表态：一路上多数能接受，隔一个说一次勉强，并点出降得最多的那一点 */
function verdictFor(node, index) {
  const facets = node.scene?.facets || [];
  const worst = facets.reduce((best, f, i) => (f.change < 0 && (best < 0 || f.change < facets[best].change) ? i : best), -1);
  if (index % 3 === 1 && worst >= 0) return { verdict: 'hard', facet: worst };
  return { verdict: 'ok' };
}

/**
 * 从小人所在的节点一直走到头。pick(kids, node) 决定每一步走哪个。
 * 返回最新的世界，steps 里记下每一步（走到哪、表了什么态）。
 */
async function walk(world, pick, steps) {
  const id = world.id;
  let reacted = steps.filter((s) => s.type === 'react').length;
  for (;;) {
    let node = world.nodes[world.currentId];
    if (node.status !== 'expanded' && node.status !== 'end') world = await expand(id, node.id);
    node = world.nodes[node.id];
    if (node.kind === 'scene' && !node.reaction) {
      const body = verdictFor(node, reacted);
      reacted += 1;
      world = await api('/api/careermap/world/react', { id, nodeId: node.id, ...body });
      steps.push({ type: 'react', nodeId: node.id, ...body });
      node = world.nodes[node.id];
    }
    const kids = shownKids(world, node);
    if (!kids.length) {
      console.log(`    到头：${node.title}（${node.endReason || node.error || node.status}），共 ${total(world)} 个节点`);
      return world;
    }
    // 眼前是几个选择：把每个选择后面的日子都写出来，在线体验里每个选择都能点进去
    if (kids[0].kind === 'choice' && total(world) < NODE_BUDGET) {
      await Promise.all(kids.filter((k) => k.status === 'sealed' || k.status === 'failed').map((k) => expand(id, k.id)));
      world = await api(`/api/careermap/world?id=${id}`);
    }
    const next = pick(shownKids(world, world.nodes[node.id]), node);
    if (!next) return world;
    world = await api('/api/careermap/world/move', { id, nodeId: next.id });
    steps.push({ type: 'move', nodeId: next.id });
    console.log(`    ${'  '.repeat(Math.min(next.depth, 12))}→ ${next.kind === 'scene' ? '日子' : '选择'}「${next.title}」  ${total(world)} 个节点`);
    if (total(world) >= NODE_BUDGET && world.nodes[next.id].status === 'sealed') {
      console.log('    节点数到预算了，这条线停在这里');
      return world;
    }
  }
}

/** 几个一批地展开一组节点，节点数到预算就停。返回最新的世界 */
async function expandAll(id, nodeIds, room) {
  let world = await api(`/api/careermap/world?id=${id}`);
  for (let i = 0; i < nodeIds.length; i += 4) {
    if (total(world) + room > NODE_BUDGET) break;
    await Promise.all(nodeIds.slice(i, i + 4).map((nodeId) => expand(id, nodeId)));
    world = await api(`/api/careermap/world?id=${id}`);
    console.log(`    补全 ${Math.min(i + 4, nodeIds.length)}/${nodeIds.length}，${total(world)} 个节点`);
  }
  return world;
}

/**
 * 用剩下的节点预算补全开头。这些节点不用小人走过去，直接让后端写（和预先生成走的是同一个接口）：
 *   1. 第一轮的每种日子后面的选择
 *   2. 这些选择后面的日子：每种日子先各写一个选择的，再各写第二个的，写到预算用完
 */
async function fill(id) {
  let world = await api(`/api/careermap/world?id=${id}`);
  const open = (n) => n.status === 'sealed' && !n.children.length;
  const scenes = Object.values(world.nodes).filter((n) => n.kind === 'scene' && n.round === 1 && open(n));
  console.log(`  补全开头：第一轮还有 ${scenes.length} 种日子后面没有选择`);
  world = await expandAll(id, scenes.map((n) => n.id), 4);

  const groups = Object.values(world.nodes)
    .filter((n) => n.kind === 'scene' && n.round === 1)
    .map((scene) => scene.children.map((cid) => world.nodes[cid]).filter((n) => n && open(n)));
  const queue = [];
  for (let i = 0; groups.some((g) => g[i]); i += 1) for (const g of groups) if (g[i]) queue.push(g[i].id);
  console.log(`  补全开头：第二轮还有 ${queue.length} 个选择后面没有日子，按预算能写多少写多少`);
  return expandAll(id, queue, 3);
}

function write(c, data) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${c.id}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
  console.log(`  ✓ ${path.relative(process.cwd(), file)}：${total(data.world)} 个节点，模型调用 ${data.world.runIds.length} 次`);
}

/** 不重录：在上次录好的世界上补全开头 */
async function refill(c) {
  console.log(`\n══════ ${c.id}：补全开头 ══════`);
  const file = path.join(outDir, `${c.id}.json`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  write(c, { ...data, world: await fill(data.world.id) });
}

async function record(c) {
  console.log(`\n══════ ${c.id}：${c.label} ══════`);
  const t0 = Date.now();
  let world = await chat(undefined, c.say);
  while (world.stage === 'intake') {
    const last = world.messages[world.messages.length - 1];
    if (last.kind === 'card') {
      const lines = last.card.items.map((it) => `${it.label}：${it.value}（没改，先按你猜的）`);
      console.log('  卡片，按它猜的确认');
      world = await chat(world.id, ['我确认了这张卡片：', ...lines].join('\n'), true);
    } else if (last.kind === 'ask' && last.questions?.[0]?.options?.length) {
      const q = last.questions[0];
      const answer = q.options.find((o) => o !== '不想说') || q.options[0];
      console.log(`  追问：${q.q} → ${answer}`);
      world = await chat(world.id, answer);
    } else {
      console.log('  没有选项的追问，直接开始推演');
      world = await chat(world.id, '先按现有的信息推演吧，缺的你先替我假设', true);
    }
  }
  const id = world.id;
  const root = world.nodes[world.rootId];
  if (root.status === 'failed') throw new Error(`第一层生成失败：${root.error}`);
  /** 出图这一轮结束时对话里有几条消息：在线体验开场回放的就是这几条 */
  const intakeCount = world.messages.length;
  console.log(`  出图：${world.brief.title}（${Math.round((Date.now() - t0) / 1000)} 秒），世界 ${id}`);

  // A 主线：每一步走第一个
  console.log('  线 A');
  const tour = [];
  world = await walk(world, (kids) => kids[0], tour);

  // 走完主线要一张画像
  let portrait = null;
  try {
    const after = await chat(id, '看看我的画像');
    portrait = after.portrait || null;
    world = after;
    console.log(`  画像：${portrait ? portrait.lines.map((l) => l.text).join('；') : '没有给出'}`);
  } catch (err) {
    console.log(`  画像没要到：${err.message}`);
  }

  // B：回到起点，换最后一个选择
  console.log('  线 B');
  world = await api('/api/careermap/world/move', { id, nodeId: world.rootId });
  let first = true;
  world = await walk(
    world,
    (kids) => {
      const fresh = kids.filter((k) => !k.visited);
      const next = first ? fresh[fresh.length - 1] || kids[kids.length - 1] : kids[0];
      first = false;
      return next;
    },
    [],
  );

  // C：回到主线第二轮的那个选择，换一种日子
  const turnAt = tour.filter((s) => s.type === 'move').map((s) => world.nodes[s.nodeId]).filter((n) => n?.kind === 'choice')[1];
  if (turnAt && total(world) < NODE_BUDGET - 20) {
    console.log(`  线 C，从「${turnAt.title}」换一种日子`);
    world = await api('/api/careermap/world/move', { id, nodeId: turnAt.id });
    let turned = false;
    world = await walk(
      world,
      (kids) => {
        const fresh = kids.filter((k) => !k.visited);
        const next = turned ? kids[0] : fresh[0] || null;
        turned = true;
        return next;
      },
      [],
    );
  }

  world = await fill(id);
  write(c, { id: c.id, label: c.label, opener: c.opener, say: c.say, intakeCount, tour, portrait, world });
  console.log(`  用时 ${Math.round((Date.now() - t0) / 60000)} 分钟`);
}

(async () => {
  const config = await api('/api/careermap/config');
  if (!config.llmEnabled) {
    console.error('服务没有配置模型 Key，无法录制');
    process.exit(1);
  }
  console.log(`模型：${config.model}`);
  const list = CASES.filter((c) => !only || c.id === only);
  let failed = 0;
  for (const c of list) {
    try {
      await (fillOnly ? refill(c) : record(c));
    } catch (err) {
      failed += 1;
      console.error(`  ✗ ${c.id} 失败：${err.message}`);
    }
  }
  process.exit(failed ? 1 : 0);
})();
