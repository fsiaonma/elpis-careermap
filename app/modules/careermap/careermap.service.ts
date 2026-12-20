import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ConfigService, LangGraphOrchestratorService } from '@fsiaonma/elpis/nest';
import { createRequire } from 'module';
import * as path from 'path';
import type { ChatMessage, Dim, World, WorldNode } from '../../contracts/careermap.types';
import { DIMS, DURATIONS, WORLD_LIMITS, WORLD_VERSION } from '../../contracts/careermap.types';
import { PORTRAIT_MIN, picks, reactions, signals, tally } from './careermap.portrait';
import { CareermapRepository } from './careermap.repository';
import { plannedOutside, reactionDim } from './careermap.rules';
import { shareView } from './careermap.share';
import type { BuilderSink, HostAction, HostSink } from './careermap.sink';
import * as store from './careermap.store';
import { checkText, knownText, LIMITS, WITHHOLD } from './careermap.validate';
import {
  addChoices,
  addScenes,
  capacity,
  createRoot,
  discardStale,
  lineTo,
  moveTo,
  newWorld,
  react as reactWorld,
  recomputeCrossed,
  reveal,
  shownCount,
} from './careermap.world';

type Emit = (event: string, data: unknown) => void;

interface LlmConfig {
  model?: string;
  apiKey?: string;
}

const HOST_TIMEOUT_MS = 60_000;
const BUILD_TIMEOUT_MS = 120_000;
/** 同时进行的节点生成不超过这么多个，多出的排队 */
const MAX_PARALLEL = 3;
const MAX_INPUT = 500;

export const NO_MODEL = '还没有接入模型。沙盘上的内容全部由模型生成，请先在 config/config.local.js 里配置 apiKey';

/** 框架没有公开导出 TraceService，按文档里“复用框架内部服务”的做法从 dist 取 */
const runtimeRequire = createRequire(__filename);
function traceServiceClass(): unknown {
  const file = path.resolve(process.cwd(), 'node_modules/@fsiaonma/elpis/dist/ai/trace/trace.service');
  return runtimeRequire(file).TraceService;
}

export class WorldError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

type BuildMode = { kind: 'normal' } | { kind: 'refill' } | { kind: 'more' } | { kind: 'idea'; idea: string; auto?: boolean };

interface Waiting {
  key: string;
  start: () => void;
}

/**
 * 世界的编排：对话一轮怎么走、节点什么时候生成、同时生成多少个。
 * 内容全部由两个 Agent 实时生成（host、worldbuilder），规则在 careermap.world.ts 和 careermap.validate.ts。
 */
@Injectable()
export class CareermapService {
  /** 正在生成的节点，键是“世界编号:节点编号”。同一个节点并发请求时共用同一次生成 */
  private readonly inflight = new Map<string, Promise<void>>();
  private readonly waiting: Waiting[] = [];
  private active = 0;
  /** 正在处理对话的世界，避免同一个世界同时跑两轮对话 */
  private readonly chatting = new Set<string>();

