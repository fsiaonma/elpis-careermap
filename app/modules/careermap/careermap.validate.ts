import type { AskKind, AskQuestion, BriefCard, Brief, Dim, DimValues, Facet, Limit, Portrait, WorldEvent } from '../../contracts/careermap.types';
import { DIMS, DURATIONS, LOOKS, PLACES } from '../../contracts/careermap.types';
import type { ChoiceDraft, NodeDraft, SceneDraft } from './careermap.world';

/**
 * 校验模型提交的内容。模型写什么不受限制，但这里列出的规则违反了就拒绝，
 * 错误信息原样回给模型，让它改正后重新提交。
 *
 * 规则来自 spec 3.5 和 plan 3.7：
 * 不编造金额和百分比（用户自己说过的数字可以原样引用）、不给成功概率、
 * 每条路必须同时写出得到什么和放弃什么。
 */

export const LIMITS = {
  title: 14,
  summary: 70,
  category: 6,
  label: 24,
  item: 36,
  eventTitle: 18,
  eventText: 90,
  briefTitle: 16,
  question: 60,
  start: 20,
  fact: 60,
  cares: 60,
  ask: 50,
  lead: 60,
  hint: 80,
  option: 16,
  reply: 400,
  idea: 60,
  insight: 60,
  gap: 5,
  keyword: 12,
  notice: 90,
  assumption: 40,
  cardLabel: 8,
  cardValue: 16,
  moment: 60,
  cond: 40,
  facetTopic: 6,
  facetText: 36,
  limitText: 24,
  fear: 30,
  about: 8,
  portraitLine: 80,
  portraitAsk: 50,
  portraitGap: 90,
};

const len = (s: string) => Array.from(s).length;
const squash = (s: string) => s.replace(/[\s,，]/g, '').toLowerCase();

const MONEY = /[¥￥$]\s*\d[\d.,]*\s*(?:k|w|万|千|元)?|\d[\d.,]*\s*(?:k|w|万|千|元|块)(?![a-z])/gi;
const PERCENT = /\d+(?:\.\d+)?\s*[%％]|百分之[一二三四五六七八九十百\d]+|[一二两三四五六七八九]成(?![不员为功长熟本立果绩就了年人都家])/g;
const PROBABILITY = /概率|成功率|几率|胜算|可能性(?:很|较|非常|极|更)?(?:大|高|低|小)/;

/** 检查一段文字。known 是用户说过的全部内容（去掉空白后），里面出现过的数字允许原样引用 */
export function checkText(label: string, text: unknown, max: number, known: string): string {
  if (typeof text !== 'string' || !text.trim()) throw new Error(`${label}不能为空`);
  const value = text.trim();
  if (len(value) > max) throw new Error(`${label}最多 ${max} 个字，现在是 ${len(value)} 个字`);
  for (const pattern of [MONEY, PERCENT]) {
    for (const hit of value.match(pattern) || []) {
      if (!known.includes(squash(hit))) {
        throw new Error(
          `${label}里的“${hit}”是用户没有说过的${pattern === MONEY ? '金额' : '比例'}，不能编造数字。改用“更高”“差不多”“明显更低”这类说法`,
        );
      }
    }
  }
  const prob = PROBABILITY.exec(value);
  if (prob) throw new Error(`${label}不能给出成功概率（出现了“${prob[0]}”）`);
  return value;
}

/** 用户说过的全部内容，用来判断一个数字是不是用户自己给的 */
export function knownText(brief: Pick<Brief, 'facts' | 'question' | 'cares'> | undefined, extra: string[] = []): string {
  return squash([...(brief?.facts || []), brief?.question || '', brief?.cares || '', ...extra].join('|'));
}

function list(label: string, input: unknown, min: number, max: number): unknown[] {
  if (!Array.isArray(input)) throw new Error(`${label}必须是数组`);
  if (input.length < min || input.length > max) {
    throw new Error(`${label}需要 ${min === max ? min : `${min} 到 ${max}`} 条，现在是 ${input.length} 条`);
  }
  return input;
}

export interface NodesNeed {
  min: number;
  max: number;
  /** 这次是否必须写一件事，好事还是坏事 */
  event: WorldEvent['tone'] | null;
  /** 已有的兄弟节点标题，新节点不能和它们重名 */
  taken: string[];
  /** 这次允不允许顺带向用户提一个问题 */
  ask?: boolean;
  /** 这次允不允许主动指出一点（走过的路和用户在意的事对不上之类） */
  notice?: boolean;
}

