import type { AgentDefinition } from '@fsiaonma/elpis';
import prompt from '../prompts/worldbuilder.prompt';

/** 选择作者：写出起点或情境后面的下一批选择。结果只能通过 submit_choices 提交并接受校验。 */
const agent: AgentDefinition = {
  name: 'worldbuilder',
  skills: ['submit_choices'],
  tools: [],
  prompt,
};

export default agent;