  constructor(
    private readonly repo: CareermapRepository,
    private readonly config: ConfigService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private get orchestrator(): LangGraphOrchestratorService {
    return this.moduleRef.get(LangGraphOrchestratorService, { strict: false });
  }

  private llm(): LlmConfig | undefined {
    const key = (this.config.get('ai.llm.default') as string) || '';
    return this.config.get(`ai.llm.models.${key}`) as LlmConfig | undefined;
  }

  hasModel(): boolean {
    const apiKey = String(this.llm()?.apiKey || '').trim();
    return Boolean(apiKey) && apiKey !== 'xxxx';
  }

  modelName(): string {
    return this.hasModel() ? String(this.llm()?.model || '') : '';
  }

  async loadTrace(runId: string): Promise<unknown> {
    if (!/^[a-f0-9-]{8,64}$/i.test(String(runId || ''))) return null;
    const trace = this.moduleRef.get(traceServiceClass() as never, { strict: false }) as {
      load(id: string): Promise<unknown>;
    };
    return trace.load(runId);
  }

  /** 世界被删除之后，还在生成的节点不能把文件又写回去 */
  private readonly deleted = new Set<string>();

  private save(world: World): World {
    if (this.deleted.has(world.id)) return world;
    return this.repo.saveWorld(world);
  }

  private mustFind(id: string): World {
    const world = this.repo.findWorld(id);
    if (!world) throw new WorldError('没有找到这个世界，链接可能有误或已被删除', 404);
    if (world.version !== WORLD_VERSION) {
      throw new WorldError('这个世界是旧版本生成的，已经不能再打开。请重新开始一次推演', 410);
    }
    return world;
  }

  getWorld(id: string): World {
    return this.mustFind(id);
  }

  /* ───────────── 运行 Agent ───────────── */

  /**
   * 运行一个 Agent。Skill 提交成功后会调用 sink.finish()，这里据此中止运行：
   * 结果已经在 sink 里，不需要模型再生成一段总结。返回模型最后的文字输出（被中止时为空）。
   */
  private async runAgent(
    agent: string,
    input: unknown,
    sink: HostSink | BuilderSink,
    options: { timeoutMs: number; signal?: AbortSignal; onStep?: (name: string) => void },
  ): Promise<string> {
    const finished = new AbortController();
    // 稍等一下再中止，让这一步 Skill 调用先记进 Trace
    sink.finish = () => void setTimeout(() => finished.abort(), 40);
    const timeout = AbortSignal.timeout(options.timeoutMs);
    const signal = AbortSignal.any([finished.signal, timeout, ...(options.signal ? [options.signal] : [])]);
    let output = '';
    try {
      const stream = this.orchestrator.streamRun(agent, input, { context: { sink }, signal });
      for await (const item of stream) {
        if (item.event === 'step') {
          const step = item.data as Record<string, unknown>;
          if (step.type === 'skill' && typeof step.name === 'string') options.onStep?.(step.name);
        } else if (item.event === 'done') {
          sink.runId = item.data.runId;
          output = String(item.data.output || '');
        }
      }
    } catch (err) {
      if (finished.signal.aborted) return '';
      if (timeout.aborted) throw new Error('模型响应超时，请再试一次');
      throw err;
    }
    return output;
  }

  private recordRun(world: World, agent: string, sink: HostSink | BuilderSink, nodeId?: string) {
    if (!sink.runId) return;
    world.runIds.push({ agent, runId: sink.runId, ...(nodeId ? { nodeId } : {}) });
  }

  /* ───────────── 节点生成 ───────────── */

  /** 排队执行，预先生成的同时最多 MAX_PARALLEL 个。priority 为 true（用户正在等的节点）不排队，马上开始 */
  private schedule(key: string, priority: boolean, task: () => Promise<void>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const start = () => {
        this.active += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            this.waiting.shift()?.start();
          });
      };
      if (priority || this.active < MAX_PARALLEL) start();
      else this.waiting.push({ key, start });
    });
  }

  /**
   * 展开一个节点。幂等：已展开直接返回；正在生成则等同一次生成结束；否则开始生成。
   * 生成失败不抛错，节点的 status 变成 failed 并带上原因，再调用一次即重试。
   */
  async expand(worldId: string, nodeId: string, priority = false): Promise<World> {
    const world = this.mustFind(worldId);
    const node = world.nodes[nodeId];
    if (!node) throw new WorldError('没有这个节点', 404);
    if (node.status === 'expanded' || node.status === 'end') return world;
    if (!this.hasModel()) throw new WorldError(NO_MODEL, 503);

    const key = `${worldId}:${nodeId}`;
    let job = this.inflight.get(key);
    if (!job) {
      job = this.schedule(key, priority, () => this.build(world, node, { kind: 'normal' })).finally(() =>
        this.inflight.delete(key),
      );
      this.inflight.set(key, job);
    } else if (priority) {
      // 这个节点还在预先生成的队列里排着，用户现在走到了，不再等，马上开始
      const i = this.waiting.findIndex((w) => w.key === key);
      if (i >= 0) this.waiting.splice(i, 1)[0].start();
    }
    await job;
    return world;
  }

  /**
   * 为一个节点生成子节点，并按规则挂到世界上。
   * 选择后面写情境（scenewriter），起点和情境后面写选择（worldbuilder）。
   */
  private async build(world: World, node: WorldNode, mode: BuildMode): Promise<void> {
    const room = capacity(world, node);
    if (room.max <= 0) {
      if (mode.kind === 'idea') throw new WorldError(room.reason || '这个节点不能再加路');
      node.status = 'end';
      node.endReason = room.reason;
      this.save(world);
      return;
    }

    const had = node.children.length;
    const count =
      mode.kind === 'idea'
        ? { min: 1, max: 1 }
        : mode.kind === 'refill'
          ? { min: 1, max: Math.min(3, room.max) }
          : mode.kind === 'more'
            ? { min: Math.min(3, room.max), max: Math.min(3, room.max) }
            : { min: room.min, max: room.max };
    const said = world.messages.filter((m) => m.role === 'user').map((m) => m.text);
    const sink = makeSink(world, node, mode, count, had, knownText(world.brief, said));
    const agent = sink.what === 'scenes' ? 'scenewriter' : 'worldbuilder';

    const before = node.status;
    if (mode.kind !== 'idea') {
      node.status = 'expanding';
      delete node.error;
      this.save(world);
    }

    let error = '';
    // 模型偶尔一次工具都不调用就结束（输出是空的）。这种情况再来一次；被校验拒绝到上限、或超时的不重来
    for (let attempt = 0; attempt < 2 && !sink.result; attempt += 1) {
      try {
        await this.runAgent(agent, builderInput(world, node, sink, mode), sink, { timeoutMs: BUILD_TIMEOUT_MS });
      } catch (err) {
        error = errorText(err);
      }
      // 生成期间这个节点可能已经被作废（用户修正了处境），或整个世界已被删除
      if (world.nodes[node.id] !== node || this.deleted.has(world.id)) return;
      this.recordRun(world, agent, sink, node.id);
      delete sink.runId;
      if (error || sink.failures > 0) break;
    }

    if (sink.result) {
      const mine = mode.kind === 'idea' && !mode.auto;
      if (sink.what === 'scenes' && sink.result) {
        if (sink.result.ask) node.ask = sink.result.ask;
        addScenes(world, node.id, sink.result.scenes, sink.need.outside, mine);
      } else if (sink.what === 'choices' && sink.result) {
        // 用户自己加的路，依据固定是“你说的”，不看模型有没有把 fromUser 标上
        if (mine) for (const draft of sink.result.nodes) draft.fromUser = true;
        const added = addChoices(world, node.id, sink.result.nodes, mine);
        for (const n of added) if (mode.kind === 'idea' && mode.auto) n.auto = true;
        if (sink.result.notice) node.notice = sink.result.notice;
      }
      node.status = 'expanded';
      reveal(world, node.id);
      postArrival(world, node);
      this.save(world);
      return;
    }

    const reason = error || '模型没有按要求写出内容';
    if (mode.kind === 'idea' || mode.kind === 'more') {
      node.status = before;
      this.save(world);
      throw new WorldError(reason);
    }
    node.status = had > 0 ? 'expanded' : 'failed';
    if (had === 0) node.error = reason;
    this.save(world);
  }

  /**
   * 在一个已经走到的节点下面，按用户写的想法加一条路：
   * 在起点或情境上加的是选择，在选择上加的是一种“日子”（情境）。
   * 这个节点自己的路还没长出来时，先长出来再加，免得后面只剩用户这一条。
   * 加上之后，子节点马上在沙盘上露面。
   */
  private async attachBranch(world: World, node: WorldNode, idea: string, auto = false): Promise<WorldNode> {
    if (!node.visited || !node.pos) throw new WorldError('还没走到这里，不能从这里加路');
    if (node.kind === 'scene' && !node.reaction) throw new WorldError('先对这个情境表个态，再从这里加路');

    const key = `${world.id}:${node.id}`;
    const pending = this.inflight.get(key);
    if (pending) await pending;
    if (world.nodes[node.id] !== node) throw new WorldError('这个节点已经不在了');

    if (node.status === 'sealed' || node.status === 'failed' || node.status === 'expanding') {
      await this.expand(world.id, node.id, true);
    }
    if (world.nodes[node.id] !== node) throw new WorldError('这个节点已经不在了');
    if (node.status === 'failed') throw new WorldError(node.error || '后面的路还没长出来，先重试再加');
    if (node.status === 'end') throw new WorldError(node.endReason || '这条线到这里为止，不能再加路');

    const room = capacity(world, node);
    if (room.max <= 0) throw new WorldError(room.reason || '这个节点不能再加路');
    if (shownCount(world) >= WORLD_LIMITS.maxNodes) {
      throw new WorldError(`这个世界已经长到 ${WORLD_LIMITS.maxNodes} 个节点，推演到这里为止`);
    }

    const had = new Set(node.children);
    await this.build(world, node, { kind: 'idea', idea, auto });
    const added = node.children.map((id) => world.nodes[id]).find((n) => n && !had.has(n.id));
    if (!added) throw new WorldError('这条路没能加上');
    if (!added.pos) throw new WorldError(node.endReason || '这条路没能画到沙盘上');
    return added;
  }

  /**
   * 页面上直接加一条路，不经过对话主持人。
   * 用户写下的那句话记进对话，生成时里面的数字可以原样引用。
   */
  async addBranch(worldId: string, nodeId: string, ideaRaw: string): Promise<World> {
    const world = this.mustFind(worldId);
    if (world.stage !== 'ready') throw new WorldError('沙盘还没有生成，不能加路');
    if (!this.hasModel()) throw new WorldError(NO_MODEL, 503);
    if (this.chatting.has(world.id)) throw new WorldError('上一句话还在处理，请稍等');

    const idea = String(ideaRaw || '').trim();
    if (!idea) throw new WorldError('请先写下你想加的这条路');
    if (Array.from(idea).length > LIMITS.idea) throw new WorldError(`一次最多 ${LIMITS.idea} 个字`);
    const node = world.nodes[nodeId];
    if (!node) throw new WorldError('没有这个节点', 404);

    this.chatting.add(world.id);
    try {
      world.messages.push({ role: 'user', kind: 'text', text: idea, at: new Date().toISOString() });
      this.save(world);
      const added = await this.attachBranch(world, node, idea);
      world.messages.push({
        role: 'assistant',
        kind: 'note',
        text: `已在「${node.title}」下面加了${added.kind === 'scene' ? '一种日子' : '一条路'}：${added.title}`,
        at: new Date().toISOString(),
      });
      return this.save(world);
    } catch (err) {
      world.messages.push({
        role: 'assistant',
        kind: 'text',
        text: `这条路没能加上：${errorText(err)}`,
        at: new Date().toISOString(),
      });
      this.save(world);
      throw err instanceof WorldError ? err : new WorldError(errorText(err), 500);
    } finally {
      this.chatting.delete(world.id);
    }
  }

  /**
   * 在一个已经走到的节点下面，再多推演 3 个可能性（空位不够 3 个时有几个补几个）。
   * 起点和情境后面补的是选择，选择后面补的是情境。
   */
  async addMore(worldId: string, nodeId: string): Promise<World> {
    const world = this.mustFind(worldId);
    if (world.stage !== 'ready') throw new WorldError('沙盘还没有生成，不能加路');
    if (!this.hasModel()) throw new WorldError(NO_MODEL, 503);
    if (this.chatting.has(world.id)) throw new WorldError('上一句话还在处理，请稍等');
    const node = world.nodes[nodeId];
    if (!node) throw new WorldError('没有这个节点', 404);
    if (!node.visited || !node.pos) throw new WorldError('还没走到这里，不能从这里加路');
    if (node.kind === 'scene' && !node.reaction) throw new WorldError('先对这个情境表个态，再从这里加路');

    this.chatting.add(world.id);
    try {
      const pending = this.inflight.get(`${world.id}:${node.id}`);
      if (pending) await pending;
      if (node.status === 'sealed' || node.status === 'failed' || node.status === 'expanding') {
        await this.expand(world.id, node.id, true);
      }
      if (node.status === 'failed') throw new WorldError(node.error || '后面的路还没长出来，先重试再加');
      if (node.status === 'end') throw new WorldError(node.endReason || '这条线到这里为止，不能再加路');
      const room = capacity(world, node);
      if (room.max <= 0) throw new WorldError(room.reason || '这个节点不能再加路');
      const left = WORLD_LIMITS.maxNodes - shownCount(world);
      if (left <= 0) throw new WorldError(`这个世界已经长到 ${WORLD_LIMITS.maxNodes} 个节点，推演到这里为止`);

      const had = new Set(node.children);
      await this.build(world, node, { kind: 'more' });
      const added = node.children.map((id) => world.nodes[id]).filter((n) => n && !had.has(n.id));
      if (!added.length) throw new WorldError('没能再加上新的可能性');
      world.messages.push({
        role: 'assistant',
        kind: 'note',
        text: `已在「${node.title}」下面再加了 ${added.length} 个可能性：${added.map((n) => n.title).join('、')}`,
        at: new Date().toISOString(),
      });
      return this.save(world);
    } finally {
      this.chatting.delete(world.id);
    }
  }

  /** 小人走到一个节点 */
  move(worldId: string, nodeId: string): World {
    const world = this.mustFind(worldId);
    try {
      postArrival(world, moveTo(world, nodeId));
    } catch (err) {
      throw new WorldError(err instanceof Error ? err.message : '不能走到这个节点');
    }
    return this.save(world);
  }

  /**
   * 对一个情境表态（或改表态）。表态之后：小人在这里的话，后面的选择露面；
   * 同一维度第二次勉强或不行，对话里放一句提醒；点了“不行”，在后台补一条针对那一点的路。
   */
  react(worldId: string, nodeId: string, body: { verdict?: string; facet?: number; note?: string }): World {
    const world = this.mustFind(worldId);
    let result: ReturnType<typeof reactWorld>;
    try {
      result = reactWorld(world, nodeId, {
        verdict: body.verdict as 'ok' | 'hard' | 'no',
        ...(typeof body.facet === 'number' ? { facet: body.facet } : {}),
        ...(body.note ? { note: String(body.note) } : {}),
      });
    } catch (err) {
      throw new WorldError(err instanceof Error ? err.message : '这次表态没能记下');
    }
    const at = new Date().toISOString();
    for (const hit of result.hits) {
      if (hit.rule === 'repeat') {
        world.messages.push({ role: 'assistant', kind: 'notice', text: `${hit.text}。这是你想要的吗？`, nodeId, at });
      }
    }
    if (
      !world.portraitHinted &&
      reactions(world).length >= PORTRAIT_MIN &&
      capacity(world, result.node).max <= 0 &&
      result.node.visited
    ) {
      world.portraitHinted = true;
      world.messages.push({
        role: 'assistant',
        kind: 'note',
        text: '这条线走到尽头了。想看看你这几次的反应说明什么，在对话里点“看看我的画像”。',
        at,
      });
    }
    postArrival(world, result.node);
    this.save(world);
    if (result.refuse && result.node.status === 'expanded' && this.hasModel()) {
      void this.addRefusePath(world, result.node);
    }
    return world;
  }

  /** 用户说“不行”之后，后台补一条针对他最在意那一点的路。失败不打扰用户 */
  private async addRefusePath(world: World, scene: WorldNode): Promise<void> {
    const facet = scene.reaction?.facet !== undefined ? scene.scene?.facets[scene.reaction.facet] : undefined;
    const dim = reactionDim(scene);
    const about = facet?.topic || (dim ? DIMS.find((d) => d.id === dim)?.name : '') || '这个情境里最让他难受的那件事';
    try {
      const added = await this.attachBranch(
        world,
        scene,
        `他说“${scene.title}”这种日子不行，最在意“${about}”。写一个能真正解决这一点的选择，并写明解决它要押上什么`,
        true,
      );
      world.messages.push({
        role: 'assistant',
        kind: 'note',
        text: `你说「${scene.title}」不行，我补了一条针对“${about}”的路：${added.title}`,
        nodeId: scene.id,
        at: new Date().toISOString(),
      });
      this.save(world);
    } catch {
      // 补不上就算了：后面的选择里本来就有调整和调头
    }
  }

  /** 只读视图：只有图，没有对话、处境、表态 */
  shared(shareId: string) {
    const world = store.findByShare(String(shareId || ''));
    if (!world || world.version !== WORLD_VERSION || this.deleted.has(world.id)) {
      throw new WorldError('没有找到这个分享，链接可能有误或已被删除', 404);
    }
    return shareView(world);
  }

  /** 删除一个世界：文件、分享链接、模型运行的 Trace */
  remove(worldId: string): { traces: number } {
    const id = String(worldId || '');
    if (this.chatting.has(id)) throw new WorldError('正在处理上一句话，请稍后再删');
    const out = store.deleteWorld(id);
    if (!out.found) throw new WorldError('没有找到这个世界，可能已经删除', 404);
    this.deleted.add(id);
    return { traces: out.traces };
  }

  /* ───────────── 对话 ───────────── */

  /**
   * 处理用户的一句话。事件：
   *   world  世界有变化时的完整快照（新建、出图、加路之后）
   *   status 正在做什么，给页面显示进度
   *   done   这一轮结束，带最终的世界
   */
  async chat(
    input: { worldId?: string; text?: string; force?: boolean; nodeId?: string },
    emit: Emit,
    signal?: AbortSignal,
  ): Promise<void> {
    const text = String(input.text || '').trim();
    if (!text) throw new WorldError('请先说点什么');
    if (Array.from(text).length > MAX_INPUT) throw new WorldError(`一次最多输入 ${MAX_INPUT} 个字`);
    if (!this.hasModel()) throw new WorldError(NO_MODEL, 503);

    const world = input.worldId ? this.mustFind(input.worldId) : newWorld();
    if (this.chatting.has(world.id)) throw new WorldError('上一句话还在处理，请稍等');
    this.chatting.add(world.id);

    const say = (message: Omit<ChatMessage, 'at' | 'role'>) => {
      world.messages.push({ role: 'assistant', at: new Date().toISOString(), ...message });
    };

    try {
      if (world.stage === 'intake') recordIntake(world, text);
      world.messages.push({ role: 'user', kind: 'text', text, at: new Date().toISOString() });
      this.save(world);
      emit('world', world);
      emit('status', { text: '正在读你说的话' });

      const sink: HostSink = {
        kind: 'host',
        worldId: world.id,
        canAsk:
          world.stage === 'intake'
            ? !input.force && world.askRounds < WORLD_LIMITS.maxIntakeAsks
            : trailingAsks(world) < WORLD_LIMITS.maxAskRounds,
        finish: () => undefined,
      };
      let action: HostAction | undefined;
      try {
        const output = await this.runAgent('host', hostInput(world, sink.canAsk, input.nodeId), sink, {
          timeoutMs: HOST_TIMEOUT_MS,
          signal,
        });
        action = sink.action || (output.trim() ? { type: 'reply', text: plainReply(output, world) } : undefined);
      } finally {
        this.recordRun(world, 'host', sink);
      }
      if (!action) throw new Error('模型没有给出回应，请再说一次');

      if (action.type === 'ask') {
        if (world.stage === 'intake') world.askRounds += 1;
        say({ kind: 'ask', text: action.lead, questions: action.questions });
      } else if (action.type === 'card') {
        // 卡片只给一次：用户确认之后直接出图，不再问
        world.askRounds = WORLD_LIMITS.maxIntakeAsks;
        say({ kind: 'card', text: action.lead, card: action.card });
      } else if (action.type === 'reply') {
        say({ kind: 'text', text: action.text });
      } else if (action.type === 'start') {
        const root = createRoot(world, action.brief);
        say({ kind: 'note', text: `开始推演：${action.brief.title}` });
        this.save(world);
        emit('world', world);
        emit('status', { text: '正在写你眼前的几个选择' });
        await this.expand(world.id, root.id, true);
        if (root.status === 'failed') {
          say({ kind: 'text', text: `第一批选择没能生成：${root.error}。可以点起点上的“重试”。` });
        } else {
          say({
            kind: 'text',
            text: '沙盘长出来了。点一座建筑先看看它意味着什么，想去再点“前往这里”。走着走着想听我的看法，随时在这里说。',
          });
          if (action.brief.assumptions.length) {
            say({
              kind: 'assume',
              text: '有几件事你没说，我先这样假设。哪条不对，点一下告诉我，我把后面的路重画。',
              items: action.brief.assumptions,
            });
          }
          if (action.hint) say({ kind: 'text', text: action.hint });
        }
      } else if (action.type === 'branch') {
        const current = world.nodes[world.currentId || ''];
        if (!current) throw new Error('找不到小人所在的节点');
        emit('status', { text: '正在把这条路加到沙盘上' });
        try {
          const added = await this.attachBranch(world, current, action.idea);
          say({ kind: 'note', text: `已在「${current.title}」下面加了${added.kind === 'scene' ? '一种日子' : '一条路'}：${added.title}` });
        } catch (err) {
          say({ kind: 'text', text: `这条路没能加上：${errorText(err)}` });
        }
      } else if (action.type === 'portrait') {
        const portrait = { ...action.portrait, at: new Date().toISOString() };
        world.portrait = portrait;
        say({ kind: 'portrait', text: '', portrait });
      } else {
        const brief = world.brief;
        const current = world.nodes[world.currentId || ''];
        if (!brief || !current) throw new Error('沙盘还没有生成');
        brief.facts = [...brief.facts.filter((f) => !action.removeFacts.includes(f)), ...action.addFacts].slice(0, 20);
        brief.assumptions = brief.assumptions.filter((a) => !action.dropAssumptions.includes(a));
        if (action.cares) brief.cares = action.cares;
        if (action.limits) brief.limits = action.limits;
        if (action.fear) brief.fear = action.fear;
        if (action.strained) brief.strained = action.strained;
        if (action.releaseWithheld?.length) {
          brief.withheld = (brief.withheld || []).filter((w) => !action.releaseWithheld?.includes(w));
        }
        if (action.limits) {
          brief.limitsFrom = action.limits.length ? 'told' : brief.limitsFrom;
          recomputeCrossed(world);
        }
        discardStale(world, current.id);
        say({ kind: 'note', text: `${action.note.replace(/[。.]$/, '')}。正在按这个重画「${current.title}」后面的路。` });
        this.save(world);
        emit('world', world);
        emit('status', { text: '正在按新的情况重写后面的路' });
        if (current.status === 'sealed' || current.status === 'failed') await this.expand(world.id, current.id, true);
        else if (current.status === 'expanded') await this.build(world, current, { kind: 'refill' });
        const redrawn = current.children.map((id) => world.nodes[id]).filter((n) => n?.pos);
        if (current.status === 'failed') {
          say({ kind: 'text', text: `后面的路没能重画出来：${current.error}。可以点「${current.title}」重试。` });
        } else if (redrawn.length) {
          say({
            kind: 'text',
            text: `重画好了，「${current.title}」后面现在是：${redrawn.map((n) => n.title).join('、')}。点开建筑能看到我怎么用上你刚说的。`,
          });
        }
        // 记下这次补充之后，接着问这个话题还缺的信息
        if (action.questions?.length) say({ kind: 'ask', text: action.lead || '', questions: action.questions });
      }

      this.save(world);
      emit('done', world);
    } catch (err) {
      this.save(world);
      throw err instanceof WorldError ? err : new WorldError(errorText(err), 500);
    } finally {
      this.chatting.delete(world.id);
    }
  }
}

