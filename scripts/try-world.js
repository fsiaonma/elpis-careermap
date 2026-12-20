/**
 * 用真实模型跑固定处境：对话 → 出图 → 沿一条线往下走几步，打印每一步的内容和用时。
 * 需要服务已经启动（npm start）并配置了模型 Key。
 *
 * 用法：
 *   npm run try:world                 跑全部处境
 *   npm run try:world -- offer 4      只跑名字里带 offer 的处境，走 4 步
 *   BASE=http://localhost:8033 npm run try:world
 */
const BASE = process.env.BASE || 'http://localhost:8033';
const only = process.argv[2] && !/^\d+$/.test(process.argv[2]) ? process.argv[2] : '';
const steps = Number(process.argv.find((a, i) => i >= 2 && /^\d+$/.test(a)) || 4);

/** 每个处境：第一句话，以及被追问时的回答（按轮次） */
const CASES = [
  {
    name: 'offer 选择',
    say: '后端 5 年，在深圳。手上两个 offer：一个是大厂做支付，级别平移，薪资涨两成；一个是 30 人的 AI 创业公司，薪资和现在差不多，给期权。很纠结。',
    answers: ['我更怕干得没意思。现在的工作太安稳了。', '没有房贷，单身。'],
  },
  {
    name: '转方向',
    say: '前端做了 5 年，一直写业务页面。担心被 AI 替代，想看看往哪个方向走比较好。',
    answers: ['会 Vue、TypeScript、Node.js 写过一点。在广州，不想降薪太多。', '愿意花业余时间学，但不想脱产。'],
  },
  {
    name: '刚被裁',
    say: '测试工程师 8 年，上个月被裁了，拿了 N+1。34 岁，在杭州，有房贷。不知道是继续找测试的工作还是趁机换个方向。',
    answers: ['会写自动化脚本，Python 熟。存款够撑半年。', '老婆有稳定工作。'],
  },
  {
    name: '回老家',
    say: '在北京做 Java 后端 6 年，老家成都。父母年纪大了，女朋友也想回去。但成都的机会少，纠结要不要回。',
    answers: ['最担心回去之后技术上没有成长。', '北京没买房。'],
  },
  {
    name: '读研',
    say: '我 30 岁，本科学历，做了 7 年运维。最近在想要不要读个在职研究生，不知道值不值。',
    answers: ['想转去做架构或者管理，感觉学历是个坎。在上海。', '学费能承担，主要是时间。'],
  },
  {
    name: '家庭变化',
    say: '算法工程师 4 年，在一家中型公司。老婆怀孕了，预产期在半年后。这时候有个猎头找我去一家更大的公司，薪资高不少但听说很卷。现在跳合适吗？',
    answers: ['现在的公司不太忙，但也没什么上升空间。', '双方父母都不在身边。'],
  },
  {
    name: '信息很少',
    say: '我想换工作',
    answers: ['做产品运营的，3 年，在武汉。想转去做数据分析。', '会 SQL 和 Excel，Python 在学。'],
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

const seconds = (t0) => `${((Date.now() - t0) / 1000).toFixed(1)} 秒`;
const DIM = { income: '收入', growth: '成长', stability: '稳定', life: '生活', time: '时间', family: '家庭', body: '身体' };
const DUR = { half: '半年内', one: '约 1 年', two: '约 2 年', three: '3 年以上' };

function printNode(n, indent = '    ') {
  const delta = Object.entries(n.choice.delta)
    .filter(([, v]) => v)
    .map(([k, v]) => `${DIM[k]}${v > 0 ? '+' : ''}${v}`)
    .join(' ');
  console.log(`${indent}■ ${n.title}  [${n.category}/${n.look}/${n.basis}]  ${DUR[n.choice.duration]}  ${delta}`);
  console.log(`${indent}  ${n.summary}`);
  console.log(`${indent}  做：${n.choice.label}`);
  console.log(`${indent}  得：${n.choice.gain.join('；')}`);
  console.log(`${indent}  失：${n.choice.giveUp.join('；')}`);
}

async function run(c) {
  console.log(`\n══════ ${c.name} ══════`);
  console.log(`用户：${c.say}`);
  let t0 = Date.now();
  let world = await chat(undefined, c.say);
  let round = 0;
  while (world.stage === 'intake') {
    const last = world.messages[world.messages.length - 1];
    if (last.kind === 'ask') {
      console.log(`追问（${seconds(t0)}）：`);
      for (const q of last.questions) console.log(`    ${q.q}${q.options.length ? `  [${q.options.join(' / ')}]` : ''}`);
    } else {
      console.log(`回答（${seconds(t0)}）：${last.text}`);
    }
    // 给了“我对你的理解”卡片：不改，按它猜的直接推演
    if (last.kind === 'card') {
      console.log(`卡片（${seconds(t0)}）：${last.text}`);
      for (const it of last.card.items) console.log(`    ${it.label}：${it.value}  [${it.options.join(' / ')}]`);
      const lines = last.card.items.map((it) => `${it.label}：${it.value}（没改，先按你猜的）`);
      console.log('用户：确认卡片，不改');
      t0 = Date.now();
      world = await chat(world.id, ['我确认了这张卡片：', ...lines].join('\n'), true);
      continue;
    }
    const answer = c.answers[round];
    round += 1;
    if (!answer) throw new Error('追问轮数超过了准备好的回答');
    console.log(`用户：${answer}`);
    t0 = Date.now();
    world = await chat(world.id, answer);
  }
  console.log(`出图（${seconds(t0)}，追问 ${world.askRounds} 轮）：${world.brief.title} ｜ 起点：${world.brief.start}`);
  console.log(`    事实：${world.brief.facts.join('；')}`);
  console.log(`    假设：${world.brief.assumptions.join('；') || '（无）'}`);
  console.log(`    在意：${world.brief.cares || '（无）'}  城市：${world.brief.city || '（无）'}`);

  let node = world.nodes[world.rootId];
  if (node.status === 'failed') throw new Error(`第一层生成失败：${node.error}`);
  for (let step = 1; step <= steps; step += 1) {
    const kids = node.children.map((id) => world.nodes[id]).filter((n) => n.pos);
    console.log(`  第 ${step} 步可选：`);
    kids.forEach((k) => printNode(k));
    // 每一步换着选，让几条线都被走到
    const pick = kids[(step - 1) % kids.length];
    if (pick.status === 'end') {
      console.log(`  → 选「${pick.title}」，这条线到头：${pick.endReason}`);
      break;
    }
    world = await api('/api/careermap/world/move', { id: world.id, nodeId: pick.id });
    t0 = Date.now();
    world = await api('/api/careermap/world/expand', { id: world.id, nodeId: pick.id, priority: true });
    node = world.nodes[pick.id];
    console.log(`  → 选「${pick.title}」，展开用时 ${seconds(t0)}`);
    if (node.status === 'failed') throw new Error(`展开失败：${node.error}`);
    if (node.status === 'end') {
      console.log(`  这条线到头：${node.endReason}`);
      break;
    }
    if (node.event) console.log(`  ★ 发生了一件事（${node.event.tone === 'good' ? '好事' : '坏事'}）：${node.event.title}。${node.event.text}`);
  }
  const last = node.children.map((id) => world.nodes[id]).filter((n) => n.pos);
  if (last.length) {
    console.log('  最后一层：');
    last.forEach((k) => printNode(k));
  }
  console.log(`  世界 ${world.id}：模型调用 ${world.runIds.length} 次，链接 ${BASE}/view/careermap?id=${world.id}`);
  return world;
}

(async () => {
  const config = await api('/api/careermap/config');
  if (!config.llmEnabled) {
    console.error('服务没有配置模型 Key，无法运行');
    process.exit(1);
  }
  console.log(`模型：${config.model}，每个处境走 ${steps} 步`);
  const list = CASES.filter((c) => !only || c.name.includes(only));
  let failed = 0;
  for (const c of list) {
    try {
      await run(c);
    } catch (err) {
      failed += 1;
      console.error(`  ✗ ${c.name} 失败：${err.message}`);
    }
  }
  console.log(`\n${list.length - failed}/${list.length} 个处境跑通`);
  process.exit(failed ? 1 : 0);
})();
