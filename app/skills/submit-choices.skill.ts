import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { DIMS, LOOKS } from '../contracts/careermap.types';
import { builderSink, MAX_SUBMIT_FAILURES } from '../modules/careermap/careermap.sink';
import { LIMITS, validateChoices } from '../modules/careermap/careermap.validate';

const submitChoices: SkillDefinition = {
  name: 'submit_choices',
  description:
    '提交这次写好的选择。程序会校验：数量、字数、每个选择必须同时有 gain 和 giveUp、不能编造金额和比例、不能给成功概率、一批里既要有接着走的也要有调整或调头的。校验不过会返回具体原因，按原因修改后把全部节点重新提交一次。',
  inputSchema: {
    type: 'object',
    properties: {
      notice: {
        type: 'string',
        description: `只有输入里 need.notice 为 true 时才可以填，而且只在确实看出问题时填：用户一路的选择、表态和他说在意的事对不上，或者他一直在回避某件事。一句话，最多 ${LIMITS.notice} 字`,
      },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: `选择的名称，最多 ${LIMITS.title} 字` },
            summary: { type: 'string', description: `做了这个选择之后的处境，最多 ${LIMITS.summary} 字` },
            category: { type: 'string', description: `类别，最多 ${LIMITS.category} 字，如 offer、岗位、公司、城市、学习、家庭、创业` },
            look: { type: 'string', enum: LOOKS.map((l) => l.id), description: '外观' },
            fromUser: { type: 'boolean', description: '这个选项是不是用户自己提到的' },
            insight: {
              type: 'string',
              description: `你可能没想到的：这个选择的二阶影响，或被忽略的软性条件，一句话，最多 ${LIMITS.insight} 字`,
            },
            gap: {
              type: 'array',
              items: { type: 'string' },
              maxItems: 3,
              description: `去这里还缺什么，0 到 3 条，每条 3 到 ${LIMITS.gap} 个字；不缺就不填`,
            },
            jobKeyword: { type: 'string', description: `节点是能在招聘网站上搜到的岗位时填搜索用的岗位名，最多 ${LIMITS.keyword} 字；不是就不填` },
            end: { type: 'boolean', description: '做了这个选择，这条线就自然结束时为 true，一般为 false' },
            choice: {
              type: 'object',
              properties: {
                label: { type: 'string', description: `这一步做了什么，动词开头，最多 ${LIMITS.label} 字` },
                gain: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3, description: `图什么，每条最多 ${LIMITS.item} 字` },
                giveUp: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3, description: `押上什么或放弃什么，每条最多 ${LIMITS.item} 字` },
                stance: { type: 'string', enum: ['on', 'adjust', 'turn'], description: 'on 接着前面的情境往下走；adjust 在原来的路上调整；turn 调头' },
                mend: { type: 'string', enum: DIMS.map((d) => d.id), description: '只有输入 need.mend 要求时才填：这个选择修复的维度' },
              },
              required: ['label', 'gain', 'giveUp', 'stance'],
            },
          },
          required: ['title', 'summary', 'category', 'look', 'fromUser', 'insight', 'choice'],
        },
      },
    },
    required: ['nodes'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = builderSink(ctx);
    if (sink.what !== 'choices') throw new Error('这次要写的是情境，请用 submit_scenes');
    if (sink.result) return { ok: true, note: '已经提交成功，不需要再提交' };
    try {
      sink.result = validateChoices(input, sink.need, sink.known);
    } catch (err) {
      sink.failures += 1;
      if (sink.failures > MAX_SUBMIT_FAILURES) {
        sink.finish();
        throw new Error(`已经重试 ${MAX_SUBMIT_FAILURES} 次仍不合格，停止提交`);
      }
      throw err;
    }
    sink.finish();
    return { ok: true, count: sink.result.nodes.length };
  },
};

export default submitChoices;
