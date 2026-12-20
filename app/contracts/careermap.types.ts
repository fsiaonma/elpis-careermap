/** 节点的外观。模型只能从这 12 种里选，选不出用 crossroad */
export const LOOKS = [
  { id: 'office', name: '写字楼', hint: '普通公司、成熟团队里的岗位' },
  { id: 'campus', name: '大厂园区', hint: '大型互联网或科技公司' },
  { id: 'garage', name: '创业车库', hint: '创业公司、小团队、自己创业' },
  { id: 'studio', name: '独立工作室', hint: '独立开发、自由职业、做内容' },
  { id: 'school', name: '学校', hint: '读书、培训、考证、当老师' },
  { id: 'home', name: '住宅', hint: '家庭、生活安排、休整' },
  { id: 'landmark', name: '城市地标', hint: '换城市、出国' },
  { id: 'hospital', name: '医院', hint: '健康、生育、照顾家人' },
  { id: 'station', name: '车站', hint: '离开、被裁、空档期' },
  { id: 'institution', name: '机关单位', hint: '银行、国企、事业单位、公务员' },
  { id: 'site', name: '工地', hint: '转型中、还在搭建、结果未定' },
  { id: 'crossroad', name: '路口', hint: '暂时不动、再观望，或以上都不合适' },
] as const;

export type Look = (typeof LOOKS)[number]['id'];

/**
 * 状态栏的七个维度。前五个是工作本身，后两个是容易被忽略的软性条件：
 * 家庭（家人、伴侣、孩子），身体（精力、睡眠、压力）。
 */
export const DIMS = [
  { id: 'income', name: '收入' },
  { id: 'growth', name: '成长' },
  { id: 'stability', name: '稳定' },
  { id: 'life', name: '生活' },
  { id: 'time', name: '时间' },
  { id: 'family', name: '家庭' },
  { id: 'body', name: '身体' },
] as const;

export type Dim = (typeof DIMS)[number]['id'];
export type DimValues = Record<Dim, number>;

/** 每一步的大致时长 */
export const DURATIONS = [
  { id: 'half', name: '半年内', months: 6 },
  { id: 'one', name: '约 1 年', months: 12 },
  { id: 'two', name: '约 2 年', months: 24 },
  { id: 'three', name: '3 年以上', months: 36 },
] as const;

export type Duration = (typeof DURATIONS)[number]['id'];

/**
 * 节点的依据：told 你说的 / guess 推演。
 * 内容全部是模型实时写的，没有预先录入的资料，所以只有这两种。
 */
export type NodeBasis = 'told' | 'guess';

/** 用户的处境，由对话整理而来，之后每次生成节点都带上 */
export interface Brief {
  /** 这个世界的标题，如“两个 offer 怎么选” */
  title: string;
  /** 用户想弄清的事 */
  question: string;
  /** 起点节点上显示的一句话，如“后端 5 年 · 深圳” */
  start: string;
  /** 用户说过的事实，逐条 */
  facts: string[];
  /** 用户没说、主持人先按最常见的情况假设的事。用户可以随时纠正 */
  assumptions: string[];
  /** 用户在意什么 */
  cares: string;
  city?: string;
  /** v3：红线，0 到 3 条 */
  limits?: Limit[];
  /** v3：红线是用户说的 / 问过没有 / 不想说 / 没问到 */
  limitsFrom?: 'told' | 'none' | 'withheld' | 'unasked';
  /** v3：最怕的事 */
  fear?: string;
  /** v3：现在已经吃紧的维度，0 到 2 个 */
  strained?: Dim[];
  /** v3：用户选了“不想说”的项，推演时只写成条件句 */
  withheld?: string[];
}

/* ───────────── v3：选择与情境 ───────────── */

/** 情境点的八种场景（不是建筑）。模型按这种日子主要在说什么来选 */
export const PLACES = [
  { id: 'yard', name: '院子', hint: '家里的日子：伴侣、孩子、父母' },
  { id: 'market', name: '集市', hint: '手头宽裕、生活铺开' },
  { id: 'night', name: '夜路', hint: '时间被工作占满' },
  { id: 'bench', name: '长椅', hint: '停下来、缓过来、休整' },
  { id: 'bridge', name: '桥', hint: '两头牵挂、异地、两难' },
  { id: 'lookout', name: '观景台', hint: '站上了一个位置，看得更远' },
  { id: 'camp', name: '营地', hint: '没落定、过渡期' },
  { id: 'field', name: '田地', hint: '慢慢积累；选不出时用它' },
] as const;
export type Place = (typeof PLACES)[number]['id'];