export interface NodesResult {
  event?: WorldEvent;
  ask?: AskQuestion;
  notice?: string;
  nodes: NodeDraft[];
}

export function validateNodes(input: unknown, need: NodesNeed, known: string): NodesResult {
  const body = (input || {}) as Record<string, unknown>;
  const rawNodes = list('nodes', body.nodes, need.min, need.max);

  let event: WorldEvent | undefined;
  if (need.event) {
    const e = (body.event || {}) as Record<string, unknown>;
    if (!body.event) throw new Error('这次必须在 event 里写一件发生在用户身上的事，nodes 是对这件事的几种应对');
    event = {
      title: checkText('event.title', e.title, LIMITS.eventTitle, known),
      text: checkText('event.text', e.text, LIMITS.eventText, known),
      tone: need.event,
    };
  }

  const titles = new Set(need.taken.map(squash));
  const nodes = rawNodes.map((raw, i): NodeDraft => {
    const n = (raw || {}) as Record<string, unknown>;
    const at = `nodes[${i}]`;
    const title = checkText(`${at}.title`, n.title, LIMITS.title, known);
    if (titles.has(squash(title))) throw new Error(`${at}.title“${title}”和已有的节点重名，换一个不同的走向`);
    titles.add(squash(title));

    const look = String(n.look || '');
    if (!LOOKS.some((l) => l.id === look)) {
      throw new Error(`${at}.look 只能是 ${LOOKS.map((l) => l.id).join('、')} 之一，收到了“${look}”`);
    }

    const c = (n.choice || {}) as Record<string, unknown>;
    const duration = String(c.duration || '');
    if (!DURATIONS.some((d) => d.id === duration)) {
      throw new Error(`${at}.choice.duration 只能是 ${DURATIONS.map((d) => d.id).join('、')} 之一`);
    }
    const gain = list(`${at}.choice.gain`, c.gain, 1, 3).map((g, k) =>
      checkText(`${at}.choice.gain[${k}]`, g, LIMITS.item, known),
    );
    const giveUp = list(`${at}.choice.giveUp`, c.giveUp, 1, 3).map((g, k) =>
      checkText(`${at}.choice.giveUp[${k}]`, g, LIMITS.item, known),
    );

    const rawDelta = (c.delta || {}) as Record<string, unknown>;
    const delta = {} as DimValues;
    for (const d of DIMS) {
      const v = Number(rawDelta[d.id] ?? 0);
      if (!Number.isInteger(v) || v < -2 || v > 2) {
        throw new Error(`${at}.choice.delta.${d.id} 必须是 -2 到 2 的整数`);
      }
      delta[d.id] = v;
    }
    const values = Object.values(delta);
    if (values.every((v) => v === 0)) throw new Error(`${at}.choice.delta 不能全是 0，这一步总有东西变了`);
    if (values.every((v) => v > 0)) throw new Error(`${at}.choice.delta 不能每一项都变好，每个选择都有代价`);

    // 还缺什么、搜索关键词是锦上添花：写得不合格就当作没有，不为此让模型重写。
    // 缺什么画在路上，只留 3 到 5 个字；模型写长了就截到 5 个字，不整条丢掉。
    const gap = (Array.isArray(n.gap) ? n.gap : [])
      .map((g) => {
        const full = lenient(g, 40, known);
        return full ? Array.from(full).slice(0, LIMITS.gap).join('') : '';
      })
      .filter(Boolean)
      .slice(0, 3);
    const jobKeyword = String(n.jobKeyword ?? '').trim();

    return {
      title,
      summary: checkText(`${at}.summary`, n.summary, LIMITS.summary, known),
      category: checkText(`${at}.category`, n.category, LIMITS.category, known),
      look: look as NodeDraft['look'],
      fromUser: n.fromUser === true,
      end: n.end === true,
      insight: checkText(`${at}.insight`, n.insight, LIMITS.insight, known),
      ...(gap.length ? { gap } : {}),
      ...(jobKeyword && len(jobKeyword) <= LIMITS.keyword ? { jobKeyword } : {}),
      choice: {
        label: checkText(`${at}.choice.label`, c.label, LIMITS.label, known),
        gain,
        giveUp,
        duration: duration as NodeDraft['choice']['duration'],
        delta,
      },
    };
  });

  // 顺带的问题是锦上添花：不允许问、或写得不合格，就当作没有，不为此让模型重写
  let ask: AskQuestion | undefined;
  if (need.ask && body.ask) {
    try {
      const [q] = validateQuestions({ questions: [body.ask] });
      checkText('ask.q', q.q, LIMITS.ask, known);
      if (q.options.length >= 2) ask = q;
    } catch {
      ask = undefined;
    }
  }

  const notice = need.notice ? lenient(body.notice, LIMITS.notice, known) : '';

  return { ...(event ? { event } : {}), ...(ask ? { ask } : {}), ...(notice ? { notice } : {}), nodes };
}

