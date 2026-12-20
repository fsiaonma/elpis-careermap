import type { Scene, World, WorldNode } from '../../contracts/careermap.types';

/**
 * 分享出去的只读视图。只留“图”本身：选择、情境、走过的线。
 * 不含对话、事实、假设、红线、最怕的事、表态、画像、触发的规则、模型运行编号。
 * 用白名单拼出来，不是从完整的世界里删字段：以后世界里加了新的私人字段，默认不会被带出去。
 */

export const SHARE_NOTE = '这是别人分享的推演，只能看，不能操作。图上的文字可能提到他的一些情况。';

function sceneView(scene: Scene) {
  return {
    moment: scene.moment,
    cond: scene.cond,
    duration: scene.duration,
    place: scene.place,
    cause: scene.cause,
    ...(scene.tone ? { tone: scene.tone } : {}),
    weather: scene.weather,
    delta: scene.delta,
    // assumed 是内部标记，红线（crossed、crosses）不能带出去
    facets: scene.facets.map((f) => ({ topic: f.topic, text: f.text, dim: f.dim, change: f.change })),
  };
}

function nodeView(world: World, n: WorldNode) {
  return {
    id: n.id,
    parentId: n.parentId,
    depth: n.depth,
    kind: n.kind,
    round: n.round,
    title: n.title,
    summary: n.summary,
    category: n.category,
    look: n.look,
    ...(n.choice
      ? { choice: { label: n.choice.label, gain: n.choice.gain, giveUp: n.choice.giveUp, ...(n.choice.stance ? { stance: n.choice.stance } : {}) } }
      : {}),
    ...(n.scene ? { scene: sceneView(n.scene) } : {}),
    ...(n.insight ? { insight: n.insight } : {}),
    ...(n.gap ? { gap: n.gap } : {}),
    fromUser: n.fromUser,
    basis: n.basis,
    state: n.state,
    elapsedMonths: n.elapsedMonths,
    pos: n.pos,
    status: n.status === 'end' ? 'end' : 'sealed',
    ...(n.endReason ? { endReason: n.endReason } : {}),
    visited: n.visited,
    children: n.children.filter((id) => world.nodes[id]?.pos),
  };
}

export function shareView(world: World) {
  const nodes = Object.fromEntries(
    Object.values(world.nodes)
      .filter((n) => n.pos)
      .map((n) => [n.id, nodeView(world, n)]),
  );
  return {
    id: world.shareId,
    version: world.version,
    stage: 'ready',
    readonly: true,
    brief: { title: world.brief?.title || '', start: world.brief?.start || '' },
    rootId: world.rootId,
    currentId: world.currentId,
    nodes,
    note: SHARE_NOTE,
  };
}

export const PRIVACY_SHORT = '你说的话会发给模型用来推演，并保存在这个世界里，方便你用链接回来。不用于别的用途，可以随时删除。';

export const PRIVACY_FULL = [
  '你在这里说的话和做的选择，会：',
  '1. 发给模型服务商，用来写沙盘上的内容。',
  '2. 保存在这个世界里（服务器上的一个文件），这样你下次用链接回来能接着看。所以这里不能承诺“不保存”。',
  '3. 模型每次运行的完整记录也会保存，里面有你的对话和处境，只用来让你查看“AI 做了什么”。',
  '4. 不用于上面以外的任何用途。',
  '',
  '分享出去的链接是单独的编号，打开的是只读的图：看不到你的对话、你说的事实和不能动的事、你的表态和画像。',
  '但图上的文字（情境、选择）是按你的情况写的，可能会提到你的一些处境，分享之前自己先看一眼。',
  '',
  '随时可以点“删除这个世界”：保存的世界、分享链接和模型运行记录会一起删掉，删了就找不回来。',
].join('\n');
