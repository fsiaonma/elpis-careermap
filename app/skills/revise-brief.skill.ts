import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { LIMITS, validateBrief, validateLead, validateQuestions } from '../modules/careermap/careermap.validate';

const reviseBrief: SkillDefinition = {
  name: 'revise_brief',
  description:
    '用户补充或更正了自己的情况（“其实我有房贷”“我说错了，是 3 年不是 5 年”“A 公司在深圳”）。提交要增加和要删除的事实，程序会作废当前节点之后没走过的路并重新生成，走过的线保留。只写用户说过的内容。这个话题还缺关键信息时，用 questions 接着问下一件事。',
  inputSchema: {
    type: 'object',
    properties: {
      addFacts: {
        type: 'array',
        items: { type: 'string' },
        description: `要增加的事实，每条最多 ${LIMITS.fact} 字，没有就传空数组`,
      },
      removeFacts: {
        type: 'array',
        items: { type: 'string' },
        description: '要删除的事实，必须和输入 brief.facts 里的某一条完全相同，没有就传空数组',
      },
      dropAssumptions: {
        type: 'array',
        items: { type: 'string' },
        description: '用户这次说的话让哪几条假设不再需要（被证实或被推翻），填输入 brief.assumptions 里对应的原文；没有就不填',
      },
      cares: { type: 'string', description: '用户在意的东西变了就填新的，没变就不填' },
      limits: {
        type: 'array',
        maxItems: 3,
        description: '用户补充或改了不能动的事时，给出完整的新列表（会替换原来的）；没变就不填',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            dim: { type: 'string', enum: ['income', 'growth', 'stability', 'life', 'time', 'family', 'body'] },
            floor: { type: 'integer', enum: [2, 3] },
          },
          required: ['text'],
        },
      },
      fear: { type: 'string', description: '他最怕的事变了就填新的，没变就不填' },
      strained: { type: 'array', maxItems: 2, items: { type: 'string' }, description: '现在已经吃紧的维度（income、life、body 等）的完整新列表；没变就不填' },
      releaseWithheld: { type: 'array', items: { type: 'string' }, description: '他后来说出了原先选“不想说”的哪些事，填 brief.withheld 里的原文' },
      note: { type: 'string', description: '用一句话告诉用户你改了什么，最多 60 字' },
      lead: { type: 'string', description: `接着追问时，问题前面的一句引导语，最多 ${LIMITS.lead} 字` },
      questions: {
        type: 'array',
        maxItems: 1,
        description: '记下这次补充之后，这个话题还缺的最关键的一件事（比如只说了一个 offer 的薪资，另一个还不知道）。最多问 1 个；不缺就不填',
        items: {
          type: 'object',
          properties: {
            q: { type: 'string', description: `问题，最多 ${LIMITS.ask} 字` },
            options: { type: 'array', items: { type: 'string' }, description: `快捷选项，不给或给 2 到 4 个，每个最多 ${LIMITS.option} 字` },
          },
          required: ['q'],
        },
      },
    },
    required: ['addFacts', 'removeFacts', 'note'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    if (!world?.brief || world.stage !== 'ready') throw new Error('沙盘还没有生成，直接用 start_world 提交完整的处境');
    const body = (input || {}) as Record<string, unknown>;
    const strings = (v: unknown) => (Array.isArray(v) ? v.map((s) => String(s ?? '').trim()).filter(Boolean) : []);
    const addFacts = strings(body.addFacts);
    const removeFacts = strings(body.removeFacts);
    const long = addFacts.find((f) => Array.from(f).length > LIMITS.fact);
    if (long) throw new Error(`addFacts 里的“${long}”太长，每条最多 ${LIMITS.fact} 个字`);
    const unknown = removeFacts.filter((f) => !world.brief?.facts.includes(f));
    if (unknown.length) {
      throw new Error(`removeFacts 里这些不在现有事实里：${unknown.join('；')}。必须和 brief.facts 的某一条完全相同`);
    }
    const cares = typeof body.cares === 'string' ? body.cares.trim() : '';
    // 假设对不上原文就忽略，不为此让模型重写
    const dropAssumptions = strings(body.dropAssumptions).filter((a) => world.brief?.assumptions.includes(a));
    const patch = validateBrief({
      title: '-', question: '-', start: '-', facts: ['-'],
      limits: body.limits, fear: body.fear, strained: body.strained,
    });
    const limits = Array.isArray(body.limits) ? patch.limits : undefined;
    const fear = typeof body.fear === 'string' && body.fear.trim() ? patch.fear : undefined;
    const strained = Array.isArray(body.strained) ? patch.strained : undefined;
    const releaseWithheld = strings(body.releaseWithheld).filter((w) => world.brief?.withheld?.includes(w));
    if (!addFacts.length && !removeFacts.length && !dropAssumptions.length && !cares && !limits && !fear && !strained && !releaseWithheld.length) {
      throw new Error('没有任何改动。只是回答问题请用 reply');
    }
    const note = String(body.note ?? '').trim();
    if (!note) throw new Error('note 不能为空');
    // 已经连续追问两次就不再接着问
    const asking = sink.canAsk && Array.isArray(body.questions) && body.questions.length > 0;
    const questions = asking ? validateQuestions(body).slice(0, 1) : [];
    sink.action = {
      type: 'revise',
      ...(questions.length ? { questions, lead: validateLead(body) } : {}),
      addFacts,
      removeFacts,
      dropAssumptions,
      ...(cares ? { cares: Array.from(cares).slice(0, LIMITS.cares).join('') } : {}),
      ...(limits ? { limits } : {}),
      ...(fear ? { fear } : {}),
      ...(strained ? { strained } : {}),
      ...(releaseWithheld.length ? { releaseWithheld } : {}),
      note: Array.from(note).slice(0, 80).join(''),
    };
    sink.finish();
    return { ok: true };
  },
};

export default reviseBrief;
