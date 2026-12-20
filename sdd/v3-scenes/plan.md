# Plan · 职途 Careermap v3 情境

对应 [spec](./spec.md)。只写和 v2 不一样的地方，其余沿用 [v2 plan](../v2-sandbox/plan.md)。

## 1. 总体思路

v2 的分工不变：**模型写内容，程序管规则**。v3 多出来的规则全部放在程序这一边。

| 归模型 | 归程序 |
|---|---|
| 情境的名称、画面、条件、变了的几件事（话题、一句话、哪个维度、升降几档） | 每个情境的状态升降：按“变了的几件事”累计，模型不另填数字 |
| 情境用哪种场景 | 情境的天气 |
| 选择是接着走、调整还是调头 | 一批选择里两种都要有 |
| 修复某个维度的那条选择怎么写 | 什么时候必须有这样一条 |
| 外来的事的内容 | 哪一批情境里有外来的事、好事还是坏事 |
| 文字红线是否被越过 | 带维度的红线是否被越过 |
| 开场问什么、怎么复述 | 问几次、红线有没有问到、“不想说”的选项和记录 |
| 画像的措辞 | 画像的依据（各维度表态计数）、每句有没有出处、够不够三次 |

## 2. 架构

```
浏览器                                服务端
┌───────────────┐  chat/stream       ┌────────────────────────────────┐
│ ChatPanel     │ ─────────────────▶ │ host                           │
│  PrivacyNote  │                    │  ask_user / propose_brief      │
│  PortraitCard │                    │  start_world / revise_brief    │
│               │                    │  reply / add_branch            │
│ MapEngine     │                    │  submit_portrait        （新） │
│  建筑 + 情境点│  world/expand      │                                │
│ DetailPanel   │ ─────────────────▶ │ worldbuilder  情境或起点 → 选择│
│ ScenePanel    │                    │  submit_choices                │
│  ReactBar     │  world/react (新)  │ scenewriter   选择 → 情境 (新) │
│ StatusBar     │ ─────────────────▶ │  submit_scenes                 │
└───────────────┘  world/shared (新) │                                │
                   world/delete (新) │ careermap.world    结构、累计   │
                                     │ careermap.rules    五条规则(新)│
                                     │ careermap.portrait 计数    (新)│
                                     │ data/worlds/<id>.json          │
                                     └────────────────────────────────┘
```

写选择和写情境用两个 Agent、两份提示词。两件事的要求差别很大（一个要写得失和门槛，一个要写一个具体时刻），合在一份提示词里会互相干扰。“把人当成一个完整的人”那一段两份共用，抽成一个常量。

## 3. 数据契约（`careermap.types.ts`）

### 3.1 节点

节点多一个 `kind`：`start`、`choice`、`scene`。父子关系固定：`start → choice`，`choice → scene`，`scene → choice`。

| 字段 | 选择 | 情境 | 谁填 |
|---|:-:|:-:|---|
| `title`、`category` | ✓ | ✓ | 模型 |
| `summary` | ✓ | | 模型 |
| `look`（12 种建筑） | ✓ | | 模型 |
| `place`（8 种场景） | | ✓ | 模型 |
| `choice.label`、`gain`、`giveUp` | ✓ | | 模型 |
| `choice.stance`：`on` 接着走 / `adjust` 调整 / `turn` 调头 | ✓ | | 模型；起点后面的第一批固定为 `on` |
| `choice.mend`：这条选择修复的是哪个维度 | ✓ | | 模型，程序要求时必填 |
| `insight`、`gap`、`jobKeyword`、`fromUser`、`custom` | ✓ | | 同 v2 |
| `scene.moment`、`cond`、`duration` | | ✓ | 模型 |
| `scene.facets[]`：`topic`、`text`、`dim`、`change`（±1、±2）、`assumed` | | ✓ | 模型 |
| `scene.cause`：`path` / `outside`；`scene.tone` | | ✓ | 程序定要不要外来的事和好坏，模型按要求写 |
| `scene.crosses[]`：越过了哪几条文字红线 | | ✓ | 模型 |
| `scene.delta` | | ✓ | 程序：同一维度的 `change` 相加，限制在 ±2 |
| `scene.weather`：`sun` / `cloud` / `rain` | | ✓ | 程序：`delta` 各项之和 ≥ 1 为晴，≤ -2 为雨，其余多云 |
| `scene.crossed[]`：越过的全部红线 | | ✓ | 程序：带维度的红线按状态算，并上 `crosses` |
| `reaction`：`verdict`（`ok` / `hard` / `no`）、`facet`、`note`、`at` | | ✓ | 用户 |
| `hits[]`：在这里触发的规则和原因 | ✓ | ✓ | 程序 |
| `round` | ✓ | ✓ | 程序：选择是父节点加 1，情境同父节点 |
| `state`、`elapsedMonths` | 同父节点 | 父节点加上 `delta` 和时长 | 程序 |
| `ask`、`asked` | ✓ | | 写这个选择后面的情境时可以顺带问一件个人情况（规则同 v2） |
| `notice`、`noticed` | | ✓ | 写这个情境后面的选择时可以顺带指出一点（规则同 v2） |

