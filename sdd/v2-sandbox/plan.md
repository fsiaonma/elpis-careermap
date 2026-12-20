# Plan · 职途 Careermap v2 平行世界沙盘

对应 [spec](./spec.md)。只写和 v1 不一样的地方，框架用法、端口、存储方式沿用 [v1 plan](../v1-mvp/plan.md)。

## 1. 总体思路

v1 是“程序算图，模型写说明”。v2 反过来：**模型写内容，程序管规则**。

| 归模型 | 归程序 |
|---|---|
| 判断信息够不够、追问什么 | 追问最多两轮 |
| 每个节点的标题、描述、类别、外观 | 外观只能从 12 种里选 |
| 每条路的得与失、时长、状态升降 | 状态累计、时间累计、上限 |
| 事件的内容 | 事件在哪个节点发生 |
| | 节点的位置（布局） |
| | 校验：薪资数字、概率用语、数量、字段完整 |

## 2. 架构

```
浏览器                              服务端（Elpis / NestJS）
┌──────────────┐  chat/stream (SSE) ┌───────────────────────────┐
│ ChatPanel    │ ─────────────────▶ │ host Agent                │
│              │ ◀── ask/reply ──── │  ask_user / start_world   │
│              │                    │  reply / add_branch       │
│ MapEngine    │  world/expand      │  revise_brief             │
│ StatusBar    │ ─────────────────▶ │ worldbuilder Agent        │
│ DetailPanel  │ ◀── 整个世界 ────  │  lookup_role              │
│ EventCard    │                    │  submit_nodes（带校验）   │
└──────────────┘                    │ world.service             │
                                    │  状态累计 / 事件排期 / 布局│
                                    │ data/worlds/<id>.json     │
                                    └───────────────────────────┘
```

## 3. 关键设计

### 3.1 两个 Agent

- **host（对话）**：读用户的话和当前世界的摘要，每轮只能调用一个工具。
  - `ask_user(questions)`：1 到 3 条追问，每条可带 2 到 4 个快捷选项。程序计数，第三次调用直接拒绝并要求改用 `start_world`。
  - `start_world(brief)`：提交整理好的处境，结束追问。
  - `reply(text)`：出图后直接回答。
  - `add_branch(nodeId, idea)`：在某个节点加一条用户提出的路。
  - `revise_brief(patch)`：修正处境。当前节点之后尚未走过的节点作废并重新生成，走过的线保留。
- **worldbuilder（生成节点）**：输入是处境、从起点到当前节点的整条线、已有的兄弟节点（避免重复）、是否要写事件。输出通过 `submit_nodes` 提交，校验不过就带着原因重试，最多 2 次。生成第一层和展开后续节点用的是同一个 Agent。

v1 的 `interpreter`、`advisor` 两个 Agent 和 `submit-adjustment`、`submit-advice` 两个 Skill 删除。`lookup-role` 保留并改写，`lookup-path` 删除（v2 不再用路径库算路线）。

### 3.2 处境（brief）

`start_world` 提交的结构，之后每次生成都带上：

- `question`：用户想弄清的事，一句话。
- `facts`：用户说过的事实，逐条列出（“后端 5 年”“offer A 月薪比现在高三成”）。节点引用这些内容时标“你说的”。
- `roleId`：能对上岗位库的当前岗位，对不上为空。
- `skills`：能对上技能库的技能。
- `city`：用于 Boss 直聘跳转，没说为空。
- `cares`：用户在意什么，自由文本。

### 3.3 节点和路

一个节点连同“到达它的那条路”存成一条记录：

| 字段 | 谁填 | 说明 |
|---|---|---|
| `id`、`parentId`、`depth` | 程序 | |
| `title`、`summary` | 模型 | 标题不超过 14 字 |
| `category` | 模型 | 自由文本，如 offer、岗位、城市、学习、家庭 |
| `look` | 模型 | 12 种外观之一 |
| `choice.label` | 模型 | 这一步做了什么 |
| `choice.gain`、`choice.giveUp` | 模型 | 各 1 到 3 条，都不能为空 |
| `choice.duration` | 模型 | 四选一：半年内、约 1 年、约 2 年、3 年以上 |
| `choice.delta` | 模型 | 五个维度各 -2 到 +2 |
| `roleId` | 模型 | 查到岗位库时填写 |
| `basis` | 程序 | 有 `roleId` 且岗位有出处为“有出处”，有案例为“真实案例”，否则“推演” |
| `state`、`elapsedMonths` | 程序 | 从父节点累计，每个维度限制在 1 到 5 |
| `pos` | 程序 | 布局算出，生成后不再变 |
| `status` | 程序 | 未展开、生成中、已展开、到头 |
| `event` | 程序定是否有，模型写内容 | 标题、描述、好事还是坏事 |

“得”和“失”都必须填，是为了压住空话：一条只有好处的路通不过校验。

### 3.4 按需展开和预生成

- `POST /api/careermap/world/expand`：参数是世界编号和节点编号。幂等：已展开直接返回；正在生成则等同一次生成结束；否则开始生成。
- 前端在小人到达节点时为该节点调用一次，并为它的每个子节点各调用一次作为预生成。预生成由前端触发，所以只读的分享页不会产生调用。
- 服务端同时进行的预生成不超过 3 个，多出的排队；用户正在等的那个节点不排队，马上开始。
- 预先写好的子节点保存在世界里但先不分配位置，等小人走到它们的父节点（`world/move`）才露面。
- 配置项 `careermap.prefetch`：`all`（默认）或 `none`。关掉后调用量约为三分之一，每走一步要等。

### 3.5 事件排期

是否发生由程序算，不问模型：用世界编号和节点编号算一个固定的哈希值决定。规则：