export function errorText(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/\b401\b|Incorrect API key|invalid.api.key/i.test(text)) {
    return '模型服务拒绝了这个 Key（401），请检查 config/config.local.js 里的 apiKey 是否有效';
  }
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}

/** 模型没有调用工具、直接说了一段话时，当作回答处理；不合规就换成固定的提示 */
function plainReply(output: string, world: World): string {
  const said = world.messages.filter((m) => m.role === 'user').map((m) => m.text);
  try {
    // 模型直接说出来的话没法让它重写，长度放宽一些，只拦编造的数字和概率
    return checkText('回答', output, LIMITS.reply * 2, knownText(world.brief, said));
  } catch {
    return '这个问题我没能组织好回答，请换个说法再问一次。';
  }
}

const LEVEL_TEXT = ['', '比现在差很多', '比现在差一些', '和现在差不多', '比现在好一些', '比现在好很多'];

export function elapsedText(months: number): string {
  if (months <= 0) return '现在';
  if (months < 12) return '约半年后';
  const years = Math.floor(months / 12);
  return months % 12 >= 6 ? `约 ${years} 年半后` : `约 ${years} 年后`;
}

function messageText(m: ChatMessage): string {
  if (m.kind === 'event') return `（在这里发生了一件事）${m.title}：${m.text}`;
  if (m.kind === 'assume') return `${m.text}\n${(m.items || []).join('；')}`;
  if (m.kind === 'portrait') return `（给了用户一张画像）${(m.portrait?.lines || []).map((l) => l.text).join('；')}`;
  if (m.kind === 'card') {
    return [
      m.text,
      '（给了用户一张“我对你的理解”卡片，这几项是你先猜的）',
      ...(m.card?.items || []).map((it) => `${it.label}：${it.value}（别的可能：${it.options.join(' / ')}）`),
    ].join('\n');
  }
  if (m.kind !== 'ask') return m.text;
  return [
    ...(m.text ? [m.text] : []),
    ...(m.questions || []).map((q) => (q.options.length ? `${q.q}（选项：${q.options.join(' / ')}）` : q.q)),
  ].join('\n');
}

