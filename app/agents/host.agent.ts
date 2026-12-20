import type { AgentDefinition } from '@fsiaonma/elpis';
import prompt from '../prompts/host.prompt';

/** 对话主持人：判断信息够不够、追问、回答、加路、修正处境。每轮只调用一个 Skill。 */
const agent: AgentDefinition = {
  name: 'host',
  skills: ['ask_user', 'propose_brief', 'start_world', 'reply', 'add_branch', 'revise_brief', 'submit_portrait'],
  tools: [],
  prompt,
};

export default agent;