`choice.duration`、`choice.delta`、`event`、`eventTold` 删除。

### 3.2 处境（brief）

在 v2 的基础上增加：

- `limits`：红线，0 到 3 条。每条 `text`，可带 `dim` 和 `floor`（2 或 3，默认 3，即不能低于现在）。带 `dim` 的由程序判断越没越过。
- `limitsFrom`：`told` 用户说了 / `none` 问过、没有 / `withheld` 不想说 / `unasked` 没问到。程序填。
- `fear`：最怕的事，一句，可空。
- `strained`：现在已经吃紧的维度，0 到 2 个。
- `withheld`：用户选了“不想说”的项，逐条。

### 3.3 世界

- `version: 3`。没有这个字段的是 v2 的世界，读取时直接返回“旧版本生成的，不能再打开”，不做升级。
- `shareId`：只读快照的编号，出图时生成。
- `leans[]`：开场小场景题的回答，每条是问题、选了哪个、没选的是哪些。
- `intake`：出图前的记录，`limitAsked`（红线问过没有）、`withheld[]`。
- `portrait`：最近一次画像。
- 消息种类增加 `portrait`，去掉 `event`。

### 3.4 上限

一条线最多 6 轮（`maxRounds`）；露面 90、总数 300；选择后面的情境 2 到 3 个，加上用户自己加的最多 4 个；情境后面的选择同 v2（2 到 4 个，最多 6 个）；开场最多问 4 次。

## 4. 规则（`careermap.rules.ts`，新文件）

全是纯函数，不调用模型，各有断言测试。每次触发往节点的 `hits` 里记一条带原因的记录，界面上原样显示。

| 规则 | 函数 | 判断 |
|---|---|---|
| 外来的事 | `plannedOutside(world, choice)` | 即 v2 的 `plannedEvent`，换成按“轮”算：第一轮没有；这个选择的上一个情境是外来的就没有；其余按世界编号和节点编号的哈希，约四成，好坏各半 |
| 越线 | `crossed(brief, scene)` | 每条带 `dim` 的红线：情境的 `state[dim] < floor` 即越过 |
| 吃紧 | `strain(world, scene)` | 情境的状态里有维度在第 1 档（`brief.strained` 里的维度是第 2 档及以下）；或这条线上相邻两个情境的 `delta` 在同一维度都小于 0。多个维度命中时取状态最低的，并列按维度顺序。返回一个维度或空 |
| 不接受 | `onRefuse(world, scene)` | `verdict` 为 `no` 且这个情境还没补过路：标出它下面 `stance` 不是 `on` 的选择，并返回要补的那条路的说明（针对用户选的那一条；没选就取降得最多的那一条） |
| 反复 | `repeated(world, scene)` | 从起点到这个情境，`verdict` 为 `hard` 或 `no` 的表态按维度计数（维度取用户选的那一条；没选取降得最多的那一条）。这次表态让某个维度正好到 2，返回这个维度 |

规则的结果怎么用：

