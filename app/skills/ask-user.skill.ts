import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { LIMITS, validateLead, validateQuestions } from '../modules/careermap/careermap.validate';

const askUser: SkillDefinition = {
  name: 'ask_user',
  description:
    '问用户一个问题，一次只问一件，只问会改变结果的。出图前用来补事实、问红线、出小场景二选一题、问最怕什么（用 kind 区分）。能给选项就给 2 到 4 个，用户点一下就算回答，也可以自己打字。缺的事有三件以上时改用 propose_brief。出图后用户的补充没说清楚时也可以用。',
  inputSchema: {
    type: 'object',
    properties: {
      lead: {
        type: 'string',
        description: `问题前面的一句话：你听懂了什么、为什么要问这一件，如“两个 offer 我大致明白了，只差一件事”，最多 ${LIMITS.lead} 字`,
      },
      questions: {
        type: 'array',
        minItems: 1,
        maxItems: 1,
        items: {
          type: 'object',
          properties: {
            q: { type: 'string', description: `问题，最多 ${LIMITS.ask} 字` },
            kind: { type: 'string', enum: ['fact', 'limit', 'lean', 'fear'], description: 'fact 事实题；limit 红线题（什么不能动）；lean 小场景二选一；fear 最怕什么' },
            about: { type: 'string', description: `这一问是关于什么的，几个字，如“红线”“A 的待遇”，最多 ${LIMITS.about} 字` },
            personal: { type: 'boolean', description: '问的是家人、伴侣、健康、存款这类私人情况时填 true，程序会加“不想说”选项' },
            options: {
              type: 'array',
              items: { type: 'string' },
              description: `快捷选项，不给或给 2 到 4 个，每个最多 ${LIMITS.option} 字`,
            },
          },
          required: ['q'],
        },
      },
    },
    required: ['questions'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    if (!sink.canAsk) {
      throw new Error(
        world?.stage === 'ready'
          ? '已经连续追问两次了，这次不要再问。按你的理解用 revise_brief、add_branch 或 reply 处理'
          : '不能再追问了。请根据已有的信息直接调用 start_world，缺的信息按最常见的情况处理',
      );
    }
    // 一次只问一件：多写的问题不要
    sink.action = { type: 'ask', questions: validateQuestions(input).slice(0, 1), lead: validateLead(input) };
    sink.finish();
    return { ok: true };
  },
};

export default askUser;
