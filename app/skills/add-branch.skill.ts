import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { LIMITS } from '../modules/careermap/careermap.validate';
import { capacity } from '../modules/careermap/careermap.world';

const addBranch: SkillDefinition = {
  name: 'add_branch',
  description:
    '用户提出了一个图上没有的想法，在小人当前所在的节点下面加上。小人在起点或情境上时，加的是一个“选择”（“如果我先去读个研呢”）；小人在某个选择上时，加的是一种“日子”（“要是公司撑不住了呢”“我担心身体吃不消”）。只描述用户的想法，具体内容由另一个 Agent 生成。',
  inputSchema: {
    type: 'object',
    properties: {
      idea: { type: 'string', description: `用户想加的这条路，一句话，最多 ${LIMITS.idea} 字` },
    },
    required: ['idea'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    const current = world?.currentId ? world.nodes[world.currentId] : undefined;
    if (!world || world.stage !== 'ready' || !current) throw new Error('沙盘还没有生成，不能加路。先用 start_world');
    const idea = String((input as { idea?: unknown })?.idea ?? '').trim();
    if (!idea) throw new Error('idea 不能为空');
    if (Array.from(idea).length > LIMITS.idea) throw new Error(`idea 最多 ${LIMITS.idea} 个字`);
    const room = capacity(world, current);
    if (room.max <= 0) throw new Error(`当前节点不能再加路：${room.reason}。用 reply 把这个原因告诉用户`);
    sink.action = { type: 'branch', idea };
    sink.finish();
    return { ok: true };
  },
};

export default addBranch;
