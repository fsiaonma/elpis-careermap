import type { Dim, Verdict, World, WorldNode } from '../../contracts/careermap.types';
import { DIMS } from '../../contracts/careermap.types';
import { reactionDim } from './careermap.rules';

/**
 * 画像的依据。数出来的部分由程序负责，主持人只负责把它写成话。
 * 全部表态都算（不限当前这条线）：用户在哪些情境上说过什么。
 */

export const PORTRAIT_MIN = 3;

export interface Signal {
  id: string;
  title: string;
  verdict: Verdict;
  /** 最在意的那一点（话题），没选为空 */
  facet: string;
  note: string;
  dim: Dim | null;
  /** 这个情境在这个维度上是降的 */
  fell: boolean;
}

export function reactions(world: World): WorldNode[] {
  return Object.values(world.nodes)
    .filter((n) => n.kind === 'scene' && n.reaction && n.pos)
    .sort((a, b) => (a.reaction?.at || '').localeCompare(b.reaction?.at || ''));
}

export function signals(world: World): Signal[] {
  return reactions(world).map((n) => {
    const dim = reactionDim(n);
    const facet = n.reaction?.facet !== undefined ? n.scene?.facets[n.reaction.facet]?.topic || '' : '';
    return {
      id: n.id,
      title: n.title,
      verdict: n.reaction?.verdict as Verdict,
      facet,
      note: n.reaction?.note || '',
      dim,
      fell: dim ? (n.scene?.delta[dim] || 0) < 0 : false,
    };
  });
}

export interface Tally {
  total: number;
  /** 每个维度上：不行几次、勉强几次、降的时候说能接受几次 */
  byDim: { dim: Dim; name: string; no: number; hard: number; okWhenFell: number }[];
}

export function tally(world: World): Tally {
  const list = signals(world);
  const byDim = DIMS.map((d) => {
    const mine = list.filter((s) => s.dim === d.id);
    return {
      dim: d.id,
      name: d.name,
      no: mine.filter((s) => s.verdict === 'no').length,
      hard: mine.filter((s) => s.verdict === 'hard').length,
      okWhenFell: mine.filter((s) => s.verdict === 'ok' && s.fell).length,
    };
  }).filter((x) => x.no || x.hard || x.okWhenFell);
  return { total: list.length, byDim };
}

/** 每一轮走了哪个选择、没走哪些（只看走过的线上的选择） */
export function picks(world: World): { round: number; took: string; passed: string[] }[] {
  const out: { round: number; took: string; passed: string[] }[] = [];
  for (const n of Object.values(world.nodes)) {
    if (n.kind !== 'choice' || !n.visited || !n.parentId) continue;
    const parent = world.nodes[n.parentId];
    const passed = parent.children.map((id) => world.nodes[id]).filter((c) => c && c.id !== n.id && c.pos).map((c) => c.title);
    out.push({ round: n.round, took: n.title, passed });
  }
  return out.sort((a, b) => a.round - b.round);
}
