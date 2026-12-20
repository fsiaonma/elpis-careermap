# Plan · 职途 Careermap v1 MVP

## 1. 技术选型与框架对齐

对齐兄弟项目 `elpis-wayplay`（8030）、`elpis-playlab`（8031）、`elpis-fitroom`（8032）：

- **基座**：`@fsiaonma/elpis: "^2.1.6"`。
- **端口**：`8033`，`server.js` 与 `package.json` 的 `dev`、`start` 都默认这个端口。
- **后端**：NestJS 模块 `app/modules/careermap/`，`tsc -p tsconfig.json` 编译到 `dist/`。
- **前端**：Vue 3 单页入口 `app/pages/careermap/entry.careermap.js`，由 Elpis 的 Vite 构建到 `app/public/dist/`。画面用 Three.js 正交相机，做法沿用 FitRoom。
- **存储**：JSON 文件，放在 `data/` 下。Agent 的 Trace 用 Elpis 默认的 `.elpis/`。
- **模型**：`config` 的 `ai.llm`，OpenAI 兼容接口，默认百炼上的 `deepseek-v4.1-flash`。依据是 `elpis-playlab` 的实测结论：它速度快、成功率高；`qwen-plus`、`qwen-max` 效果差。本项目的图由程序画，模型只通过工具调用提交文字，所以选工具调用稳定的快模型。

## 2. 用到 Elpis 的哪些部分

“基于 Elpis”在这里指下面五处都走框架本身，不另起一套：

| Elpis 的能力 | 在本项目里做什么 |
|---|---|
| 模块自动扫描、配置合并、签名校验 | 所有业务接口 |
| `schemaConfig` 页面 | 五个后台页面：岗位库、技能库、路径库、案例库、生成记录 |
| Agent 运行时和 Skill | 理解一句话补充，为每条路写说明 |
| SSE 步骤推送和 Trace | 页面上显示 Agent 进度，详情面板里“看 AI 查了什么” |
| Job | 定期检查所有出处链接是否还能打开 |

与 Wayplay、FitRoom 的一处不同：那两个项目的 Agent 文件只是占位，实际是模块里直接请求模型接口。本项目用 Elpis 的 `LangGraphOrchestratorService` 真正运行 Agent，这样 Trace 和步骤推送才是现成的。

## 3. 架构总览

```text
Browser (Vue 3 + Three.js 正交等距沙盘)
  ├── /view/careermap      主页面：输入面板 + 沙盘 + 详情面板
  └── /view/dashboard      Elpis schema-view 后台（model/careermap）
        │
        │  REST  POST /api/careermap/generate        程序出图，一秒内返回
        │  SSE   POST /api/careermap/advise/stream   Agent 流式补充说明
        │  REST  GET  /api/careermap/map?id=         打开已保存的图
        │  REST  GET  /api/careermap/trace?runId=    一次 Agent 运行的 Trace
        │  REST  /api/careermap/manage/{roles,skills,paths,cases,maps}
        ▼
Elpis Server (NestJS, 8033)
  ├── careermap.engine / layout 图搜索、过滤、差距、排序、布局（纯函数，无模型）
  ├── CareermapAdviseService    调用 Elpis Agent，转发步骤，保存结果
  ├── careermap.store           JSON 文件读写 + 内存缓存（Skill 也直接用它）
  ├── CareermapRepository       store 的 Nest 包装
  ├── app/agents/               interpreter、advisor
  ├── app/skills/               lookup_role、lookup_path、submit_adjustment、submit_advice
  └── app/jobs/                 check-sources
```

## 4. 关键设计决策

### 4.1 地图由程序算，模型只写说明

出图不调用模型，原因有三个：

- **直播要稳**：图在一秒内出现，模型慢或失败都不影响画面。
- **结果可复现**：相同输入得到相同的图，可以写断言测试。
- **模型不会编出不存在的岗位**：它拿不到“新增一条路”的能力。

### 4.2 差距计算在前后端各有一份

后端 `careermap.engine.ts` 是权威实现，生成和保存时使用，由 `scripts/test-engine.js` 验证。前端 `engine/gap-client.js` 是同一套算法，只用于“补技能试算”，保证勾选后立即更新。测试脚本用同一批用例跑两份实现，结果必须一致。

### 4.3 出图算法

输入是用户背景，输出是 4 到 6 条路，每条路最多两站。

1. **找候选**：从起点岗位出发，沿路径库走一步和两步，得到所有可达岗位。
2. **过滤**：去掉最低年限高于用户年限的路径；用户不接受从头起步时，去掉标记为“需要从头起步”的路径。
3. **算差距**：每一段的差距是目标岗位需要而用户没有的技能。两站的路，第二段假设第一站的技能已经补齐。
4. **排序**：分数由两部分组成，差距越小越高，岗位倾向与用户“看重什么”重合越多越高。一句话补充经模型理解后，对某类方向加分或减分。
5. **选取**：先放入“原地深耕”，再按分数依次取，同一类方向最多 2 条，取满 6 条或候选用完为止。不足 4 条时放宽“同类最多 2 条”的限制。凑够 4 条之后，分数低于 0.8 的不再加入，避免用不合适的路凑数。同一个目的地既能一步到又能两步到时，只保留一步到的。
6. **分数相同时按岗位编号排序**，保证结果稳定。

