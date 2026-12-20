// 在线体验的“假后端”：拦截页面发往 /api/careermap/* 的请求，全部在浏览器里处理。
//   - 沙盘上的内容：事先用真实模型推演并录下来的世界（demo/worlds/*.json，npm run demo:record 生成）
//   - 小人怎么走、节点什么时候露面、表态之后触发什么：直接运行和后端同一份规则（careermap.world.ts），是真实计算
//   - 对话：出图前的那几句是回放；出图之后没有模型，只能回一句说明
import { DIMS, DURATIONS, LOOKS, PLACES, WORLD_LIMITS } from '../app/contracts/careermap.types.ts';
import { shareView } from '../app/modules/careermap/careermap.share.ts';
import { moveTo, react as reactWorld, reveal } from '../app/modules/careermap/careermap.world.ts';
import scenarios from './scenarios.json';

// 每个示例单独成一个文件，用到时才下载
const loaders = import.meta.glob('./worlds/*.json', { import: 'default' });

export const SCENARIOS = scenarios;
export const DEFAULT_SCENARIO = scenarios[0].id;

const clone = (v) => JSON.parse(JSON.stringify(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data) => json({ success: true, data });
const fail = (message, code = 400) => json({ success: false, message, code });

const NO_MODEL = '在线体验没有接入模型';
const DEMO_END = '示例数据只录到这里。回到前面的节点可以走别的路；想从这里接着推演，需要在本地部署并接入模型';
const worldId = (scenarioId) => `demo-${scenarioId}`;
const shareId = (scenarioId) => `sdemo-${scenarioId}`;
const scenarioOf = (id) => scenarios.find((s) => worldId(s.id) === id || shareId(s.id) === id);

/** 录下来的示例，下载过就留着 */
const recorded = new Map();
export async function loadScenario(id) {
  if (recorded.has(id)) return recorded.get(id);
  const loader = loaders[`./worlds/${id}.json`];
  if (!loader) throw new Error(`没有这个示例：${id}`);
  const rec = await loader();
  recorded.set(id, rec);
  return rec;
}

/** 按输入的句子挑一个内置示例：先看是不是某个示例的开头，再看关键词，都对不上用第一个 */
export function matchScenario(text) {
  const t = String(text || '');
  return (
    scenarios.find((s) => t.startsWith(s.opener)) ||
    scenarios.find((s) => s.keywords.some((k) => t.includes(k))) ||
    scenarios[0]
  );
}

/* ───────────── 世界：从录下来的样子退回到“刚出图” ───────────── */

/**
 * 把录好的世界退回到刚出图的时候：小人在起点，别的节点都还没露面，没有表态。
 * 节点的内容和父子关系原样保留，所以之后每走一步露面的都是模型当时写的那一批。
 */
function fresh(rec) {
  const world = clone(rec.world);
  world.id = worldId(rec.id);
  world.shareId = shareId(rec.id);
  world.rev = rec.world.updatedAt;
  world.currentId = world.rootId;
  world.messages = world.messages.slice(0, rec.intakeCount);
  world.runIds = [];
  delete world.portrait;
  delete world.portraitHinted;
  for (const node of Object.values(world.nodes)) {
    const isRoot = node.id === world.rootId;
    node.visited = isRoot;
    if (isRoot) node.pos = { x: 0, z: 0 };
    else delete node.pos;
    delete node.reaction;
    delete node.asked;
    delete node.noticed;
    delete node.eventTold;
    delete node.error;
    // 表态触发的规则（不接受、反复）是录的时候的，退回去之后由用户自己的表态重新触发
    const hits = (node.hits || []).filter((h) => h.rule !== 'refuse' && h.rule !== 'repeat');
    if (hits.length) node.hits = hits;
    else delete node.hits;
    if (node.children.length) {
      node.status = 'expanded';
    } else {
      // 录的时候没往下写的节点：这里没有模型能接着写，标为到此为止并说明原因。
      // 本来就到头的（走满了轮数、模型写明告一段落）保持原样；因为录制时沙盘太满而停下的不算
      const natural = node.status === 'end' && !/足够大|个节点/.test(node.endReason || '');
      node.status = 'end';
      if (!natural) node.endReason = DEMO_END;
    }
  }
  world.updatedAt = now();
  return world;
}

const worlds = new Map();
const storeKey = (id) => `careermap.demo.${id}`;

function save(world) {
  world.updatedAt = now();
  worlds.set(world.id, world);
  try {
    localStorage.setItem(storeKey(world.id), JSON.stringify(world));
  } catch {
    // 存不下就只在这次打开期间有效
  }
  return clone(world);
}

/** 读这个浏览器里存着的世界。示例数据重录过（rev 对不上）就不要了 */
async function find(id) {
  if (worlds.has(id)) return worlds.get(id);
  const scenario = scenarioOf(id);
  if (!scenario || id !== worldId(scenario.id)) return null;
  const rec = await loadScenario(scenario.id);
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(id)) || 'null');
    if (saved && saved.rev === rec.world.updatedAt) {
      worlds.set(id, saved);
      return saved;
    }
  } catch {
    // 读不出来就当没有
  }
  return null;
}