- 深度 1 的节点不发生。
- 父节点有事件的不发生。
- 其余节点约四成发生，好事坏事由哈希值的另一位决定，各占一半。

结果固定，所以可以写断言测试。需要事件时，worldbuilder 的提示里多一段要求，并校验返回里确实带了事件。

### 3.6 布局

树状布局，沿等距视角的两条轴生长（实现时改过两次，最初“位置固定、扇形展开”的方案在随机世界里会重叠）：

- 起点在原点。每走一步沿 +x 前进一列（间隔 12），所以越往右下时间越靠后，节点所在的列不会变。
- 同一列里沿 z 排开，相邻至少隔 11；子树按每一列的占位紧挨着排，父节点在第一个和最后一个子节点的正中。
- 路沿两条轴走、拐直角弯：从父节点走半列，横移到子节点那一行，再走半列。
- 每次有节点露面就把已露面的整棵树重排一遍。同一棵树排出的结果相同；新节点露面时，同列相邻的建筑可能沿 z 平移，前端做过渡动画。
- 路长不表示时长，时长由路边的里程碑表示（半年内 1 块、约 1 年 2 块、约 2 年 4 块、3 年以上 6 块）。
- 只在服务端算，位置随节点保存。前端只保留 `roadPath` 这一个同样的函数用来画路。v1 前端那份布局和差距算法（`layout-client.js`、`gap-client.js`）删除。
- `npm run test:world` 在 200 个随机生成的 60 节点世界上断言：建筑互不重叠、路不压别的建筑、列不变。

### 3.7 校验（`careermap.validate.ts` 扩充）

- 子节点 2 到 4 个（一个节点连同用户要求加的最多 6 个）；标题不重复、不和兄弟节点重复。
- `look`、`duration` 在枚举内；`delta` 在范围内；`gain`、`giveUp` 非空。
- 文本里出现金额数字时，必须能在 `facts` 里找到同一个数字，否则拒绝。
- 概率用语（“成功率”“%的可能”“大概率”等）拒绝。
- `roleId` 不在岗位库里时直接去掉，不算错。
- `delta` 不能全是 0，也不能五项都升。
- 程序要求写事件时，返回里必须带事件。

### 3.8 画面改动

- `buildings.js`：v1 有 6 类建筑，按 12 种外观补齐。先做 2 种新的确认质感，再做其余。
- `MapEngine.js`：接口是 `setWorld(world)`，引擎自己比较前后两次的差别：新节点铺路落下，位置变了的平移过去，不在了的拿掉；小人所在的线和眼前的选择正常显示，其余变淡。路牌去掉，技能差距只在节点详情里显示。
- 新组件：`ChatPanel`（替换 `ProfilePanel`）、`StatusBar`、`EventCard`；`DetailPanel` 改写为节点详情。

### 3.9 接口

| 接口 | 用途 |
|---|---|
| `POST /api/careermap/chat/stream` | 对话，流式返回三种事件：`world`（世界的最新样子）、`status`（正在做什么）、`done` |
| `POST /api/careermap/world/expand` | 展开一个节点 |
| `POST /api/careermap/world/move` | 记录小人当前位置，让已经写好的子节点露面 |
| `GET /api/careermap/world?id=` | 读取整个世界 |

v1 的 `generate`、`map`、`advise/stream` 删除。后台 `manage/maps` 改为 `manage/worlds`。

### 3.10 模型

仍用 `deepseek-v4.1-flash`。v1 实测是一次写 4 到 6 段说明用 19 到 29 秒，单次展开要多久没有测过。**T02 先测这个数**：如果单次超过 15 秒，预生成也盖不住，需要减少单次输出的字数或换模型，这会影响后面所有任务。

**实测（2026-12-20）**：单次展开 13 到 30 秒，超过了 15 秒。没有换模型，也没有减字数，靠三件事应对：预生成（在一个节点停留半分钟左右，下一步不用等）；用户正在等的节点不排队；Skill 提交成功后立刻中止 Agent，省掉模型最后那一次总结调用。模型偶尔一次工具都不调用就结束，这种情况程序自动再来一次。

## 4. 目录变化

```
app/agents/        host.agent.ts  worldbuilder.agent.ts        （删 interpreter、advisor）
app/skills/        ask-user  start-world  reply  add-branch  revise-brief  submit-nodes
                   lookup-role                                  （删 lookup-path、submit-adjustment、submit-advice）
app/modules/careermap/
                   careermap.world.ts     世界的规则：状态累计、事件排期、露面、上限
                   careermap.layout.ts    改写为树状布局
                   careermap.service.ts   对话编排、节点生成和排队
                   careermap.sink.ts      Skill 把结果交回 service 的通道
                   careermap.validate.ts  重写
                   careermap.store.ts     世界保存在 data/worlds/
                   careermap.engine.ts、careermap.advise.ts 删除
app/pages/careermap/components/
                   ChatPanel  StatusBar  EventCard  DetailPanel  BasisTag  TraceModal
data/worlds/       （git 忽略）
scripts/           test-world.js  try-world.js                  （替换 test-engine、try-advise）
```

## 5. 风险

- **速度**：见 3.10，T02 先测。
- **成本**：预生成全开时，走 8 步约 30 次调用。直播时如果很多观众同时用，需要把预生成关掉或限流。
- **内容空泛**：靠“得与失必填”和六个固定处境反复调提示词，T11 专门留给这件事。
- **事件显得随意**：事件必须引用这条线上已有的内容，校验只能查格式，内容要靠人看。
- **v1 还没有提交**：按用户要求先不提交。改之前把 v1 的全部源码打包到了 `.backup/v1-2026-12-20.tar.gz`（已加入 `.gitignore`）。