/** 可有可无的一段文字：合格就用，不合格当作没写 */
function lenient(text: unknown, max: number, known: string): string {
  if (typeof text !== 'string' || !text.trim()) return '';
  try {
    return checkText('', text, max, known);
  } catch {
    return '';
  }
}

/** 校验整理好的处境。处境里的内容来自用户，数字不做限制 */
export function validateBrief(input: unknown): Brief {
  const b = (input || {}) as Record<string, unknown>;
  const text = (label: string, v: unknown, max: number) => {
    const s = String(v ?? '').trim();
    if (!s) throw new Error(`${label}不能为空`);
    if (len(s) > max) throw new Error(`${label}最多 ${max} 个字，现在是 ${len(s)} 个字`);
    return s;
  };
  const facts = list('facts', b.facts, 1, 14).map((f, i) => text(`facts[${i}]`, f, LIMITS.fact));
  const assumptions = (Array.isArray(b.assumptions) ? b.assumptions : [])
    .map((a) => Array.from(String(a ?? '').trim()).slice(0, LIMITS.assumption).join(''))
    .filter(Boolean)
    .slice(0, 6);
  const city = String(b.city ?? '').trim();
  const limits: Limit[] = (Array.isArray(b.limits) ? b.limits : [])
    .map((raw): Limit | null => {
      const l = (raw || {}) as Record<string, unknown>;
      const t = Array.from(String(l.text ?? '').trim()).slice(0, LIMITS.limitText).join('');
      if (!t) return null;
      const dim = DIMS.find((d) => d.id === l.dim)?.id;
      const floor = Number(l.floor) === 2 ? 2 : 3;
      return { text: t, ...(dim ? { dim, floor } : {}) };
    })
    .filter((l): l is Limit => Boolean(l))
    .slice(0, 3);
  const strained = [...new Set((Array.isArray(b.strained) ? b.strained : []).map((d) => DIMS.find((x) => x.id === d)?.id))]
    .filter((d): d is Dim => Boolean(d))
    .slice(0, 2);
  const fear = Array.from(String(b.fear ?? '').trim()).slice(0, LIMITS.fear).join('');
  return {
    limits,
    strained,
    ...(fear ? { fear } : {}),
    title: text('title', b.title, LIMITS.briefTitle),
    question: text('question', b.question, LIMITS.question),
    start: text('start', b.start, LIMITS.start),
    facts,
    cares: Array.from(String(b.cares ?? '').trim()).slice(0, LIMITS.cares).join(''),
    assumptions,
    ...(city ? { city: city.slice(0, 10) } : {}),
  };
}

/** 追问前面的一句引导语：说明为什么要问这些。可以不给 */
export function validateLead(input: unknown): string {
  const lead = String((input as { lead?: unknown })?.lead ?? '').trim();
  if (len(lead) > LIMITS.lead) throw new Error(`lead 最多 ${LIMITS.lead} 个字，现在是 ${len(lead)} 个字`);
  return lead;
}

const ASK_KINDS: AskKind[] = ['fact', 'limit', 'lean', 'fear'];

/** 追问里程序统一加上的选项：用户不想回答时点它，这一项就记为未知 */
export const WITHHOLD = '不想说';

export function validateQuestions(input: unknown): AskQuestion[] {
  const body = (input || {}) as Record<string, unknown>;
  return list('questions', body.questions, 1, 3).map((raw, i) => {
    const q = (raw || {}) as Record<string, unknown>;
    const text = String(q.q ?? '').trim();
    if (!text) throw new Error(`questions[${i}].q 不能为空`);
    if (len(text) > LIMITS.ask) throw new Error(`questions[${i}].q 最多 ${LIMITS.ask} 个字`);
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o ?? '').trim()).filter(Boolean) : [];
    if (options.length === 1 || options.length > 4) {
      throw new Error(`questions[${i}].options 要么不给，要么给 2 到 4 个`);
    }
    const long = options.find((o) => len(o) > LIMITS.option);
    if (long) throw new Error(`questions[${i}].options 里的“${long}”太长，每个选项最多 ${LIMITS.option} 个字`);
    const kind = ASK_KINDS.includes(q.kind as AskKind) ? (q.kind as AskKind) : undefined;
    const about = Array.from(String(q.about ?? '').trim()).slice(0, LIMITS.about).join('');
    // 红线、最怕什么、涉及家人伴侣健康的问题，选项末尾固定带“不想说”
    const personal = q.personal === true || kind === 'limit' || kind === 'fear';
    if (personal && options.length && !options.includes(WITHHOLD)) options.push(WITHHOLD);
    return { q: text, options, ...(kind ? { kind } : {}), ...(about ? { about } : {}) };
  });
}

