import * as crypto from 'crypto';
import type {
  Brief,
  Choice,
  DimValues,
  Dim,
  Facet,
  Hit,
  Look,
  Place,
  Reaction,
  Scene,
  Stance,
  World,
  WorldEvent,
  WorldNode,
} from '../../contracts/careermap.types';
import { DIMS, DURATIONS, WORLD_LIMITS, WORLD_VERSION } from '../../contracts/careermap.types';
import { layoutTree } from './careermap.layout';
import { crossedLimits, onRefuse, repeated, strain, sumDelta, weatherOf } from './careermap.rules';

/**
 * 世界的规则。这里全是不调用模型的纯逻辑：
 * 状态和时间怎么累计、哪个节点会发生事件、节点什么时候在沙盘上露面、上限在哪里。
 * 模型只提供节点的内容（NodeDraft），其余都由这里决定。
 */

/** 模型提交、已通过校验的一个节点 */
export interface NodeDraft {
  title: string;
  summary: string;
  category: string;
  look: Look;
  fromUser: boolean;
  insight?: string;
  gap?: string[];
  jobKeyword?: string;
  end: boolean;
  choice: Choice;
}

export const START_LEVEL = 3;

const newId = (prefix: string, bytes: number) => `${prefix}${crypto.randomBytes(bytes).toString('hex')}`;