- `plannedOutside`、`strain` 在生成时作为 `need` 交给模型，提交时校验确实写了。
- `crossed` 在情境挂到世界上时算。
- `onRefuse`、`repeated` 在 `world/react` 里算。“不接受”补的那条路用 v2 已有的“按一句话加一条路”生成，不阻塞；“反复”直接往对话里放一句固定句式的提醒，不调用模型，并和模型主动指出的那一句共用频率限制。

## 5. 生成

### 5.1 谁写什么

`service.build` 按节点的 `kind` 分流：

- 起点、情境 → `worldbuilder` → `submit_choices`（由 v2 的 `submit_nodes` 改来）。
- 选择 → `scenewriter` → `submit_scenes`。

两个 Agent 的输入都带：处境（含红线、担心的事、吃紧的维度、不想说的项）、从起点到这里的整条线、已有的兄弟节点、这次的要求。整条线按选择和情境交替列出，情境带上画面、变了的几件事和用户的表态（“勉强，最在意：在家的时间”）。

### 5.2 露面和预生成

- 小人走到选择：它的情境露面（同 v2）。
- 小人走到情境：不露面。表过态（走进去之前或之后都算）才露面。`world.ts` 的 `moveTo` 和新的 `react` 各判断一次。
- 预生成仍由前端触发，规则不变：小人所在节点下面每个已露面、还没展开的子节点各调一次 `expand`。于是：
  - 站在选择上：预先写好每个情境后面的选择。
  - 站在情境上、表态之后：选择露面，预先写好每个选择后面的情境。这一批在表态之后才开始，所以这次表态进得了输入。
- 情境后面的选择是在用户表态之前写好的，收不到这一次表态。靠两件事弥补：每批选择里接着走的和调整调头的都有；点了“不行”时再补一条。
- 小人走到一个还没展开的情境（预生成关着，或走得太快）：到达时立刻开始生成，不等表态。

### 5.3 自己加路、修正处境

- `world/branch` 按所在节点分流：在起点或情境上加的是选择；在选择上加的是情境。加情境时不做“同一批里好坏都要有”的校验。
- 修正处境后作废没走过的内容，规则同 v2。红线变了时，已露面情境的 `crossed` 重算。

## 6. 校验（`careermap.validate.ts`）

`validateNodes` 拆成两个。

`validateChoices`（在 v2 的基础上）：

- 去掉时长和状态升降的校验。
- `stance` 在枚举内。不是第一批、且这次写两个以上时：至少一个 `on`，至少一个不是 `on`。
- 要求修复某个维度时：至少一个节点的 `mend` 是这个维度。

`validateScenes`：

- 2 到 3 个；名称不重复。
- `moment` 最多 60 字，含“你”；`cond` 最多 40 字，以“如果”开头；`duration` 在枚举内；`place` 在枚举内。
- `facets` 2 到 4 条：`topic` 最多 6 字，`text` 最多 36 字，`dim` 在七个维度内，`change` 是 ±1 或 ±2。
- 每个情境：至少一条升、至少一条降；至少一条的 `dim` 是生活、关系、身心之一。
- 一批之内：收入、成长、稳定三项的 `delta` 之和，至少一个情境大于 0，至少一个不大于 0。
- 要求写外来的事时：正好一个 `cause` 为 `outside`。
- `crosses` 里的序号必须指向不带 `dim` 的红线，其余忽略。
- 所有文字过 v2 的金额、比例、概率检查。

## 7. 开场对话

### 7.1 提示词

`host.prompt.ts` 的开场部分重写：

- 目标从“对照清单数缺几件”改为“听懂三件事”（卡在哪、什么不能动、怕什么图什么）。v2 的分话题清单保留为参考，只用来判断事实题缺不缺。
- 每次先复述再问一件；复述里要有一处他没明说的。
- 四种问题的写法和例子；小场景题的两个选项必须用他自己提到的选项或处境来编。
- 去掉“软性情况开场不要问”。

### 7.2 程序