/** “我对你的理解”卡片：已经知道的事，加上 3 到 6 项先猜了一个值、等用户确认或改的事 */
export function validateCard(input: unknown): BriefCard {
  const body = (input || {}) as Record<string, unknown>;
  const clip = (v: unknown, max: number) => Array.from(String(v ?? '').trim()).slice(0, max).join('');
  const known = (Array.isArray(body.known) ? body.known : []).map((k) => clip(k, LIMITS.fact)).filter(Boolean).slice(0, 8);
  const items = list('items', body.items, 3, 6).map((raw, i) => {
    const it = (raw || {}) as Record<string, unknown>;
    const label = String(it.label ?? '').trim();
    const value = String(it.value ?? '').trim();
    if (!label || len(label) > LIMITS.cardLabel) throw new Error(`items[${i}].label 不能为空，最多 ${LIMITS.cardLabel} 个字`);
    if (!value || len(value) > LIMITS.cardValue) throw new Error(`items[${i}].value 不能为空，最多 ${LIMITS.cardValue} 个字`);
    const options = [...new Set((Array.isArray(it.options) ? it.options : []).map((o) => String(o ?? '').trim()))].filter(
      (o) => o && o !== value,
    );
    if (options.length < 1 || options.length > 3) throw new Error(`items[${i}].options 要给 1 到 3 个和 value 不同的选项`);
    const long = options.find((o) => len(o) > LIMITS.cardValue);
    if (long) throw new Error(`items[${i}].options 里的“${long}”太长，每个最多 ${LIMITS.cardValue} 个字`);
    return { label, value, options };
  });
  if (!items.some((it) => /不能动|红线|底线/.test(it.label))) {
    throw new Error('卡片里必须有一项是他不能动的事（label 写“不能动的事”），先猜一个最常见的值，让他确认或改');
  }
  return { known, items };
}


/* ───────────── v3：选择和情境 ───────────── */

const LIFE_DIMS: Dim[] = ['life', 'family', 'body'];
const WORK_DIMS: Dim[] = ['income', 'growth', 'stability'];
const STANCES = ['on', 'adjust', 'turn'] as const;

export interface ChoicesNeed {
  min: number;
  max: number;
  /** 已有的兄弟节点标题 */
  taken: string[];
  /** 起点后面的第一批：全部是“接着走” */
  first: boolean;
  /** 必须有一条选择修复这个维度 */
  mend: Dim | null;
  /** 用户自己写了一条路：只写这一条，不查“有接着走也有调整”的混合 */
  idea: boolean;
  /** 程序补路：这一条要针对某件事，不是用户自己提的 */
  auto?: boolean;
  notice?: boolean;
}

export interface ChoicesResult {
  nodes: ChoiceDraft[];
  notice?: string;
}