/**
 * 出图前，用户的回答由程序直接记录，不靠模型转述：
 * 红线题答了（不管答什么）就算问过；选了“不想说”记为未知；小场景题记下他选了哪个、没选哪个。
 */
function recordIntake(world: World, text: string) {
  const intake = (world.intake ||= { limitAsked: false, limitWithheld: false, withheld: [] });
  const leans = (world.leans ||= []);
  const last = [...world.messages].reverse().find((m) => m.role === 'assistant' && m.kind !== 'note');
  const answer = text.trim();
  if (last?.kind === 'ask' && last.questions?.[0]) {
    const q = last.questions[0];
    if (answer === WITHHOLD) {
      const about = q.about || Array.from(q.q).slice(0, LIMITS.about).join('');
      if (!intake.withheld.includes(about)) intake.withheld.push(about);
      if (q.kind === 'limit') intake.limitWithheld = true;
    }
    if (q.kind === 'limit') intake.limitAsked = true;
    if (q.kind === 'lean' && answer !== WITHHOLD) {
      leans.push({ q: q.q, chose: answer, others: q.options.filter((o) => o !== answer && o !== WITHHOLD) });
    }
  }
  // 确认“我对你的理解”卡片：里面有红线一项，算问过
  if (last?.kind === 'card' && answer.startsWith('我确认了这张卡片') && last.card?.items.some((it) => /不能动|红线|底线/.test(it.label))) {
    intake.limitAsked = true;
  }
}