- `ask_user` 在出图前每次只收一个问题。问题带 `kind`（`fact` / `limit` / `lean` / `fear`）、`about`（这一问是关于什么的，几个字）、`personal`。
- `kind` 为 `limit`、`fear` 或 `personal` 为真时，程序在选项末尾加“不想说”。
- 用户的回答正好是上一问的某个选项时，程序直接记录，不靠模型转述：
  - 选了“不想说”：`about` 记进 `intake.withheld`。
  - 上一问是 `lean`：问题、选中的、没选的记进 `leans`。
  - 上一问是 `limit`：`intake.limitAsked` 置真。
- `start_world` 增加 `limits`、`fear`、`strained`。提交时：
  - 还能问、红线没问过、`limits` 为空：拒绝，要求先问红线。
  - 不能再问了、红线没问过：`limitsFrom` 记为 `unasked`，并加一条假设“先按没有不能动的事来推”。
  - `intake.withheld` 并入 `brief.withheld`。
- “我对你的理解”卡片里必须有一项是红线；用户确认卡片算问过。
- `revise_brief` 增加对红线、担心的事、吃紧的维度的增删，以及用户后来说出了原先不想说的事时把它从 `withheld` 里去掉。

## 8. 个人信息

- **只读快照**：`GET world/shared?s=<shareId>` 返回 `snapshot(world)`：标题、起点那一句、全部已露面的节点和当前位置。节点上去掉 `reaction`、`hits`、`ask`、`notice`；不含 `messages`、`brief` 的其余部分、`leans`、`intake`、`portrait`、`runIds`。`shareId` 到世界编号的对应存一个索引文件。
- 只读页面的地址从 `?id=…&view=1` 改成 `?s=…`。前端在只读时不调任何写接口（同 v2）。
- **删除**：`POST world/delete` 删掉世界文件、内存里的对象、索引里的条目，以及 `runIds` 对应的 Trace 文件。正在生成的节点发现世界已删，丢弃结果。
- **说明文字**写成一个常量，开场输入框下面显示一行，点开全文。全文要包括：图上的文字会提到你的情况，分享前看一眼。
- 实现前要核实的两件事（T09 的第一步）：Trace 文件是不是按运行编号命名、能不能按编号删；`.elpis/memory/` 里存的是什么，有没有对话内容。核实结果和说明文字对不上时，改说明文字，不改事实。

## 9. 画像（`careermap.portrait.ts`，新文件）

- `tally(world)`：纯函数。遍历全部有表态的情境（不限当前这条线），按维度数出：`no` 几次、`hard` 几次、在这个维度下降的情境上说 `ok` 几次。维度的取法同第 4 节的“反复”。
- 给 host 的输入增加 `signals`：每次表态（节点编号、名称、态度、最在意的那一条、写的话）、`tally`、`leans`、`cares`、`fear`、`limits`、每一轮走了哪个选择而没走哪些。表态不足三次时不给，只给 `portraitReady: false`。
- 新 Skill `submit_portrait`：`lines` 2 到 4 条，每条 `text` 和 `from`（节点编号，至少一个）；`gap` 可选；`ask` 必填。
  - 表态不足三次：拒绝。
  - `from` 里的编号必须是已露面的节点。
  - 文字过金额和概率检查；出现“型人格”“MBTI”或“你是一个……的人”这类句式：拒绝。
- 结果作为一条 `portrait` 消息进对话，并存到 `world.portrait`。
- 入口：对话里的快捷按钮“看看我的画像”（不足三次时显示还差几次）；走到一条线的尽头并表态后，对话里提示一次。

## 10. 前端