/** 直接打开 ?id=demo-xxx 而这个浏览器里没有存过：给一个刚出图的世界 */
async function findOrCreate(id) {
  const found = await find(id);
  if (found) return found;
  const scenario = scenarioOf(id);
  if (!scenario || id !== worldId(scenario.id)) return null;
  const world = fresh(await loadScenario(scenario.id));
  reveal(world, world.rootId);
  worlds.set(world.id, world);
  return world;
}

function remove(id) {
  worlds.delete(id);
  try {
    localStorage.removeItem(storeKey(id));
  } catch {
    // 没存过
  }
}

/** 从头再来：丢掉这个浏览器里存着的进度 */
export function resetScenario(scenarioId) {
  remove(worldId(scenarioId));
}

/* ───────────── 和后端 careermap.service.ts 里对应的几段 ───────────── */

/** 小人站到一个节点上时，把这个节点带着的、还没说过的话放进对话 */
function postArrival(world, node) {
  if (!node.visited || world.currentId !== node.id) return;
  if (node.notice && !node.noticed) {
    node.noticed = true;
    world.messages.push({ role: 'assistant', kind: 'notice', text: node.notice, nodeId: node.id, at: now() });
  }
  if (!node.ask || node.asked) return;
  node.asked = true;
  world.messages.push({
    role: 'assistant',
    kind: 'ask',
    text: `走到「${node.title}」，想听听你的想法。不答也可以接着走。`,
    questions: [node.ask],
    nodeId: node.id,
    at: now(),
  });
}

/** 这个世界里的表态和主线上录下的表态是否一致：一致才能给出模型当时写的那张画像 */
function sameAsTour(world, rec) {
  const steps = rec.tour.filter((s) => s.type === 'react');
  return steps.length > 0 && steps.every((s) => world.nodes[s.nodeId]?.reaction?.verdict === s.verdict);
}

/* ───────────── 接口 ───────────── */

function bootstrap() {
  return ok({
    looks: LOOKS,
    places: PLACES,
    privacy: {
      short: '这是在线体验：没有接入模型，也没有服务器。你走的每一步只存在这个浏览器里，沙盘上的内容是事先用真实模型推演并录下来的。',
      full: [
        '在线体验是一组静态文件：',
        '1. 你输入的话不会发到任何地方，也没有模型读它。',
        '2. 你走到哪、表了什么态，只存在这个浏览器的本地存储里，点“删除这个世界”或清除浏览器数据就没了。',
        '3. “复制分享链接”给出的链接，只有在这个浏览器里打开才是你走的样子；别人打开看到的是示例录制时的样子。',
        '',
        '本地部署并接入模型之后，才是按你自己的处境推演。',
      ].join('\n'),
    },
    dims: DIMS,
    durations: DURATIONS,
    limits: WORLD_LIMITS,
    examples: scenarios.map((s) => s.opener),
    prefetch: 'none',
    cities: __DEMO_CONFIG__.cities,
    bossSearchUrl: __DEMO_CONFIG__.bossSearchUrl,
    llmEnabled: true,
    model: '在线体验 · 内置示例',
  });
}