/**
 * 这个选择后面写情境时，允不允许顺带向用户提一个问题。
 * 这个选择问过了不再问；前两个选择问过就不问，免得每走一步都被问；有外面的事发生时，只要上一个选择没问过就可以问。
 */
function mayAsk(world: World, node: WorldNode, hasOutside: boolean): boolean {
  if (node.round < 1 || node.ask || node.asked) return false;
  const before = lineTo(world, node.id).filter((n) => n.kind === 'choice' && n.id !== node.id);
  const prev = before[before.length - 1];
  const prev2 = before[before.length - 2];
  if (prev?.ask) return false;
  return hasOutside || !prev2?.ask;
}

/** 这个情境后面写选择时，允不允许主动指出一点。至少走了两轮才有东西可说；前两个情境说过就不说 */
function mayNotice(world: World, node: WorldNode): boolean {
  if (node.round < 2 || node.notice) return false;
  const before = lineTo(world, node.id).filter((n) => n.kind === 'scene' && n.id !== node.id);
  return !before[before.length - 1]?.notice && !before[before.length - 2]?.notice;
}

/**
 * 小人站在一个节点上时，把这个节点带着的、还没说过的话放进对话：
 * 主持人注意到的一点、想问的一个问题。都不拦路，用户可以不理。
 */
