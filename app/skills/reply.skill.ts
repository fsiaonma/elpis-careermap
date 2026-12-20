import type { SkillContext, SkillDefinition } from '@fsiaonma/elpis';
import { hostSink } from '../modules/careermap/careermap.sink';
import { findWorld } from '../modules/careermap/careermap.store';
import { checkText, knownText, LIMITS } from '../modules/careermap/careermap.validate';

const reply: SkillDefinition = {
  name: 'reply',
  description:
    '直接用文字回答用户，不改动沙盘。用于解释图上的内容、回答和当前推演有关的问题，或者用户说的话和职业选择无关时说明你能做什么。不能编造金额、比例和成功概率。',
  inputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string', description: `回答，最多 ${LIMITS.reply} 字，用第二人称“你”` },
    },
    required: ['text'],
  },
  async execute(input: unknown, ctx: SkillContext) {
    const sink = hostSink(ctx);
    const world = findWorld(sink.worldId);
    const said = (world?.messages || []).filter((m) => m.role === 'user').map((m) => m.text);
    const text = checkText('text', (input as { text?: unknown })?.text, LIMITS.reply, knownText(world?.brief, said));
    sink.action = { type: 'reply', text };
    sink.finish();
    return { ok: true };
  },
};

export default reply;