async function getWorld(id) {
  const world = await findOrCreate(id);
  return world ? ok(clone(world)) : fail('没有找到这个世界。在线体验里只有内置的几个示例', 404);
}

async function getShared(s) {
  const scenario = scenarioOf(s);
  if (!scenario) return fail('没有找到这个分享。在线体验里的分享链接只在生成它的浏览器里有效', 404);
  const mine = await find(worldId(scenario.id));
  if (mine) return ok(shareView(mine));
  // 这个浏览器里没走过：给示例录制时的样子（走过的三条线）
  const rec = await loadScenario(scenario.id);
  return ok(shareView({ ...clone(rec.world), shareId: shareId(scenario.id) }));
}

async function move(body) {
  const world = await findOrCreate(body.id);
  if (!world) return fail('没有找到这个世界', 404);
  try {
    postArrival(world, moveTo(world, body.nodeId));
  } catch (err) {
    return fail(err.message || '不能走到这个节点');
  }
  return ok(save(world));
}

async function expand(body) {
  const world = await findOrCreate(body.id);
  if (!world) return fail('没有找到这个世界', 404);
  const node = world.nodes[body.nodeId];
  if (!node) return fail('没有这个节点', 404);
  if (node.status !== 'expanded' && node.status !== 'end') {
    node.status = 'end';
    node.endReason = DEMO_END;
    save(world);
  }
  return ok(clone(world));
}

async function react(body) {
  const world = await findOrCreate(body.id);
  if (!world) return fail('没有找到这个世界', 404);
  let result;
  try {
    result = reactWorld(world, body.nodeId, {
      verdict: body.verdict,
      ...(typeof body.facet === 'number' ? { facet: body.facet } : {}),
      ...(body.note ? { note: String(body.note) } : {}),
    });
  } catch (err) {
    return fail(err.message || '这次表态没能记下');
  }
  for (const hit of result.hits) {
    if (hit.rule === 'repeat') {
      world.messages.push({ role: 'assistant', kind: 'notice', text: `${hit.text}。这是你想要的吗？`, nodeId: body.nodeId, at: now() });
    }
    // 说“不行”之后，正式版会让模型补一条路；这里没有模型，把这条说明换成实际发生的事
    if (hit.rule === 'refuse') {
      hit.text = '你说这个不行。接入模型后，这里会补一条专门针对你最在意那一点的路；在线体验没有模型，不会补';
    }
  }
  // 沿主线走到了头，表态也和录的时候一样：这时要画像，给得出模型当时写的那张
  const rec = await loadScenario(scenarioOf(world.id).id);
  if (!world.portraitHinted && rec.portrait && result.node.visited && !result.node.children.length && sameAsTour(world, rec)) {
    world.portraitHinted = true;
    world.messages.push({
      role: 'assistant',
      kind: 'note',
      text: '这条线走到尽头了。想看看你这几次的反应说明什么，在对话里说“看看我的画像”。',
      at: now(),
    });
  }
  postArrival(world, result.node);
  return ok(save(world));
}

