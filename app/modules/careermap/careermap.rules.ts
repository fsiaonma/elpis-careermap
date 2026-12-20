import type { Brief, Dim, DimValues, Hit, Weather, World, WorldEvent, WorldNode } from '../../contracts/careermap.types';
import { DIMS } from '../../contracts/careermap.types';

/**
 * v3 的五条规则。全是纯函数，不调用模型：给定世界、给定表态，触发与否、结果是什么都是固定的。
 * 每条触发时返回一个 Hit，里面写明原因，界面上原样显示。
 *
 *   外来的事  plannedOutside   这个选择后面的情境里要不要有一个是“外面发生了一件事”
 *   越线      crossedLimits    情境的状态低于用户红线要求的水平
 *   吃紧      strain           状态在最低一档，或同一维度连着两个情境在降
 *   不接受    onRefuse         用户点了“不行”
 *   反复      repeated         同一维度上两次说“勉强”或“不行”
 */

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const dimName = (id: Dim) => DIMS.find((d) => d.id === id)?.name || id;

/** 从起点到这个节点经过的节点（含自己） */
function lineOf(world: World, id: string): WorldNode[] {
  const line: WorldNode[] = [];
  let n: WorldNode | undefined = world.nodes[id];
  while (n) {
    line.unshift(n);
    n = n.parentId ? world.nodes[n.parentId] : undefined;
  }
  return line;
}

/** 这条线上、在 node 之前最近的一个情境 */
function previousScene(world: World, node: WorldNode): WorldNode | undefined {
  const line = lineOf(world, node.id).filter((n) => n.kind === 'scene' && n.id !== node.id);
  return line[line.length - 1];
}

/* ───────────── 情境的天气和状态 ───────────── */

const clamp2 = (n: number) => Math.min(Math.max(n, -2), 2);

/** 把变了的几件事按维度相加，每个维度限制在 ±2 */
export function sumDelta(facets: { dim: Dim; change: number }[]): DimValues {
  const delta = Object.fromEntries(DIMS.map((d) => [d.id, 0])) as DimValues;
  for (const f of facets) delta[f.dim] += f.change;
  for (const d of DIMS) delta[d.id] = clamp2(delta[d.id]);
  return delta;
}

/** 升的多是晴，降得多是雨，其余多云：各维度变化之和 ≥ 1 为晴，≤ -2 为雨 */
export function weatherOf(delta: DimValues): Weather {
  const sum = Object.values(delta).reduce((a, b) => a + b, 0);
  if (sum >= 1) return 'sun';
  if (sum <= -2) return 'rain';
  return 'cloud';
}

/* ───────────── 外来的事 ───────────── */

/**
 * 这个选择后面的情境里，要不要有一个来由是“外面发生了一件事”，是好事还是坏事。
 * 第一轮没有；这个选择的上一个情境就是外来的事时没有；其余约四成，好坏各半。
 * 只取决于世界编号和选择的编号，所以同一个世界里结果固定。
 */
export function plannedOutside(world: World, choice: WorldNode): WorldEvent['tone'] | null {
  if (choice.round <= 1) return null;
  const before = previousScene(world, choice);
  if (before?.scene?.cause === 'outside') return null;
  const h = hash(`${world.id}:${choice.id}`);
  if (h % 5 >= 2) return null;
  return (h >>> 9) % 2 === 0 ? 'good' : 'bad';
}

/* ───────────── 越线 ───────────── */

/**
 * 情境越过了哪几条红线。带维度的按状态算：状态低于 floor 就是越过；
 * 不带维度的看模型标出的序号（crosses），只认确实存在、且不带维度的那几条。
 */
export function crossedLimits(brief: Brief | undefined, state: DimValues, crosses: number[] = []): string[] {
  const limits = brief?.limits || [];
  const out: string[] = [];
  limits.forEach((limit, i) => {
    if (limit.dim) {
      if (state[limit.dim] < (limit.floor ?? 3)) out.push(limit.text);
    } else if (crosses.includes(i)) {
      out.push(limit.text);
    }
  });
  return out;
}

/* ───────────── 吃紧 ───────────── */

/**
 * 这个情境让哪个维度吃紧了，没有则返回 null。
 * 命中条件任一：状态在第 1 档（用户开场说已经吃紧的维度，第 2 档及以下就算）；
 * 这条线上前一个情境在这个维度也是降，这个情境又降。
 * 多个维度命中时取状态最低的，并列按维度顺序。
 */
export function strain(world: World, scene: WorldNode): Hit | null {
  if (scene.kind !== 'scene' || !scene.scene) return null;
  const strained = new Set(world.brief?.strained || []);
  const before = previousScene(world, scene);
  let best: { dim: Dim; level: number; why: string } | null = null;
  for (const d of DIMS) {
    const level = scene.state[d.id];
    let why = '';
    if (level <= 1) why = `${d.name}已经在最低一档`;
    else if (strained.has(d.id) && level <= 2) why = `${d.name}你说过已经吃紧，这里又降到了第 ${level} 档`;
    else if (before?.scene && before.scene.delta[d.id] < 0 && scene.scene.delta[d.id] < 0) {
      why = `${d.name}已经连着两段在降`;
    }
    if (why && (!best || level < best.level)) best = { dim: d.id, level, why };
  }
  if (!best) return null;
  return { rule: 'strain', dim: best.dim, text: `${best.why}，所以后面的选择里要有一条是修复它的` };
}

/* ───────────── 表态相关 ───────────── */

/**
 * 一次表态落在哪个维度上：用户选了最在意的那一点就用它的维度；没选取降得最多的那一条。
 * 都没有降的（或没有这样的变化）返回 null。
 */
export function reactionDim(scene: WorldNode): Dim | null {
  const facets = scene.scene?.facets || [];
  const picked = scene.reaction?.facet;
  if (picked !== undefined && facets[picked]) return facets[picked].dim;
  const worst = [...facets].filter((f) => f.change < 0).sort((a, b) => a.change - b.change)[0];
  return worst ? worst.dim : null;
}

/** 用户点了“不行”：要不要补一条路，补什么。已经补过（hits 里有 refuse）就不再补 */
export function onRefuse(scene: WorldNode): Hit | null {
  if (scene.reaction?.verdict !== 'no') return null;
  if (scene.hits?.some((h) => h.rule === 'refuse')) return null;
  const dim = reactionDim(scene);
  const facet = scene.reaction.facet !== undefined ? scene.scene?.facets[scene.reaction.facet] : undefined;
  const about = facet ? facet.topic : dim ? dimName(dim) : '这个情境里最让你难受的那件事';
  return {
    rule: 'refuse',
    ...(dim ? { dim } : {}),
    text: `你说这个不行，后面的选择里调整和调头的排在前面，另外补了一条专门针对“${about}”的路`,
  };
}

/**
 * 这条线上，用户在同一个维度上第二次说“勉强”或“不行”时，返回提醒。
 * 只在这次表态让某个维度正好数到 2 时触发，之后不再重复。
 */
export function repeated(world: World, scene: WorldNode): Hit | null {
  if (!scene.reaction || scene.reaction.verdict === 'ok') return null;
  const mine = reactionDim(scene);
  if (!mine) return null;
  const count = lineOf(world, scene.id).filter(
    (n) => n.kind === 'scene' && n.reaction && n.reaction.verdict !== 'ok' && reactionDim(n) === mine,
  ).length;
  if (count !== 2) return null;
  return {
    rule: 'repeat',
    dim: mine,
    text: `我注意到这条线上你两次在“${dimName(mine)}”上说了勉强或不行`,
  };
}