function postArrival(world: World, node: WorldNode) {
  if (!node.visited || world.currentId !== node.id) return;
  const at = new Date().toISOString();
  if (node.notice && !node.noticed) {
    node.noticed = true;
    world.messages.push({ role: 'assistant', kind: 'notice', text: node.notice, nodeId: node.id, at });
  }
  if (!node.ask || node.asked) return;
  node.asked = true;
  world.messages.push({
    role: 'assistant',
    kind: 'ask',
    text: `走到「${node.title}」，想听听你的想法。不答也可以接着走，答了我会按你的想法重画后面的路。`,
    questions: [node.ask],
    nodeId: node.id,
    at: new Date().toISOString(),
  });
}

/** 最近连续追问了几次：从最后往前数助手的消息，遇到不是追问的就停（提示条不算） */
function trailingAsks(world: World): number {
  let n = 0;
  for (let i = world.messages.length - 1; i >= 0; i -= 1) {
    const m = world.messages[i];
    if (m.role !== 'assistant' || m.kind === 'note' || m.nodeId) continue;
    if (m.kind !== 'ask') break;
    n += 1;
  }
  return n;
}

const VERDICT_TEXT = { ok: '能接受', hard: '有点勉强', no: '不行' };
const dimName = (id: Dim) => DIMS.find((d) => d.id === id)?.name || id;