/** SSE：run 里每调一次 emit 就推一个事件 */
function sse(run) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event, data) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        await run(emit);
      } catch (err) {
        emit('error', { message: `示例数据加载失败：${err.message}` });
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

/** 出图之前说的第一句话：回放一个内置示例从对话到出图的过程 */
async function replayIntake(text, emit) {
  const scenario = matchScenario(text);
  const rec = await loadScenario(scenario.id);
  const ready = fresh(rec);
  const script = ready.messages;
  remove(ready.id);

  // 出图之前的世界：只有对话
  const world = { ...ready, stage: 'intake', nodes: {}, messages: [] };
  delete world.brief;
  delete world.rootId;
  delete world.currentId;
  const show = () => emit('world', { ...clone(world), updatedAt: now() });

  if (text.trim() !== rec.say) {
    world.messages.push({
      role: 'assistant',
      kind: 'note',
      text: `在线体验没有接入模型，读不了你写的话。下面回放内置示例「${scenario.label}」：这段对话和沙盘是事先用真实模型推演并录下来的。`,
      at: now(),
    });
  }
  for (let i = 0; i < script.length; i += 1) {
    const m = { ...script[i], at: now() };
    if (m.kind === 'note' && m.text.startsWith('开始推演')) {
      // 处境整理好了：起点落在沙盘上，再长出第一批选择
      world.messages.push(m);
      Object.assign(world, { stage: 'ready', brief: ready.brief, rootId: ready.rootId, currentId: ready.rootId, nodes: ready.nodes });
      show();
      emit('status', { text: '正在写你眼前的几个选择' });
      await sleep(1500);
      reveal(world, world.rootId);
      show();
      continue;
    }
    if (m.role === 'user') {
      await sleep(i === 0 ? 0 : 1300);
      world.messages.push(m);
      show();
      emit('status', { text: '正在读你说的话' });
      await sleep(900);
    } else {
      await sleep(350);
      world.messages.push(m);
      show();
    }
  }
  emit('done', save(world));
}

/** 出图之后说的话：没有模型，回一句说明。主线走完后要画像，给模型当时写的那张 */
async function replyReady(world, text, emit) {
  world.messages.push({ role: 'user', kind: 'text', text, at: now() });
  emit('world', save(world));
  emit('status', { text: '正在读你说的话' });
  await sleep(700);
  const rec = await loadScenario(scenarioOf(world.id).id);
  const say = (message) => world.messages.push({ role: 'assistant', at: now(), ...message });
  if (/画像|什么样的人/.test(text)) {
    if (rec.portrait && sameAsTour(world, rec)) {
      world.portrait = { ...rec.portrait, at: now() };
      say({ kind: 'portrait', text: '', portrait: world.portrait });
    } else {
      say({
        kind: 'text',
        text: `${NO_MODEL}，画像要由模型按你每次的表态来写。点页面顶部的“自动演示”，可以看主线走完之后模型写的那张画像。`,
      });
    }
  } else {
    say({
      kind: 'text',
      text: `${NO_MODEL}，这句话没有人读。接入模型之后，在这里可以让它评估一步、加一条路、纠正它对你的假设，没走过的路会按新的情况重画。现在可以接着在沙盘上走：点一座建筑，再点“前往这里”。`,
    });
  }
  emit('done', save(world));
}

function chat(body) {
  return sse(async (emit) => {
    const text = String(body?.text || '').trim();
    if (!text) {
      emit('error', { message: '请先说点什么' });
      return;
    }
    const world = body?.worldId ? await find(body.worldId) : null;
    if (world && world.stage === 'ready') await replyReady(world, text, emit);
    else await replayIntake(text, emit);
  });
}

async function handle(url, init) {
  const path = url.pathname.replace(/^.*\/api\/careermap\//, '');
  const body = init?.body ? JSON.parse(init.body) : {};
  switch (path) {
    case 'bootstrap':
      return bootstrap();
    case 'config':
      return ok({ name: '职途 Careermap', llmEnabled: true, model: '在线体验 · 内置示例' });
    case 'world':
      return getWorld(url.searchParams.get('id') || '');
    case 'world/shared':
      return getShared(url.searchParams.get('s') || '');
    case 'world/move':
      return move(body);
    case 'world/expand':
      return expand(body);
    case 'world/react':
      return react(body);
    case 'world/delete':
      remove(body.id);
      return ok({ traces: 0 });
    case 'world/branch':
    case 'world/more':
      return fail(`${NO_MODEL}，不能现场加路。在本地部署并接入模型之后可以用。`, 503);
    case 'chat/stream':
      return chat(body);
    case 'trace':
      return fail('在线体验不带模型的运行记录', 404);
    default:
      return fail(`在线体验里没有这个接口：${path}`, 404);
  }
}

export function installMockApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : input.url;
    const url = new URL(raw, location.href);
    if (!url.pathname.includes('/api/careermap/')) return realFetch(input, init);
    return handle(url, init).catch((err) => fail(err.message || '在线体验出错了', 500));
  };
}