export type Weather = 'sun' | 'cloud' | 'rain';
export type NodeKind = 'start' | 'choice' | 'scene';
/** 这个选择相对前面的情境：接着走 / 调整 / 调头 */
export type Stance = 'on' | 'adjust' | 'turn';
/** 用户对一个情境的态度：能接受 / 有点勉强 / 不行 */
export type Verdict = 'ok' | 'hard' | 'no';

/** 情境里变了的一件事。维度只能是七个之一，状态由程序按这些累计 */
export interface Facet {
  topic: string;
  text: string;
  dim: Dim;
  /** 正数是升，负数是降，±1 或 ±2 */
  change: number;
  /** 模型不知道用户的实际情况、按一般情况写的 */
  assumed?: boolean;
}

export interface Scene {
  /** 第二人称、现在时的一个具体时刻 */
  moment: string;
  /** 以“如果”开头：什么情况下会是这样 */
  cond: string;
  duration: Duration;
  place: Place;
  facets: Facet[];
  /** path 这条路自己发展出来的；outside 外面发生了一件事 */
  cause: 'path' | 'outside';
  /** cause 为 outside 时，是好事还是坏事（程序定） */
  tone?: 'good' | 'bad';
  /** 模型标出越过了哪几条文字红线（brief.limits 的序号） */
  crosses: number[];
  /** 程序：同一维度的 change 相加，限制在 ±2 */
  delta: DimValues;
  /** 程序：按 delta 定 */
  weather: Weather;
  /** 程序：越过的全部红线（文字） */
  crossed: string[];
}

export interface Reaction {
  verdict: Verdict;
  /** 最在意哪一点：scene.facets 的序号，可不选 */
  facet?: number;
  note?: string;
  at: string;
}

/** 一条规则在某个节点上触发了，以及为什么 */
export interface Hit {
  rule: 'cross' | 'strain' | 'refuse' | 'repeat' | 'outside';
  text: string;
  dim?: Dim;
}

/** 红线：用户说什么不能动 */
export interface Limit {
  text: string;
  /** 能对上某个维度的，由程序判断是否越线 */
  dim?: Dim;
  /** 这个维度不能低于第几档，2 或 3 */
  floor?: number;
}

/** 到达一个节点的那一步 */
export interface Choice {
  label: string;
  gain: string[];
  giveUp: string[];
  /** v2 遗留，v3 的选择上没有；T03 删除 */
  duration: Duration;
  /** v2 遗留，v3 的选择上没有；T03 删除 */
  delta: DimValues;
  /** v3：相对前面的情境，接着走 / 调整 / 调头 */
  stance?: Stance;
  /** v3：这条选择修复的是哪个维度 */
  mend?: Dim;
}

export interface WorldEvent {
  title: string;
  text: string;
  tone: 'good' | 'bad';
}

export type NodeStatus = 'sealed' | 'expanding' | 'expanded' | 'end' | 'failed';

export interface WorldNode {
  id: string;
  parentId: string | null;
  depth: number;
  /** v3：start → choice → scene → choice … */
  kind: NodeKind;
  /** v3：第几轮（一个选择加它后面的情境算一轮）。起点是 0 */
  round: number;
  /** v3：kind 为 scene 时 */
  scene?: Scene;
  /** v3：用户对这个情境的态度 */
  reaction?: Reaction;
  /** v3：触发的规则和原因 */
  hits?: Hit[];
  title: string;
  summary: string;
  category: string;
  look: Look;
  /** 起点没有 choice */
  choice?: Choice;
  /** 你可能没想到的：这一步的二阶影响，或被忽略的软性条件 */
  insight?: string;
  /** 去这里还缺的东西（技能、经历、条件），按用户的情况写 */
  gap?: string[];
  /** 节点是一个能在招聘网站上搜到的岗位时，搜索用的关键词 */
  jobKeyword?: string;
  /** 这个选项是用户自己提到的 */
  fromUser: boolean;
  /** 用户在对话里要求加的路 */
  custom?: boolean;
  /** v3：用户说“不行”之后，程序补的那条路 */
  auto?: boolean;
  basis: NodeBasis;
  /** 五个维度各 1 到 5，起点都是 3 */
  state: DimValues;
  elapsedMonths: number;
  /** 父节点被走到时才分配位置；没有位置的节点还没在沙盘上露面 */
  pos?: { x: number; z: number };
  status: NodeStatus;
  /** status 为 end 时，为什么到这里为止 */
  endReason?: string;
  /** 在这里待了一段时间后发生的事；它后面的路是对这件事的应对 */
  event?: WorldEvent;
  /** 这件事是否已经在对话里讲过 */
  eventTold?: boolean;
  /** 走到这里时主持人主动指出的一点（比如走过的路和用户说在意的事对不上） */
  notice?: string;
  noticed?: boolean;
  /** 小人是否到过 */
  visited: boolean;
  children: string[];
  error?: string;
  /** 走到这里时主持人想问的一个问题。只有少数关键节点有；不答也能接着走 */
  ask?: AskQuestion;
  /** 这个问题是否已经在对话里问过 */
  asked?: boolean;
}