/** 他对这个情境的态度，写成一句话 */
function reactionText(n: WorldNode): string {
  const r = n.reaction;
  if (!r) return '';
  const facet = r.facet !== undefined ? n.scene?.facets[r.facet]?.topic : '';
  return `${VERDICT_TEXT[r.verdict]}${facet ? `（最在意：${facet}）` : ''}${r.note ? `，他说：${r.note}` : ''}`;
}

function factsText(n: WorldNode): string[] {
  return (n.scene?.facets || []).map((f) => `${f.topic}：${f.text}（${dimName(f.dim)}${f.change > 0 ? '升' : '降'}）`);
}

/** 给 host 的输入 */
function hostInput(world: World, canAsk: boolean, selectedId?: string) {
  const conversation = world.messages
    .filter((m) => m.kind !== 'note')
    .slice(-16)
    .map((m) => ({ who: m.role === 'user' ? '用户' : '你', text: messageText(m) }));
  if (world.stage === 'intake' || !world.brief) {
    return { stage: 'intake', canAsk, conversation, asked: world.askRounds, limitAsked: Boolean(world.intake?.limitAsked) };
  }
  const current = world.nodes[world.currentId || ''] || world.nodes[world.rootId || ''];
  const line = lineTo(world, current.id);
  const onLine = new Set(line.map((n) => n.id));
  const picked = selectedId && selectedId !== current.id ? world.nodes[selectedId] : undefined;
  // 走过的其他线：每条取走得最远的那个节点
  const others = Object.values(world.nodes)
    .filter((n) => n.visited && !onLine.has(n.id) && !n.children.some((id) => world.nodes[id]?.visited))
    .slice(0, 4)
    .map((n) => ({
      path: lineTo(world, n.id).slice(1).map((x) => x.title),
      when: elapsedText(n.elapsedMonths),
      state: stateText(n),
    }));
  const done = reactions(world);
  return {
    stage: 'ready',
    canAsk,
    conversation,
    world: {
      brief: {
        question: world.brief.question,
        facts: world.brief.facts,
        assumptions: world.brief.assumptions,
        cares: world.brief.cares,
        limits: world.brief.limits,
        fear: world.brief.fear,
        withheld: world.brief.withheld,
        leans: world.leans,
      },
      line: line.map((n) => lineEntry(world, n)),
      current: {
        id: current.id,
        title: current.title,
        summary: current.summary,
        ...(current.insight ? { insight: current.insight } : {}),
        when: elapsedText(current.elapsedMonths),
        state: stateText(current),
        paths: current.children
          .map((id) => world.nodes[id])
          .filter((n) => n?.pos)
          .map((n) => ({ title: n.title, summary: n.summary, gain: n.choice?.gain, giveUp: n.choice?.giveUp, insight: n.insight })),
      },
      ...(picked?.pos
        ? {
            selected: {
              title: picked.title,
              summary: picked.summary,
              when: elapsedText(picked.elapsedMonths),
              state: stateText(picked),
              gain: picked.choice?.gain,
              giveUp: picked.choice?.giveUp,
              insight: picked.insight,
              path: lineTo(world, picked.id).slice(1).map((x) => x.title),
            },
          }
        : {}),
      ...(others.length ? { otherLines: others } : {}),
      portraitReady: done.length >= PORTRAIT_MIN,
      reactedCount: done.length,
      signals: signals(world),
      tally: tally(world),
      picks: picks(world),
    },
  };
}

