import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { DIMS, DURATIONS, PLACES } from '../contracts/careermap.types';
import { builderSink, MAX_SUBMIT_FAILURES } from '../modules/careermap/careermap.sink';
import { LIMITS, validateScenes } from '../modules/careermap/careermap.validate';

const submitScenes: SkillDefinition = {
  name: 'submit_scenes',
  description:
    '提交这次写好的情境。程序会校验：数量、每个情境有升有降且至少一件落在生活、家庭、身体上、画面里有“你”、条件以“如果”开头、不能编造金额和比例、不能给概率、一批里事业向好和不如预期的都要有。校验不过会返回具体原因，按原因修改后把全部情境重新提交一次。',
  inputSchema: {
    type: 'object',
    properties: {
      ask: {
        type: 'object',
        description: '只有输入里 need.ask 为 true 时才可以填，而且大多数时候不填：问一件他还没说过、而这里才用得上的个人情况',
        properties: {
          q: { type: 'string', description: `问题，最多 ${LIMITS.ask} 字` },
          options: { type: 'array', items: { type: 'string' }, description: `2 到 4 个快捷选项，每个最多 ${LIMITS.option} 字` },
        },
        required: ['q', 'options'],
      },
      scenes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: `情境名称，像地名一样短而具体，最多 ${LIMITS.title} 字` },
            category: { type: 'string', description: `两三个字说明这是哪方面的日子，最多 ${LIMITS.category} 字，如 家庭、收入、身体、时间` },
            moment: { type: 'string', description: `第二人称、现在时的一个具体时刻，必须有“你”，最多 ${LIMITS.moment} 字。如“晚上十点，你还在回消息，孩子已经睡了”` },
            cond: { type: 'string', description: `以“如果”开头：什么情况下会是这样，最多 ${LIMITS.cond} 字` },
            duration: { type: 'string', enum: DURATIONS.map((d) => d.id), description: '做了这个选择多久之后会是这样' },
            place: { type: 'string', enum: PLACES.map((p) => p.id), description: '场景：这种日子主要在说什么' },
            cause: { type: 'string', enum: ['path', 'outside'], description: 'path 这条路自己发展出来的；outside 外面发生了一件事' },
            crosses: { type: 'array', items: { type: 'integer' }, description: '这个情境越过了输入 brief.limits 里哪几条不带维度的红线（序号从 0 开始）；没有就传空数组' },
            facets: {
              type: 'array',
              minItems: 2,
              maxItems: 4,
              description: '这种日子里变了的 2 到 4 件事，必须有升有降，至少一件在生活、家庭、身体上',
              items: {
                type: 'object',
                properties: {
                  topic: { type: 'string', description: `话题，最多 ${LIMITS.facetTopic} 字，如 孩子、睡眠、房贷、父母、同辈、体检、退路` },
                  text: { type: 'string', description: `一句话，最多 ${LIMITS.facetText} 字` },
                  dim: { type: 'string', enum: DIMS.map((d) => d.id), description: '这件事属于哪个维度' },
                  change: { type: 'integer', enum: [-2, -1, 1, 2], description: '正数是变好，负数是变差' },
                  assumed: { type: 'boolean', description: '用户没说过这方面的情况、你按一般情况写的，填 true' },
                },
                required: ['topic', 'text', 'dim', 'change'],
              },
            },
          },
          required: ['title', 'category', 'moment', 'cond', 'duration', 'place', 'cause', 'facets'],
        },
      },
    },
    required: ['scenes'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = builderSink(ctx);
    if (sink.what !== 'scenes') throw new Error('这次要写的是选择，请用 submit_choices');
    if (sink.result) return { ok: true, note: '已经提交成功，不需要再提交' };
    try {
      sink.result = validateScenes(input, sink.need, sink.known);
    } catch (err) {
      sink.failures += 1;
      if (sink.failures > MAX_SUBMIT_FAILURES) {
        sink.finish();
        throw new Error(`已经重试 ${MAX_SUBMIT_FAILURES} 次仍不合格，停止提交`);
      }
      throw err;
    }
    sink.finish();
    return { ok: true, count: sink.result.scenes.length };
  },
};

export default submitScenes;