export function validateChoices(input: unknown, need: ChoicesNeed, known: string): ChoicesResult {
  const body = (input || {}) as Record<string, unknown>;
  const raw = list('nodes', body.nodes, need.min, need.max);
  const titles = new Set(need.taken.map(squash));
  const nodes = raw.map((r, i): ChoiceDraft => {
    const n = (r || {}) as Record<string, unknown>;
    const at = `nodes[${i}]`;
    const title = checkText(`${at}.title`, n.title, LIMITS.title, known);
    if (titles.has(squash(title))) throw new Error(`${at}.title“${title}”和已有的节点重名，换一个不同的走向`);
    titles.add(squash(title));
    const look = String(n.look || '');
    if (!LOOKS.some((l) => l.id === look)) {
      throw new Error(`${at}.look 只能是 ${LOOKS.map((l) => l.id).join('、')} 之一，收到了“${look}”`);
    }
    const c = (n.choice || {}) as Record<string, unknown>;
    const gain = list(`${at}.choice.gain`, c.gain, 1, 3).map((g, k) => checkText(`${at}.choice.gain[${k}]`, g, LIMITS.item, known));
    const giveUp = list(`${at}.choice.giveUp`, c.giveUp, 1, 3).map((g, k) => checkText(`${at}.choice.giveUp[${k}]`, g, LIMITS.item, known));
    const stance = String(c.stance || 'on') as ChoiceDraft['stance'];
    if (!STANCES.includes(stance)) throw new Error(`${at}.choice.stance 只能是 on、adjust、turn 之一`);
    const mendRaw = String(c.mend || '');
    const mend = DIMS.find((d) => d.id === mendRaw)?.id;
    const gap = (Array.isArray(n.gap) ? n.gap : [])
      .map((g) => {
        const full = lenient(g, 40, known);
        return full ? Array.from(full).slice(0, LIMITS.gap).join('') : '';
      })
      .filter(Boolean)
      .slice(0, 3);
    const jobKeyword = String(n.jobKeyword ?? '').trim();
    return {
      title,
      summary: checkText(`${at}.summary`, n.summary, LIMITS.summary, known),
      category: checkText(`${at}.category`, n.category, LIMITS.category, known),
      look: look as ChoiceDraft['look'],
      fromUser: n.fromUser === true,
      end: n.end === true,
      insight: checkText(`${at}.insight`, n.insight, LIMITS.insight, known),
      ...(gap.length ? { gap } : {}),
      ...(jobKeyword && len(jobKeyword) <= LIMITS.keyword ? { jobKeyword } : {}),
      label: checkText(`${at}.choice.label`, c.label, LIMITS.label, known),
      gain,
      giveUp,
      stance: need.first ? 'on' : stance,
      ...(mend ? { mend } : {}),
    };
  });
  if (!need.first && !need.idea && nodes.length >= 2) {
    if (!nodes.some((n) => n.stance === 'on')) throw new Error('这一批里至少要有一条是“接着走”（stance 为 on）');
    if (!nodes.some((n) => n.stance !== 'on')) {
      throw new Error('这一批里至少要有一条是“调整或调头”（stance 为 adjust 或 turn），不能全是接着走');
    }
  }
  if (need.mend && !nodes.some((n) => n.mend === need.mend)) {
    const name = DIMS.find((d) => d.id === need.mend)?.name;
    throw new Error(`用户现在“${name}”吃紧，这一批里至少有一条选择的 choice.mend 要填 ${need.mend}，它的内容就是修复“${name}”`);
  }
  const notice = need.notice ? lenient(body.notice, LIMITS.notice, known) : '';
  return { nodes, ...(notice ? { notice } : {}) };
}

export interface ScenesNeed {
  min: number;
  max: number;
  taken: string[];
  /** 这一批里必须正好有一个“外面发生的事”，好事还是坏事 */
  outside: WorldEvent['tone'] | null;
  /** 用户自己写了一种情况：只写这一个，不查批内搭配 */
  idea: boolean;
  /** 红线的数量，用来检查 crosses 序号 */
  limitCount: number;
  ask?: boolean;
}

export interface ScenesResult {
  scenes: SceneDraft[];
  ask?: AskQuestion;
}