/** 开场问题的种类：事实 / 红线 / 小场景二选一 / 最怕什么 */
export type AskKind = 'fact' | 'limit' | 'lean' | 'fear';

export interface AskQuestion {
  q: string;
  options: string[];
  /** v3 开场：这一问是哪一种 */
  kind?: AskKind;
  /** v3 开场：这一问是关于什么的，几个字，记“不想说”时用 */
  about?: string;
}

/** 画像里的一句：必须指向图上的节点 */
export interface PortraitLine {
  text: string;
  from: string[];
}

export interface Portrait {
  lines: PortraitLine[];
  /** 说的和选的对不上的地方，可没有 */
  gap?: string;
  /** 留给用户的一个问题 */
  ask: string;
  at: string;
}

/** 开场小场景题的回答 */
export interface Lean {
  q: string;
  chose: string;
  others: string[];
}

/** 出图前的记录，由程序记，不靠模型转述 */
export interface Intake {
  limitAsked: boolean;
  limitWithheld: boolean;
  withheld: string[];
}

/** “我对你的理解”卡片里的一项：用户没说、主持人先猜了一个值，用户可以换 */
export interface CardItem {
  label: string;
  /** 主持人猜的值 */
  value: string;
  /** 别的可能，2 到 3 个 */
  options: string[];
}

export interface BriefCard {
  /** 用户已经说过的事 */
  known: string[];
  items: CardItem[];
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  /**
   * text 普通的话；ask 一个问题；card “我对你的理解”卡片；note 提示条；
   * event 某个节点上发生的事；assume 出图时做的假设；notice 主持人主动指出的一点
   */
  kind: 'text' | 'ask' | 'card' | 'note' | 'event' | 'assume' | 'notice' | 'portrait';
  text: string;
  questions?: AskQuestion[];
  card?: BriefCard;
  portrait?: Portrait;
  /** kind 为 event 时：标题和好坏 */
  title?: string;
  tone?: WorldEvent['tone'];
  /** kind 为 assume 时：逐条假设 */
  items?: string[];
  /** 这条消息是走到哪个节点时出现的。出图前的追问没有这一项 */
  nodeId?: string;
  at: string;
}

export const WORLD_VERSION = 3;

export interface World {
  id: string;
  /** 没有这个字段，或不是 3 的，是旧版本生成的，不能再打开 */
  version?: number;
  /** v3：只读快照的编号 */
  shareId?: string;
  /** intake：还在对话，没有图；ready：已经出图 */
  stage: 'intake' | 'ready';
  brief?: Brief;
  messages: ChatMessage[];
  /** 已经追问了几轮 */
  askRounds: number;
  /** v3 */
  intake?: Intake;
  leans?: Lean[];
  portrait?: Portrait;
  portraitHinted?: boolean;
  nodes: Record<string, WorldNode>;
  rootId?: string;
  currentId?: string;
  /** 每次模型运行的编号，用于查看 Trace */
  runIds: { agent: string; runId: string; nodeId?: string }[];
  createdAt: string;
  updatedAt: string;
}

export const WORLD_LIMITS = {
  /** 一条线最多走几步 */
  maxDepth: 8,
  /** 沙盘上最多露面多少个节点（含起点） */
  maxNodes: 90,
  /** 连同预先生成、还没露面的节点，一个世界最多多少个 */
  maxTotalNodes: 300,
  /** 一个节点最多几个子节点（含用户要求加的） */
  maxChildren: 6,
  /** 出图前最多问几次 */
  maxIntakeAsks: 4,
  /** 最多追问几轮 */
  maxAskRounds: 3,
  /** v3：一条线最多几轮（选择加情境） */
  maxRounds: 6,
  /** v3：一个选择后面最多几个情境 */
  maxScenes: 3,
};
