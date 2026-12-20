import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { LIMITS, validateBrief } from '../modules/careermap/careermap.validate';

const startWorld: SkillDefinition = {
  name: 'start_world',
  description:
    '信息够了，提交整理好的用户处境，开始生成沙盘。facts 只写用户自己说过或确认过的事实；你替他假设的放进 assumptions，不要混进 facts。只调用一次。',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: `这次推演的标题，如“两个 offer 怎么选”，最多 ${LIMITS.briefTitle} 字` },
      question: { type: 'string', description: `用户想弄清的事，一句话，最多 ${LIMITS.question} 字` },
      start: { type: 'string', description: `起点上显示的一句话，如“后端 5 年 · 深圳”，最多 ${LIMITS.start} 字` },
      facts: {
        type: 'array',
        items: { type: 'string' },
        description: `用户说过的事实，逐条列出，每条最多 ${LIMITS.fact} 字。用户给的数字（薪资、年限、人数）原样保留`,
      },
      cares: { type: 'string', description: `用户在意什么、怕什么，最多 ${LIMITS.cares} 字，没说就留空` },
      assumptions: {
        type: 'array',
        items: { type: 'string' },
        description: `用户没说、你先按最常见的情况假设的事，逐条列出，最多 6 条，每条最多 ${LIMITS.assumption} 字，如“先按你在一线城市来推”。用户在卡片里没改动的项也写在这里。没有就传空数组`,
      },
      city: { type: 'string', description: '用户所在的城市，没说就不填' },
      limits: {
        type: 'array',
        maxItems: 3,
        description: '用户说不能动的事（红线），0 到 3 条',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', description: `红线本身，最多 ${LIMITS.limitText} 字，如“收入不能低于现在”“不离开成都”` },
            dim: { type: 'string', enum: ['income', 'growth', 'stability', 'life', 'time', 'family', 'body'], description: '能对上某个维度的才填' },
            floor: { type: 'integer', enum: [2, 3], description: '这个维度不能低于第几档：3 是不能比现在差，2 是不能降到很差' },
          },
          required: ['text'],
        },
      },
      fear: { type: 'string', description: `他最怕的事，一句话，最多 ${LIMITS.fear} 字；没说就不填` },
      strained: {
        type: 'array',
        maxItems: 2,
        items: { type: 'string', enum: ['income', 'growth', 'stability', 'life', 'time', 'family', 'body'] },
        description: '他现在已经吃紧的方面',
      },
      hint: { type: 'string', description: `还有没问到的信息时，用一句话告诉用户补上哪件事能让推演更贴近他，最多 ${LIMITS.hint} 字；没有就不填` },
    },
    required: ['title', 'question', 'start', 'facts', 'assumptions'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    if (world?.stage === 'ready') throw new Error('沙盘已经生成。要改处境用 revise_brief');
    const hint = Array.from(String((input as { hint?: unknown })?.hint ?? '').trim()).slice(0, LIMITS.hint).join('');
    const brief = validateBrief(input);
    const intake = world?.intake;
    if (sink.canAsk && !intake?.limitAsked && !brief.limits?.length) {
      throw new Error('还没问过他有什么不能动的事。先用 ask_user（kind 为 limit）问一次红线，除非他已经说了——说了就写进 limits');
    }
    if (brief.limits?.length) brief.limitsFrom = 'told';
    else if (intake?.limitWithheld) brief.limitsFrom = 'withheld';
    else if (intake?.limitAsked) brief.limitsFrom = 'none';
    else {
      brief.limitsFrom = 'unasked';
      brief.assumptions = [...brief.assumptions, '先按没有不能动的事来推'].slice(0, 6);
    }
    if (intake?.withheld.length) brief.withheld = [...intake.withheld];
    sink.action = { type: 'start', brief, ...(hint ? { hint } : {}) };
    sink.finish();
    return { ok: true };
  },
};

export default startWorld;