### 4.4 沙盘布局

布局也是确定性的，由后端算出坐标后随图保存，分享出去的图不会变形：

- 广场在画面靠下的中央，路在前方 150 度的扇面内散开，按排序从中间向两侧分配。
- 每段路的长度是“基础长度 + 缺的技能数 × 单位长度”，路牌沿路等距摆放。
- 两站的路在第一站之后继续向外延伸，角度略偏，避免和相邻的路重叠。
- 试算时前端用同一套布局函数重算，再做补间动画。

### 4.5 Agent 的用法

两个 Agent，都通过 Skill 提交结果，校验写在 Skill 里：

| Agent | 做什么 | 用到的 Skill |
|---|---|---|
| `interpreter` | 读“一句话补充”，决定偏向和回避哪类方向 | `submit_adjustment`：只接受预定义的方向类别，其他值直接报错 |
| `advisor` | 为每条路写三段说明 | `lookup_role`、`lookup_path` 读岗位库和出处；`submit_advice` 提交 |

`submit_advice` 里做校验：岗位和技能编号必须在库内；文字里不得出现薪资数字、百分比和概率用语；每段不超过字数上限。校验不过时 Skill 返回具体原因，模型在同一次运行里改正后重新提交，最多 2 次。这样重试的每一步都留在 Trace 里。

流程上，`interpreter` 先运行，它的结果影响排序，所以有一句话补充时，图会在它返回后微调一次（路的顺序可能变化，用动画过渡）。没有一句话补充时跳过它。

### 4.6 依据标注的数据结构

岗位和路径各带两个字段：

- `sources`：出处数组，每项有标题、链接、收录日期。
- `basis`：由程序根据 `sources` 是否为空得出，取值为“有出处”或“推测”，不允许手工填写。

岗位的“收入、稳定、成长、自由”倾向是维护者的判断，固定标为“推测”。模型写的说明固定标为“推测”。

### 4.7 内置数据怎么来

这是第一期工作量最大、也最影响可信度的部分：

1. 模型起草岗位、技能、路径的初稿。
2. 逐条查找公开出处（官方发布的新职业信息、公开的行业报告、企业官网招聘页等），确认链接能打开后写入 `sources`。
3. 找不到出处的条目保留，但状态是“推测”。
4. 案例库交付时为空，不编造案例。

所以第一期上线时，地图上会有相当一部分土路。这是如实的状态，之后靠在后台补出处和案例逐步变成石板路。

### 4.8 Boss 直聘跳转

只拼接搜索链接，在新窗口打开。关键词来自岗位库的“Boss 搜索关键词”字段，城市来自用户输入。

搜索链接模板和城市编码放在 `config` 的 `careermap.bossSearchUrl` 和 `careermap.cities`，方便修改。实现时的确认结果见第 9 节。

### 4.9 没有模型时的行为

- 没配 Key：`/generate` 正常返回，`/advise/stream` 立即返回一个明确的“未接入模型”事件，面板显示岗位库的通用描述和提示。
- 模型超时或校验两次不过：同样显示通用描述，提示“个性化说明生成失败”，并保留 Trace 供排查。

## 5. 数据结构（`app/contracts/careermap.types.ts`）

```text
Skill      { id, name, category, defaultFor: 起点方向[] }
Role       { id, name, family, intro, skills: 技能编号[], traits: 倾向[], bossKeyword, sources[] }
PathEdge   { id, from, to, minYears, restart: boolean, sources[] }
Case       { id, from, to, months, story, recordedAt }
Profile    { start, years, city, skills[], values[], acceptRestart, note? }
CareerMap  { id, profile, routes: Route[], adjustment?, advice?, runIds[], createdAt }
Route      { id, stops: Stop[], score }
Stop       { roleId, missing: 技能编号[], owned: 技能编号[], basis, caseCount, position: {x, z} }
Advice     { routeId, why, steps[3], caution }
```

方向类别 `family` 固定六种：工程深耕、AI 方向、管理、跨职能、独立发展、稳定方向。

## 6. 目录结构