export function validateScenes(input: unknown, need: ScenesNeed, known: string): ScenesResult {
  const body = (input || {}) as Record<string, unknown>;
  const raw = list('scenes', body.scenes, need.min, need.max);
  const titles = new Set(need.taken.map(squash));
  const scenes = raw.map((r, i): SceneDraft => {
    const n = (r || {}) as Record<string, unknown>;
    const at = `scenes[${i}]`;
    const title = checkText(`${at}.title`, n.title, LIMITS.title, known);
    if (titles.has(squash(title))) throw new Error(`${at}.title“${title}”和已有的节点重名`);
    titles.add(squash(title));
    const moment = checkText(`${at}.moment`, n.moment, LIMITS.moment, known);
    if (!moment.includes('你')) throw new Error(`${at}.moment 要用第二人称写一个具体时刻，里面要有“你”`);
    const cond = checkText(`${at}.cond`, n.cond, LIMITS.cond, known);
    if (!cond.startsWith('如果')) throw new Error(`${at}.cond 要以“如果”开头，写明什么情况下会是这样`);
    const duration = String(n.duration || '');
    if (!DURATIONS.some((d) => d.id === duration)) {
      throw new Error(`${at}.duration 只能是 ${DURATIONS.map((d) => d.id).join('、')} 之一`);
    }
    const place = String(n.place || 'field');
    if (!PLACES.some((p) => p.id === place)) throw new Error(`${at}.place 只能是 ${PLACES.map((p) => p.id).join('、')} 之一`);
    const facets = list(`${at}.facets`, n.facets, 2, 4).map((f, k): Facet => {
      const x = (f || {}) as Record<string, unknown>;
      const dim = DIMS.find((d) => d.id === x.dim)?.id;
      if (!dim) throw new Error(`${at}.facets[${k}].dim 只能是 ${DIMS.map((d) => d.id).join('、')} 之一`);
      const change = Number(x.change);
      if (![-2, -1, 1, 2].includes(change)) throw new Error(`${at}.facets[${k}].change 只能是 -2、-1、1、2`);
      return {
        topic: checkText(`${at}.facets[${k}].topic`, x.topic, LIMITS.facetTopic, known),
        text: checkText(`${at}.facets[${k}].text`, x.text, LIMITS.facetText, known),
        dim,
        change,
        ...(x.assumed === true ? { assumed: true } : {}),
      };
    });
    if (!facets.some((f) => f.change > 0)) throw new Error(`${at}.facets 里要有至少一件变好的事，没有全坏的日子`);
    if (!facets.some((f) => f.change < 0)) throw new Error(`${at}.facets 里要有至少一件变差的事，没有全好的日子`);
    if (!facets.some((f) => LIFE_DIMS.includes(f.dim))) {
      throw new Error(`${at}.facets 里至少一件要落在生活、家庭、身体（life、family、body）上，不能只写工作`);
    }
    const cause = n.cause === 'outside' ? 'outside' : 'path';
    const crosses = (Array.isArray(n.crosses) ? n.crosses : [])
      .map(Number)
      .filter((k) => Number.isInteger(k) && k >= 0 && k < need.limitCount);
    return { title, category: checkText(`${at}.category`, n.category, LIMITS.category, known), moment, cond, duration: duration as SceneDraft['duration'], place: place as SceneDraft['place'], facets, cause, crosses };
  });

  const outside = scenes.filter((s) => s.cause === 'outside').length;
  if (need.outside && outside !== 1) throw new Error('这一批里必须正好有一个情境的 cause 是 outside：外面发生了一件事，其余是 path');
  if (!need.outside && outside > 0) throw new Error('这次不要写外面发生的事，cause 全部用 path');

  if (!need.idea && scenes.length >= 2) {
    const work = (s: SceneDraft) =>
      s.facets.filter((f) => WORK_DIMS.includes(f.dim)).reduce((a, f) => a + f.change, 0);
    if (!scenes.some((s) => work(s) > 0)) throw new Error('这一批里至少有一个情境是事业向好的（收入、成长、稳定上总体是升）');
    if (!scenes.some((s) => work(s) <= 0)) throw new Error('这一批里至少有一个情境是事业不如预期的（收入、成长、稳定上总体不升）');
  }

  let ask: AskQuestion | undefined;
  if (need.ask && body.ask) {
    try {
      const [q] = validateQuestions({ questions: [body.ask] });
      checkText('ask.q', q.q, LIMITS.ask, known);
      if (q.options.length >= 2) ask = q;
    } catch {
      ask = undefined;
    }
  }
  return { scenes, ...(ask ? { ask } : {}) };
}

/* ───────────── 画像 ───────────── */

const LABELS = /型人格|MBTI|你是一个.{0,12}的人/;

export function validatePortrait(input: unknown, shown: Set<string>, known: string): Omit<Portrait, 'at'> {
  const body = (input || {}) as Record<string, unknown>;
  const lines = list('lines', body.lines, 2, 4).map((raw, i) => {
    const l = (raw || {}) as Record<string, unknown>;
    const text = checkText(`lines[${i}].text`, l.text, LIMITS.portraitLine, known);
    if (LABELS.test(text)) throw new Error(`lines[${i}].text 不要给人贴类型标签，只说这几次的反应`);
    const from = [...new Set((Array.isArray(l.from) ? l.from : []).map(String))];
    if (!from.length) throw new Error(`lines[${i}].from 至少要指向一个节点编号`);
    const bad = from.find((id) => !shown.has(id));
    if (bad) throw new Error(`lines[${i}].from 里的“${bad}”不是图上已有的节点编号`);
    return { text, from };
  });
  const ask = checkText('ask', body.ask, LIMITS.portraitAsk, known);
  const gap = body.gap ? lenient(body.gap, LIMITS.portraitGap, known) : '';
  if (gap && LABELS.test(gap)) throw new Error('gap 不要给人贴类型标签');
  return { lines, ...(gap ? { gap } : {}), ask };
}