function stateText(node: WorldNode) {
  return Object.fromEntries(DIMS.map((d) => [d.name, LEVEL_TEXT[node.state[d.id]] || '']));
}

/** 线上的一个节点，写成给模型看的一条 */
function lineEntry(world: World, n: WorldNode) {
  if (n.kind === 'scene') {
    return {
      kind: '情境',
      id: n.id,
      title: n.title,
      moment: n.scene?.moment,
      cond: n.scene?.cond,
      when: elapsedText(n.elapsedMonths),
      facets: factsText(n),
      ...(n.reaction ? { reaction: reactionText(n) } : {}),
      ...(n.scene?.cause === 'outside' ? { outside: n.scene.tone === 'good' ? '外面发生了一件好事' : '外面发生了一件坏事' } : {}),
      ...(n.hits?.length ? { hits: n.hits.map((h) => h.text) } : {}),
    };
  }
  if (n.kind === 'choice') {
    return { kind: '选择', id: n.id, title: n.title, did: n.choice?.label, gain: n.choice?.gain, giveUp: n.choice?.giveUp };
  }
  return { kind: '起点', id: n.id, title: n.title, summary: n.summary };
}

/** 创建写选择或写情境用的运行上下文 */
function makeSink(
  world: World,
  node: WorldNode,
  mode: BuildMode,
  count: { min: number; max: number },
  had: number,
  known: string,
): BuilderSink {
  const base = { kind: 'builder' as const, worldId: world.id, known, failures: 0, finish: () => undefined };
  const taken = node.children.map((id) => world.nodes[id]?.title || '');
  if (node.kind === 'choice') {
    const outside = mode.kind === 'normal' && had === 0 ? plannedOutside(world, node) : null;
    return {
      ...base,
      what: 'scenes',
      need: {
        ...count,
        taken,
        outside,
        idea: mode.kind === 'idea',
        limitCount: world.brief?.limits?.length || 0,
        ask: mode.kind === 'normal' && had === 0 && mayAsk(world, node, Boolean(outside)),
      },
    };
  }
  const strained = node.hits?.find((h) => h.rule === 'strain')?.dim || null;
  return {
    ...base,
    what: 'choices',
    need: {
      ...count,
      taken,
      first: node.kind === 'start',
      mend: mode.kind === 'idea' ? null : strained,
      idea: mode.kind === 'idea',
      auto: mode.kind === 'idea' && Boolean(mode.auto),
      notice: mode.kind === 'normal' && had === 0 && mayNotice(world, node),
    },
  };
}

/** 给 worldbuilder 和 scenewriter 的输入：处境、一路走过来的线、这次要写什么 */
function builderInput(world: World, node: WorldNode, sink: BuilderSink, mode: BuildMode) {
  const brief = world.brief;
  const parent = node.parentId ? world.nodes[node.parentId] : undefined;
  const count = sink.need.min === sink.need.max ? `${sink.need.min} 个` : `${sink.need.min} 到 ${sink.need.max} 个`;
  const common = {
    brief: {
      question: brief?.question,
      facts: brief?.facts,
      assumptions: brief?.assumptions,
      cares: brief?.cares,
      limits: (brief?.limits || []).map((l, i) => ({ index: i, text: l.text, ...(l.dim ? { dim: l.dim } : {}) })),
      fear: brief?.fear,
      strained: (brief?.strained || []).map(dimName),
      withheld: brief?.withheld,
      leans: world.leans,
    },
    line: lineTo(world, node.id).map((n, i) => ({ step: i, ...lineEntry(world, n) })),
    now: { title: node.title, kind: node.kind, when: elapsedText(node.elapsedMonths), state: stateText(node) },
    existing: sink.need.taken,
    rejected: (parent?.children || [])
      .filter((id) => id !== node.id)
      .map((id) => world.nodes[id]?.title)
      .filter(Boolean),
    roundsLeft: WORLD_LIMITS.maxRounds - node.round,
  };
  if (sink.what === 'scenes') {
    return {
      ...common,
      need: {
        count,
        outside: sink.need.outside ? (sink.need.outside === 'good' ? '好事' : '坏事') : null,
        idea: mode.kind === 'idea' ? mode.idea : null,
        ask: Boolean(sink.need.ask),
      },
    };
  }
  const refuse = node.hits?.find((h) => h.rule === 'refuse');
  return {
    ...common,
    need: {
      count,
      first: sink.need.first,
      mend: sink.need.mend ? dimName(sink.need.mend) : null,
      refuse: refuse && mode.kind === 'normal' ? refuse.text : null,
      idea: mode.kind === 'idea' ? mode.idea : null,
      notice: Boolean(sink.need.notice),
    },
  };
}
