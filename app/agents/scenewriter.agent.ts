import type { AgentDefinition } from '@fsiaonma/elpis';
import prompt from '../prompts/scenewriter.prompt';

/** 情境作者：写一个选择做出之后，过一段时间可能过成的几种日子。结果只能通过 submit_scenes 提交并接受校验。 */
const agent: AgentDefinition = {
  name: 'scenewriter',
  skills: ['submit_scenes'],
  tools: [],
  prompt,
};

export default agent;