export function newWorld(): World {
  const now = new Date().toISOString();
  return {
    id: newId('', 5),
    version: WORLD_VERSION,
    shareId: newId('s', 6),
    stage: 'intake',
    messages: [],
    askRounds: 0,
    intake: { limitAsked: false, limitWithheld: false, withheld: [] },
    leans: [],
    nodes: {},
    runIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** 处境确定后建起点。起点就是“现在”，每个维度都在中间一档 */
export function createRoot(world: World, brief: Brief): WorldNode {
  const state = Object.fromEntries(DIMS.map((d) => [d.id, START_LEVEL])) as DimValues;
  const root: WorldNode = {
    id: newId('n', 3),
    parentId: null,
    depth: 0,
    kind: 'start',
    round: 0,
    title: brief.start,
    summary: brief.question,
    category: '现在',
    look: 'crossroad',
    fromUser: true,
    basis: 'told',
    state,
    elapsedMonths: 0,
    pos: { x: 0, z: 0 },
    status: 'sealed',
    visited: true,
    children: [],
  };
  world.brief = brief;
  world.stage = 'ready';
  world.nodes = { [root.id]: root };
  world.rootId = root.id;
  world.currentId = root.id;
  return root;
}

/** 从起点到这个节点经过的所有节点 */
export function lineTo(world: World, nodeId: string): WorldNode[] {
  const line: WorldNode[] = [];
  let node: WorldNode | undefined = world.nodes[nodeId];
  while (node) {
    line.unshift(node);
    node = node.parentId ? world.nodes[node.parentId] : undefined;
  }
  return line;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * 走到这个节点时要不要发生一件事。由程序决定，模型不参与：
 * 起点和第一步不发生；上一个节点刚发生过就不再发生；其余约四成发生，好事坏事各半。
 * 只取决于世界编号和节点编号，所以同一个世界里结果固定。
 */
export function plannedEvent(world: World, node: WorldNode): WorldEvent['tone'] | null {
  if (node.depth <= 1) return null;
  const parent = node.parentId ? world.nodes[node.parentId] : undefined;
  if (parent?.event) return null;
  const h = hash(`${world.id}:${node.id}`);
  if (h % 5 >= 2) return null;
  return (h >>> 9) % 2 === 0 ? 'good' : 'bad';
}

/** 已经在沙盘上露面的节点数 */
export function shownCount(world: World): number {
  return Object.values(world.nodes).filter((n) => n.pos).length;
}

/** 这个节点现在还能再长出几个子节点。max 为 0 时 reason 说明原因 */
export function capacity(world: World, node: WorldNode): { min: number; max: number; reason?: string } {
  if (node.status === 'end') return { min: 0, max: 0, reason: node.endReason || '这条线到这里为止' };
  // v3：一条线最多 maxRounds 轮；最后一轮的情境后面不再长选择
  if (node.kind === 'scene' && node.round >= WORLD_LIMITS.maxRounds) {
    return { min: 0, max: 0, reason: `一条线最多走 ${WORLD_LIMITS.maxRounds} 轮，推演到这里为止` };
  }
  const left = WORLD_LIMITS.maxTotalNodes - Object.keys(world.nodes).length;
  const room = WORLD_LIMITS.maxChildren - node.children.length;
  const most = node.kind === 'choice' ? WORLD_LIMITS.maxScenes : 4;
  const max = Math.min(most, left, room);
  if (max <= 0) {
    return { min: 0, max: 0, reason: left <= 0 ? '这个世界已经足够大，推演到这里为止' : '这个节点下面的路已经够多了' };
  }
  return { min: Math.min(2, max), max };
}

const clampLevel = (n: number) => Math.min(Math.max(n, 1), 5);

/** 把模型写好的节点挂到 parent 下面：累计状态和时间、定依据、定是否到头。此时还不分配位置 */
export function addChildren(world: World, parentId: string, drafts: NodeDraft[], custom = false): WorldNode[] {
  const parent = world.nodes[parentId];
  if (!parent) throw new Error(`没有这个节点：${parentId}`);
  const added: WorldNode[] = [];
  for (const draft of drafts) {
    const months = DURATIONS.find((d) => d.id === draft.choice.duration)?.months || 12;
    const state = Object.fromEntries(
      DIMS.map((d) => [d.id, clampLevel(parent.state[d.id] + (draft.choice.delta[d.id] || 0))]),
    ) as DimValues;
    const depth = parent.depth + 1;
    const atLimit = depth >= WORLD_LIMITS.maxDepth;
    const node: WorldNode = {
      id: newId('n', 3),
      parentId,
      depth,
      kind: 'choice',
      round: parent.round + 1,
      title: draft.title,
      summary: draft.summary,
      category: draft.category,
      look: draft.look,
      choice: draft.choice,
      fromUser: draft.fromUser,
      basis: draft.fromUser ? 'told' : 'guess',
      state,
      elapsedMonths: parent.elapsedMonths + months,
      status: atLimit || draft.end ? 'end' : 'sealed',
      visited: false,
      children: [],
      ...(draft.insight ? { insight: draft.insight } : {}),
      ...(draft.gap?.length ? { gap: draft.gap } : {}),
      ...(draft.jobKeyword ? { jobKeyword: draft.jobKeyword } : {}),
      ...(custom ? { custom: true } : {}),
      ...(atLimit
        ? { endReason: `一条线最多走 ${WORLD_LIMITS.maxDepth} 步，推演到这里为止` }
        : draft.end
          ? { endReason: '这条线在这里告一段落' }
          : {}),
    };
    world.nodes[node.id] = node;
    parent.children.push(node.id);
    added.push(node);
  }
  return added;
}

/** 按当前已经露面的节点重排整座沙盘。同一棵树每次排出来的结果相同 */
export function relayout(world: World) {
  if (!world.rootId) return;
  const shown = Object.values(world.nodes).filter((n) => n.pos);
  const positions = layoutTree(
    shown.map((n) => ({ id: n.id, children: n.children })),
    world.rootId,
  );
  for (const n of shown) n.pos = positions.get(n.id) || n.pos;
}

/**
 * 让一个已经走到的节点的子节点在沙盘上露面，并重排沙盘给它们腾地方。
 * 露面的节点超过上限时，这个节点改为到头。返回这次新露面的节点。
 */
export function reveal(world: World, nodeId: string): WorldNode[] {
  const node = world.nodes[nodeId];
  if (!node || !node.visited || !node.pos) return [];
  // v3：走进一个情境之后，表了态，它后面的选择才露面
  if (node.kind === 'scene' && !node.reaction) return [];
  const hidden = node.children.map((id) => world.nodes[id]).filter((c) => c && !c.pos);
  if (!hidden.length) return [];

  if (shownCount(world) + hidden.length > WORLD_LIMITS.maxNodes) {
    node.status = 'end';
    node.endReason = `这个世界已经长到 ${WORLD_LIMITS.maxNodes} 个节点，推演到这里为止。可以回到前面的节点看别的路`;
    return [];
  }
  for (const c of hidden) c.pos = { x: 0, z: 0 };
  relayout(world);
  return hidden;
}

/** 小人走到一个节点 */
export function moveTo(world: World, nodeId: string): WorldNode {
  const node = world.nodes[nodeId];
  if (!node) throw new Error('没有这个节点');
  if (!node.pos) throw new Error('这个节点还没有露面，不能直接走过去');
  node.visited = true;
  world.currentId = node.id;
  reveal(world, node.id);
  return node;
}

/** 删掉一个节点和它下面的所有节点 */
function removeSubtree(world: World, nodeId: string) {
  const node = world.nodes[nodeId];
  if (!node) return;
  for (const child of [...node.children]) removeSubtree(world, child);
  const parent = node.parentId ? world.nodes[node.parentId] : undefined;
  if (parent) parent.children = parent.children.filter((id) => id !== nodeId);
  delete world.nodes[nodeId];
}

/**
 * 处境改了之后作废旧内容：
 * 当前节点下面没走过的路全部删掉；别处预先生成、还没露面的节点也删掉。
 * 走过的线和已经露面的节点保留。返回删掉的节点数。
 */
export function discardStale(world: World, currentId: string): number {
  const before = Object.keys(world.nodes).length;
  const current = world.nodes[currentId];
  if (current) {
    for (const id of [...current.children]) {
      if (!world.nodes[id]?.visited) removeSubtree(world, id);
    }
  }
  for (const node of Object.values(world.nodes)) {
    if (world.nodes[node.id] && !node.pos) removeSubtree(world, node.id);
  }
  for (const node of Object.values(world.nodes)) {
    if (node.children.length === 0 && (node.status === 'expanded' || node.status === 'failed')) {
      node.status = 'sealed';
      delete node.event;
      delete node.eventTold;
      delete node.error;
    }
  }
  relayout(world);
  return before - Object.keys(world.nodes).length;
}

/* ───────────── v3：选择与情境 ───────────── */

/** 模型提交、已通过校验的一个情境 */
export interface SceneDraft {
  title: string;
  category: string;
  moment: string;
  cond: string;
  duration: Scene['duration'];
  place: Place;
  facets: Facet[];
  cause: 'path' | 'outside';
  crosses: number[];
}

/** 模型提交、已通过校验的一个选择（情境或起点后面的） */
export interface ChoiceDraft {
  title: string;
  summary: string;
  category: string;
  look: Look;
  fromUser: boolean;
  insight?: string;
  gap?: string[];
  jobKeyword?: string;
  end: boolean;
  label: string;
  gain: string[];
  giveUp: string[];
  stance: Stance;
  mend?: Dim;
}

function checkParent(parent: WorldNode, want: 'choice' | 'scene') {
  const ok = want === 'scene' ? parent.kind === 'choice' : parent.kind === 'start' || parent.kind === 'scene';
  if (!ok) {
    throw new Error(`${want === 'scene' ? '情境' : '选择'}不能挂在${parent.kind === 'choice' ? '选择' : parent.kind === 'scene' ? '情境' : '起点'}后面`);
  }
}

/**
 * 把情境挂到一个选择下面。时间和状态的变化在这里发生：
 * 状态 = 选择的状态 + 这个情境里变了的几件事（按维度相加，限制 ±2，再限制在 1 到 5 档）。
 * 此时还不分配位置；外来的事也在这里按 cause 记下。
 */
export function addScenes(
  world: World,
  parentId: string,
  drafts: SceneDraft[],
  tone: WorldEvent['tone'] | null = null,
  custom = false,
): WorldNode[] {
  const parent = world.nodes[parentId];
  if (!parent) throw new Error(`没有这个节点：${parentId}`);
  checkParent(parent, 'scene');
  const added: WorldNode[] = [];
  for (const draft of drafts) {
    const months = DURATIONS.find((d) => d.id === draft.duration)?.months || 12;
    const delta = sumDelta(draft.facets);
    const state = Object.fromEntries(
      DIMS.map((d) => [d.id, clampLevel(parent.state[d.id] + delta[d.id])]),
    ) as DimValues;
    const scene: Scene = {
      moment: draft.moment,
      cond: draft.cond,
      duration: draft.duration,
      place: draft.place,
      facets: draft.facets,
      cause: draft.cause,
      ...(draft.cause === 'outside' && tone ? { tone } : {}),
      crosses: draft.crosses,
      delta,
      weather: weatherOf(delta),
      crossed: crossedLimits(world.brief, state, draft.crosses),
    };
    const hits: Hit[] = [];
    if (scene.crossed.length) {
      hits.push({ rule: 'cross', text: `越过了你说的不能动的：${scene.crossed.join('；')}` });
    }
    if (draft.cause === 'outside') {
      hits.push({ rule: 'outside', text: tone === 'good' ? '这一段里有一件外面发生的好事' : '这一段里有一件外面发生的坏事' });
    }
    const node: WorldNode = {
      id: newId('n', 3),
      parentId,
      depth: parent.depth + 1,
      kind: 'scene',
      round: parent.round,
      title: draft.title,
      summary: draft.moment,
      category: draft.category,
      look: 'crossroad',
      scene,
      fromUser: custom,
      basis: custom ? 'told' : 'guess',
      state,
      elapsedMonths: parent.elapsedMonths + months,
      status: 'sealed',
      visited: false,
      children: [],
      ...(hits.length ? { hits } : {}),
      ...(custom ? { custom: true } : {}),
    };
    world.nodes[node.id] = node;
    parent.children.push(node.id);
    added.push(node);
  }
  // 吃紧要在节点挂上之后才能看前一个情境，所以放在最后算
  for (const node of added) {
    const hit = strain(world, node);
    if (hit) node.hits = [...(node.hits || []), hit];
  }
  return added;
}

/**
 * 把选择挂到起点或情境下面。选择本身不改变状态也不花时间，
 * 所以状态和时间都从父节点原样带下来。
 */
export function addChoices(world: World, parentId: string, drafts: ChoiceDraft[], custom = false): WorldNode[] {
  const parent = world.nodes[parentId];
  if (!parent) throw new Error(`没有这个节点：${parentId}`);
  checkParent(parent, 'choice');
  const added: WorldNode[] = [];
  for (const draft of drafts) {
    const round = parent.round + 1;
    const atLimit = round >= WORLD_LIMITS.maxRounds;
    const node: WorldNode = {
      id: newId('n', 3),
      parentId,
      depth: parent.depth + 1,
      kind: 'choice',
      round,
      title: draft.title,
      summary: draft.summary,
      category: draft.category,
      look: draft.look,
      choice: {
        label: draft.label,
        gain: draft.gain,
        giveUp: draft.giveUp,
        stance: draft.stance,
        ...(draft.mend ? { mend: draft.mend } : {}),
      } as Choice,
      fromUser: draft.fromUser,
      basis: draft.fromUser ? 'told' : 'guess',
      state: { ...parent.state },
      elapsedMonths: parent.elapsedMonths,
      status: 'sealed',
      visited: false,
      children: [],
      ...(draft.insight ? { insight: draft.insight } : {}),
      ...(draft.gap?.length ? { gap: draft.gap } : {}),
      ...(draft.jobKeyword ? { jobKeyword: draft.jobKeyword } : {}),
      ...(custom ? { custom: true } : {}),
    };
    // 最后一轮的选择后面还有一批情境，到情境才算到头；这里只记轮数
    if (atLimit && draft.end) node.status = 'end';
    world.nodes[node.id] = node;
    parent.children.push(node.id);
    added.push(node);
  }
  return added;
}

/** 一个情境后面的选择里，哪些是调整或调头（“不接受”时要标出的） */
export function turnChoices(world: World, sceneId: string): WorldNode[] {
  const scene = world.nodes[sceneId];
  if (!scene) return [];
  return scene.children
    .map((id) => world.nodes[id])
    .filter((n) => n && n.choice && n.choice.stance && n.choice.stance !== 'on');
}

export interface ReactResult {
  node: WorldNode;
  /** 这次表态新触发的规则 */
  hits: Hit[];
  /** 后面的选择是否因为这次表态才露面 */
  revealed: WorldNode[];
  /** “不接受”触发后，要补的那条路的说明（交给 world/branch 的生成）；没触发为 null */
  refuse: Hit | null;
}

/**
 * 用户对一个情境表态（或改表态）。表态之后：
 * 小人已经走进这个情境的，它后面的选择露面；
 * 点了“不行”，记下要补一条路；同一维度第二次勉强或不行，记下提醒。
 * 改表态不重写已经长出的路，只更新记录；同一条规则不会重复记。
 */
export function react(
  world: World,
  sceneId: string,
  input: { verdict: Reaction['verdict']; facet?: number; note?: string },
): ReactResult {
  const node = world.nodes[sceneId];
  if (!node || node.kind !== 'scene' || !node.scene) throw new Error('只能对情境表态');
  if (!node.pos) throw new Error('这个情境还没有露面，不能表态');
  if (!['ok', 'hard', 'no'].includes(input.verdict)) throw new Error('态度只能是能接受、有点勉强、不行');
  const facets = node.scene.facets;
  if (input.facet !== undefined && !(Number.isInteger(input.facet) && input.facet >= 0 && input.facet < facets.length)) {
    throw new Error('最在意的那一点不在这个情境里');
  }
  const note = String(input.note || '').trim().slice(0, 60);
  node.reaction = {
    verdict: input.verdict,
    ...(input.facet !== undefined ? { facet: input.facet } : {}),
    ...(note ? { note } : {}),
    at: new Date().toISOString(),
  };

  const fresh: Hit[] = [];
  const have = (rule: Hit['rule']) => node.hits?.some((h) => h.rule === rule);
  const refuse = onRefuse(node);
  if (refuse) fresh.push(refuse);
  if (!have('repeat')) {
    const again = repeated(world, node);
    if (again) fresh.push(again);
  }
  if (fresh.length) node.hits = [...(node.hits || []), ...fresh];

  const revealed = node.visited ? reveal(world, node.id) : [];
  return { node, hits: fresh, revealed, refuse: refuse || null };
}

/** 红线变了之后，重算每个已有情境越过了哪几条，并更新对应的触发记录 */
export function recomputeCrossed(world: World) {
  for (const n of Object.values(world.nodes)) {
    if (n.kind !== 'scene' || !n.scene) continue;
    n.scene.crossed = crossedLimits(world.brief, n.state, n.scene.crosses);
    const rest = (n.hits || []).filter((h) => h.rule !== 'cross');
    const hits: Hit[] = n.scene.crossed.length
      ? [{ rule: 'cross', text: `越过了你说的不能动的：${n.scene.crossed.join('；')}` }, ...rest]
      : rest;
    if (hits.length) n.hits = hits;
    else delete n.hits;
  }
}