- `engine/scenes.js`（新）：八种场景、三种天气、警示桩、表态标记。做法同 v2 的 `buildings.js`：先做两种截图确认质感，再做其余。
- `MapEngine.js`：按 `kind` 决定画建筑还是情境点；选择到情境的路画里程碑，情境到选择的路画成窄一些的小路、不画里程碑；情境的标签是另一种样式，带“约 2 年后”；小人走进情境时头顶出一句 `moment`；变淡、迷雾、栏杆的逻辑不变。
- `ScenePanel.vue`（新）：情境的详情。条件、画面、变了的几件事（按一般情况写的那条用空心标记，点了把一句“关于‘……’，我的实际情况是”填进对话输入框）、和出发时相比、触发的规则和原因、`ReactBar`。
- `ReactBar.vue`（新）：三个按钮；点了之后出现“最在意的是哪一点”和一个可选的输入框。
- `DetailPanel.vue`：只管起点和选择。去掉事件一节、时长、这一步的升降箭头；状态一节写明“决定本身不改变什么，日子在后面”。加路的输入框按所在节点换说法。
- `StatusBar.vue`：箭头表示的是小人最近走进的那个情境带来的变化。
- `ChatPanel.vue`：问题选项里的“不想说”；`PrivacyNote`；`PortraitCard`（每句可点，跳到对应节点）；去掉事件旁白。
- `careermap.vue`：`go` 和 `grow` 按 5.2 调整；表态后调 `world/react`，再做预生成；只读页面按 `?s=` 读快照；工具栏加“删除这个世界”（二次确认）。
- 图例增加：情境点、三种天气、警示桩、表态标记、两种路。

## 11. 接口

| 接口 | 用途 |
|---|---|
| `POST /api/careermap/world/react` | 新。对一个已露面的情境表态或改表态。参数：世界编号、节点编号、`verdict`、`facet`、`note`。返回整个世界 |
| `GET /api/careermap/world/shared?s=` | 新。只读快照 |
| `POST /api/careermap/world/delete` | 新。删除世界 |
| `POST /api/careermap/world/expand` | 不变。节点是选择时写情境，否则写选择 |
| `POST /api/careermap/world/branch` | 在选择上调用时加的是情境 |
| `GET /api/careermap/world?id=` | 没有 `version: 3` 的世界返回 410 和说明 |
| `GET /api/careermap/bootstrap` | 增加场景列表、隐私说明、各项上限 |

三个新接口加入签名白名单。

## 12. 目录变化

```
app/agents/        scenewriter.agent.ts                          （新）
app/prompts/       scenewriter.prompt.ts  person.prompt.ts       （新；person 是两份提示词共用的那一段）
                   worldbuilder.prompt.ts  host.prompt.ts        （改）
app/skills/        submit-scenes  submit-portrait                （新）
                   submit-choices                                （由 submit-nodes 改名）
                   ask-user  propose-brief  start-world  revise-brief   （改）
app/modules/careermap/
                   careermap.rules.ts     五条规则               （新）
                   careermap.portrait.ts  表态计数               （新）
                   careermap.world.ts     两种节点、累计、露面、只读快照
                   careermap.validate.ts  validateChoices / validateScenes / 画像
                   careermap.service.ts   按 kind 分流、react、delete
                   careermap.store.ts     版本判断、分享索引、删除
app/pages/careermap/
                   engine/scenes.js                              （新）
                   components/ScenePanel  ReactBar  PortraitCard  PrivacyNote   （新）
scripts/           test-world.js  try-world.js                   （扩充）
```

## 13. 风险

- **速度**。写一批情境要多久没有测过。T02 先测：中位数超过 20 秒，先把情境减到固定 2 个、缩短字数上限，再继续后面的任务。
- **成本**。每到一个节点仍是 3 到 4 次调用，但走同样远要到的节点多一倍。一条线走满 6 轮约 40 次调用（v2 走满 8 步约 30 次）。`careermap.prefetch` 设为 `none` 的开关保留。
- **情境的维度由模型选，状态由程序算**。模型把“加班”记到成长上而不是生活上，状态就会偏。校验查不出语义，只能在固定画像的输出里逐条看，写进提示词的例子里。
- **“吃紧”规则可能反复触发**（修复了又降）。先不加冷却，T11 调优时看真实输出再定。
- **分享快照里的文字仍可能带出个人情况**（情境里写到房贷）。这是图本身的内容，去不掉，在说明文字里如实写。
- **v2 的世界打不开**。仓库还没有提交过，`data/worlds/` 里是本地试验数据。能不能放弃待确认（spec 第 7 节）；不能的话要加一个只读的 v2 渲染分支，工作量另算。
