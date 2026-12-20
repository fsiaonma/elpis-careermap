import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { LIMITS, validateCard, validateLead } from '../modules/careermap/careermap.validate';

const proposeBrief: SkillDefinition = {
  name: 'propose_brief',
  description:
    '缺的事有三件以上时用，只在出图前用一次：不逐条问，而是给用户一张“我对你的理解”卡片。known 写他已经说过的事；items 是还缺的每一件事，你先按最可能的情况替他填一个值，再给几个别的可能，用户点一下就能改。他确认后你再调用 start_world。',
  inputSchema: {
    type: 'object',
    properties: {
      lead: {
        type: 'string',
        description: `卡片前面的一句话：你听懂了什么，以及下面几项是你先猜的，最多 ${LIMITS.lead} 字`,
      },
      known: {
        type: 'array',
        items: { type: 'string' },
        description: `用户已经说过的事，逐条，最多 8 条，每条最多 ${LIMITS.fact} 字`,
      },
      items: {
        type: 'array',
        minItems: 3,
        maxItems: 6,
        description: '还缺的事，3 到 6 项，最会改变推演的排前面',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', description: `这一项是什么，如“城市”“想去的方向”“能花的时间”“家里的情况”，最多 ${LIMITS.cardLabel} 字` },
            value: { type: 'string', description: `你先猜的值，按这类人最常见的情况，最多 ${LIMITS.cardValue} 字` },
            options: {
              type: 'array',
              items: { type: 'string' },
              description: `别的可能，1 到 3 个，和 value 不同，每个最多 ${LIMITS.cardValue} 字`,
            },
          },
          required: ['label', 'value', 'options'],
        },
      },
    },
    required: ['known', 'items'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    if (world?.stage === 'ready') throw new Error('沙盘已经生成，不能再给卡片。用 ask_user、revise_brief 或 reply');
    if (!sink.canAsk) throw new Error('不能再问了。请根据已有的信息直接调用 start_world，缺的写进 assumptions');
    sink.action = { type: 'card', card: validateCard(input), lead: validateLead(input) };
    sink.finish();
    return { ok: true };
  },
};

export default proposeBrief;
