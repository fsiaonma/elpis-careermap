import type { AskQuestion, Brief, BriefCard, Portrait } from '../../contracts/careermap.types';
import type { ChoicesNeed, ChoicesResult, ScenesNeed, ScenesResult } from './careermap.validate';

/**
 * 一次 Agent 运行中，服务端和 Skill 之间共享的可信上下文。
 * 由 CareermapService 创建，经 orchestrator 的 options.context 传给 Skill。
 * 模型看不到也改不了这里的内容，它只能通过 Skill 的参数提交结果。
 *
 * Skill 提交成功后调用 finish()：结果已经拿到，不需要模型再说一段总结，
 * 服务端据此结束这次运行，省掉一次模型调用。
 */

export type HostAction =
  | { type: 'ask'; questions: AskQuestion[]; lead: string }
  | { type: 'card'; card: BriefCard; lead: string }
  | { type: 'start'; brief: Brief; hint?: string }
  | { type: 'reply'; text: string }
  | { type: 'branch'; idea: string }
  | { type: 'portrait'; portrait: Omit<Portrait, 'at'> }
  | { type: 'revise'; addFacts: string[]; removeFacts: string[]; dropAssumptions: string[]; cares?: string; limits?: Brief['limits']; fear?: string; strained?: Brief['strained']; releaseWithheld?: string[]; note: string; questions?: AskQuestion[]; lead?: string };

interface BaseSink {
  worldId: string;
  runId?: string;
  finish(): void;
}

export interface HostSink extends BaseSink {
  kind: 'host';
  /** 还能不能追问。出图前：追问满两轮，或用户点了“先按现有的生成”之后为 false；出图后：已经连续追问两次则为 false */
  canAsk: boolean;
  action?: HostAction;
}

/** 写选择（worldbuilder）和写情境（scenewriter）共用的运行上下文 */
export type BuilderSink = BaseSink & {
  kind: 'builder';
  /** 用户说过的全部内容，用来放行用户自己给的数字 */
  known: string;
  failures: number;
} & (
    | { what: 'choices'; need: ChoicesNeed; result?: ChoicesResult }
    | { what: 'scenes'; need: ScenesNeed; result?: ScenesResult }
  );

/** 校验不过后最多允许重试的次数 */
export const MAX_SUBMIT_FAILURES = 2;

type Ctx = { runId?: string; context?: Record<string, unknown> };

export function hostSink(ctx: Ctx): HostSink {
  const sink = ctx?.context?.sink as HostSink | undefined;
  if (sink?.kind !== 'host') throw new Error('这个 Skill 只能在对话过程中使用');
  if (ctx.runId) sink.runId = ctx.runId;
  return sink;
}

export function builderSink(ctx: Ctx): BuilderSink {
  const sink = ctx?.context?.sink as BuilderSink | undefined;
  if (sink?.kind !== 'builder') throw new Error('这个 Skill 只能在生成节点的过程中使用');
  if (ctx.runId) sink.runId = ctx.runId;
  return sink;
}