```text
elpis-careermap/
├── server.js / build.js / package.json / tsconfig.json
├── config/{config.default.js, config.local.example.js}
├── model/careermap/{model.js, project/studio.js}
├── sdd/{README.md, v1-mvp/{spec.md, plan.md, tasks.md}}
├── data/
│   ├── library/{skills.json, roles.json, paths.json, cases.json}   内置数据，也是后台直接改的数据，随仓库提交
│   └── maps/*.json                                                  生成记录，不提交
├── app/
│   ├── contracts/careermap.types.ts
│   ├── agents/{interpreter,advisor}.agent.ts
│   ├── skills/{lookup-role,lookup-path,submit-adjustment,submit-advice}.skill.ts
│   ├── prompts/{interpreter,advisor}.prompt.ts
│   ├── jobs/check-sources.job.ts
│   ├── modules/careermap/
│   │   ├── careermap.module.ts
│   │   ├── careermap.controller.ts
│   │   ├── careermap.manage.controller.ts
│   │   ├── careermap.engine.ts
│   │   ├── careermap.layout.ts
│   │   ├── careermap.advise.ts
│   │   ├── careermap.validate.ts
│   │   ├── careermap.sink.ts
│   │   ├── careermap.store.ts
│   │   └── careermap.repository.ts
│   └── pages/careermap/
│       ├── entry.careermap.js
│       ├── careermap.vue
│       ├── api.js
│       ├── styles/careermap.less
│       ├── engine/{MapEngine.js, materials.js, roads.js, buildings.js, gap-client.js, layout-client.js}
│       └── components/{ProfilePanel.vue, DetailPanel.vue, BasisTag.vue, TraceModal.vue}
└── scripts/{test-engine.js, try-advise.js, check-sources.js}
```

## 7. 画面实现要点

- **相机**：Three.js 正交相机，固定等距角度，只开放平移和缩放。
- **模型**：建筑、小人、路牌、旗子都用代码拼几何体，不引入外部模型文件。
- **文字**：用 HTML 标签叠在画布上，位置由三维坐标投影得到，保证清晰。
- **风格**：浅色沙盘底座，低饱和配色，六类建筑各有一个强调色，与 FitRoom 的微缩模型质感一致。
- **性能**：一张图最多 6 条路、12 座建筑，场景很小，不做额外优化。

## 8. 风险与待确认

| 事项 | 影响 | 处理 |
|---|---|---|
| 内置数据的质量和出处 | 决定产品可不可信 | 单独一项任务，逐条找出处；找不到的如实标推测 |
| Boss 直聘搜索链接格式 | 跳转可能失效 | 实现时实机确认，并把链接模板放进配置方便修改 |
| Elpis Agent 通过 Skill 提交结构化结果 | 模型可能不调用提交 Skill | 未提交视为失败，走 4.9 的处理；`try-advise.js` 用真实模型先验证 |
| 上线时土路多 | 观感上显得依据不足 | 这是如实状态，靠后台持续补出处 |
| 六类建筑的造型 | 2.5D 是核心卖点，造型平庸会拉低整体 | 画面任务单独验收，先做一类定下质感再铺开 |

## 9. 实现记录：和原计划不一样的地方

| 事项 | 原计划 | 实际 | 原因 |
|---|---|---|---|
| 内置数据的位置 | `data/seed/` 加一份运行时副本 | 只有一份 `data/library/`，后台直接改它 | 两份数据容易不一致，一份更简单 |
| 数据规模 | 约 30 个岗位、80 项技能、90 条路径 | 36、90、153 | 八个起点都要凑够 4 到 6 条路 |
| 路径的出处 | 逐条找出处 | 153 条全部是推测 | “A 岗位能转到 B 岗位”很少有可以直接引用的公开来源，没有硬凑 |
| 岗位的出处 | 逐条找出处 | 26 个岗位有出处 | 软考官网的两条链接在本机网络下返回“地区限制”，无法确认能打开，已去掉，对应岗位保持推测 |
| 地图和 Trace 接口 | 路径参数 `/map/:id` | 查询参数 `/map?id=`、`/trace?runId=` | Elpis 的签名白名单按完整路径匹配 |
| 生成记录 | 只读 | 可以删除 | 测试时会产生很多记录 |
| 启动数据 | 按需请求 | `/bootstrap` 一次返回整个岗位库 | 数据很小，试算和详情面板都要用 |
| 前端文件 | `terrain/walker/labels` 各一个文件，另有 `AgentProgress`、`TrialBar` 组件 | 合并进 `MapEngine.js`、`roads.js` 和主页面，新增 `TraceModal.vue` | 各自只有几十行，拆开反而难读 |
| 镜头跟随 | 跟着小人走 | 只在建筑被面板挡住时平移 | 跟着走会把其余的路挤出画面 |
| 没有模型时的说明 | 显示岗位库的通用描述 | 面板顶部本来就有岗位介绍和技能差距，说明一栏只写明状态 | 不重复，也不把通用描述伪装成个性化说明 |
| Boss 直聘链接 | 实机确认格式和城市编码 | 未能确认 | 未登录时 Boss 直聘把搜索页重定向到登录页，需要用已登录的浏览器确认一次 |
