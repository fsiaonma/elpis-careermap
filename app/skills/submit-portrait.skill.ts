import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { PORTRAIT_MIN, reactions } from '../modules/careermap/careermap.portrait';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { knownText, LIMITS, validatePortrait } from '../modules/careermap/careermap.validate';

const submitPortrait: SkillDefinition = {
  name: 'submit_portrait',
  description:
    '用户要看“画像”时用：根据他在情境上的表态（输入里的 signals 和 tally），写 2 到 4 句话，说这几次反应说明他更在意什么。每一句必须指向图上具体的节点（from 填节点编号）。不给人贴类型标签。表态不足三次时会被拒绝，这时改用 reply 告诉他还差几次。',
  inputSchema: {
    type: 'object',
    properties: {
      lines: {
        type: 'array',
        minItems: 2,
        maxItems: 4,
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', description: `一句话，从“你这几次的反应”说起，最多 ${LIMITS.portraitLine} 字` },
            from: { type: 'array', items: { type: 'string' }, description: '这句话依据的节点编号（signals 里的 id），至少一个' },
          },
          required: ['text', 'from'],
        },
      },
      gap: {
        type: 'string',
        description: `说的和选的不一样的地方：他开场说最在意的，和表态里反复在意的对不上时写一句，最多 ${LIMITS.portraitGap} 字；对得上就不填`,
      },
      ask: { type: 'string', description: `留给他的一个问题，不下结论，最多 ${LIMITS.portraitAsk} 字` },
    },
    required: ['lines', 'ask'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    if (!world || world.stage !== 'ready') throw new Error('沙盘还没有生成，没有画像可给');
    const done = reactions(world);
    if (done.length < PORTRAIT_MIN) {
      throw new Error(`他只表过 ${done.length} 次态，不足 ${PORTRAIT_MIN} 次，不给画像。用 reply 告诉他还差 ${PORTRAIT_MIN - done.length} 次`);
    }
    const said = world.messages.filter((m) => m.role === 'user').map((m) => m.text);
    const portrait = validatePortrait(input, new Set(Object.values(world.nodes).filter((n) => n.pos).map((n) => n.id)), knownText(world.brief, said));
    sink.action = { type: 'portrait', portrait };
    sink.finish();
    return { ok: true };
  },
};

export default submitPortrait;
