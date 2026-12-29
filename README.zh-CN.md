<div align="center">

<img src="docs/site/icon.svg" width="72" height="72" alt="职途 Careermap 图标">

# 职途 Careermap

**职业发展沙盘演练。说出你纠结的事，在 2.5D 沙盘上走一条路，再回头走另一条。**

[官网](https://fsiaonma.github.io/elpis-careermap/) · [在线体验](https://fsiaonma.github.io/elpis-careermap/demo/) · [快速开始](#快速开始) · [工作原理](#工作原理)

[English](./README.md) · **简体中文**

<a href="https://fsiaonma.github.io/elpis-careermap/demo/"><img src="docs/screenshots/sandbox.jpg" alt="职途：左边是对话，中间是沙盘，右边是所选选择的得到与放弃" width="900"></a>

</div>

## Elpis 3.0.0 · 生成只读职业地图

世界状态 → 分享投影 → 只读地图

构造一个已定位节点、一条隐藏分支和私有对话。分享视图使用独立编号，仅保留已定位节点，过滤隐藏分支和私有对话。分享前仍要检查生成文字。

[`careermap.share`](https://fsiaonma.github.io/elpis-careermap/site/business.html) · [业务依据](sdd/elpis-3/business.md) · [业务实现](app/modules/careermap/careermap.share.ts) · [运行回放](scripts/business/replay.cjs)

在本仓库根目录使用 Node.js 22.12+ 和 `@fsiaonma/elpis@3.0.0`。合成数据与固定模型用于验证授权拒绝和回答修复。生产授权和模型质量需要另行验证。

```sh
npm ci --ignore-scripts
npm run build:modules
npm run verify:impact
npm run verify:business
```

## 简介

职途 Careermap 是一个职业沙盘，基于 [Elpis](https://github.com/fsiaonma/elpis)（NestJS + Vue 3）和 Three.js 构建。

你用一两句话说出处境：手上两个 offer、刚被裁、要不要回老家。沙盘长出你眼前的几个选择。选一个，它给出这个选择之后可能过上的几种日子。走进其中一种，说一句能不能接受，后面的选择才出现。走过的线都留在图上，随时可以回到前面的任意一点，改走另一条路。

> 目前的对话引导面向程序员及相关岗位。

## 为什么做职途

职业建议通常只给一个确定的答案。职途要做的是帮你把一个决定想清楚，并守住四条原则：

| | |
|---|---|
| **这是推演，不是预测** | 这句话固定写在界面上。它不告诉你会发生什么，模型自己写的内容一律标为“推演”。 |
| **每条路都写清放弃什么** | 每个选择都列出得到和放弃。每种日子里至少有一件事变好、一件事变差。不合要求的内容会被程序拒绝并退回重写。 |
| **不编数字** | 不给薪资数字、百分比和成功概率。你自己说过的数字可以原样引用。 |
| **把人当成完整的人** | 家庭、身体、时间和收入、成长、稳定放在一起看。你没说过的个人情况不当成事实，只写成“如果你……”。 |

## 功能

- **对话开场。** 一两句话够用就直接出图；缺一点，一次问一件，点一下选项就算回答；缺得多，给一张“我对你的理解”卡片，每一项先猜一个，由你改。随时可以跳过。
- **假设摆在明面上。** 你没说的事先按假设走，出图后逐条列出，点一条就能纠正，没走过的路会按新的情况重画。
- **先选择，再过日子。** 一个选择是一座建筑，后面是两到三种可能的日子，每种写成一个具体的时刻，并列出变了的几件事。你表态“能接受”“有点勉强”或“不行”之后，下一批选择才出现。
- **七个维度，没有数字。** 收入、成长、稳定、生活、时间、家庭、身体，各分五档，和出发时相比是升是降。
- **你说不能动的事。** 说出一条红线（比如“收入不能降”“不能离开这个城市”），越过它的日子会在图上标出来。
- **不由你决定的事。** 从第二轮开始，一部分选择后面会有一种日子是外面发生的事带来的：组织调整、融资、家里的事。
- **平行世界。** 回到前面任意一个节点，改走另一条路。走过的线保留，没走的世界变淡。
- **对话框一直可用。** 可以让它评估一步、加一条自己的路、纠正一个事实。你的表态和你说在意的事对不上时，它会主动指出来。
- **画像。** 表态三次以上，可以让它说说这些反应说明什么，每一句都指向它依据的节点。
- **只读分享和删除。** 分享链接里只有图，没有你的对话、事实、红线和表态。删除一个世界会同时删掉保存的文件、分享链接和模型运行记录。

## 在线体验

**[fsiaonma.github.io/elpis-careermap/demo](https://fsiaonma.github.io/elpis-careermap/demo/)** 不用安装、不用账号、不用 Key。

| [刚被裁，往哪走](https://fsiaonma.github.io/elpis-careermap/demo/?example=layoff) | [要不要回老家](https://fsiaonma.github.io/elpis-careermap/demo/?example=hometown&tour=1) | [两个 offer，走过的三条线](https://fsiaonma.github.io/elpis-careermap/demo/?s=sdemo-offer) |
|:---:|:---:|:---:|
| [![自己走](docs/screenshots/scene.jpg)](https://fsiaonma.github.io/elpis-careermap/demo/?example=layoff) | [![自动演示，一条线走到头](docs/screenshots/line.jpg)](https://fsiaonma.github.io/elpis-careermap/demo/?example=hometown&tour=1) | [![平行世界的只读视图](docs/screenshots/worlds.jpg)](https://fsiaonma.github.io/elpis-careermap/demo/?s=sdemo-offer) |
| 自己点着走 | 自动演示，一条线走到头 | 平行世界的只读视图 |

在线体验是同一套前端的纯静态版本，没有后端，也没有接模型。

- **内容**来自三个事先用真实模型（`deepseek-v4.1-flash`）推演并录下来的处境。每个处境录了三条线，其中两条走到头，开头两轮另外补得更全。
- **规则是真实计算。** 小人怎么走、节点什么时候露面、表态之后触发什么，用的是和后端同一份规则代码，在浏览器里运行。
- **你输入的话没有模型读。** 录制范围之外的节点会标明“示例数据只录到这里”。

## 快速开始

需要 **Node.js 20** 以上，以及一个 OpenAI 兼容、支持工具调用的模型的 API Key。

```bash
git clone https://github.com/fsiaonma/elpis-careermap.git
cd elpis-careermap
npm install

cp config/config.local.example.js config/config.local.js
# 在 config/config.local.js 里填 apiKey

npm run build && npm start
# 打开 http://localhost:8033
```

沙盘上的内容全部由模型生成，所以开始推演必须配置 Key。不配置时页面能打开，也能查看别人分享的沙盘。

### 配置

配置可以写在 `config/config.local.js`（已被 git 忽略，会覆盖 `config/config.default.js`），也可以用环境变量。

| 变量 | 必填 | 默认值 | 作用 |
|---|---|---|---|
| `LLM_API_KEY` | 是 | – | 模型的 API Key |
| `LLM_MODEL` | 否 | `deepseek-v4.1-flash` | 模型名称 |
| `LLM_BASE_URL` | 否 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | 任何 OpenAI 兼容、支持工具调用的接口 |
| `CAREERMAP_PREFETCH` | 否 | `all` | 设为 `none` 则不预先生成 |
| `PORT` | 否 | `8033` | 服务端口 |

**等待和调用次数。** 用默认模型，生成一批节点大约要二三十秒。为了让下一步点下去不用等，眼前每个选项后面的路会预先生成，同时最多三个，所以每走一步通常调用 2 到 4 次模型。设 `CAREERMAP_PREFETCH=none` 可以省调用次数，代价是每一步都要等。

### 常用命令

| 命令 | 作用 |
|---|---|
| `npm start` | 编译后端并启动服务。前端改动后要先 `npm run build` |
| `npm run dev` | 开发模式，前后端改动自动生效 |
| `npm run build` | 编译后端和前端 |
| `npm run test:world` | 世界规则、布局、内容校验、画像统计和只读视图的断言，不需要模型 |
| `npm run try:world -- offer 4` | 用真实模型跑一个固定处境并走 4 步，打印内容和用时。需要服务已启动并配好 Key |
| `npm run demo:record` | 用真实模型录制在线体验的示例数据到 `demo/worlds/`。需要服务已启动并配好 Key |
| `npm run demo:build` | 把在线体验构建到 `docs/demo/`。`npm run demo:dev` 本地预览，`npm run demo:shots` 重新截官网用的图 |

## 工作原理

模型负责写内容，其余都由代码决定。

```mermaid
flowchart LR
    U[你说的话] --> H[host 主持人<br/>追问、整理处境]
    H --> B[处境<br/>事实、假设、红线]
    B --> W[worldbuilder<br/>写选择]
    W --> V{校验}
    V -- 不合格，最多重写 2 次 --> W
    V --> M[沙盘]
    M -- 你走到一个选择 --> S[scenewriter<br/>写日子]
    S --> V
    M -- 你对一种日子表态 --> R[规则<br/>纯函数]
    R --> W
```

**三个 Agent。** `host` 负责对话：追问、整理处境、回答、加路、修正处境、写画像。`worldbuilder` 写你所在位置上的几个选择。`scenewriter` 写一个选择后面的几种日子。三者都跑在 Elpis 的 Agent 运行时上，节点详情里可以查看写出这个节点的那次运行的完整记录。

**校验。** 每次提交都在 `careermap.validate.ts` 里检查，不合格就带着原因退回，最多两次：

- 一批选择里至少有一条是接着走，至少有一条是调整或调头。每个选择都要写得到和放弃。
- 一种日子是第二人称的一个具体时刻，并带一个以“如果”开头的条件。里面至少一件事变好、一件事变差，至少一件落在生活、家庭或身体上。
- 一批日子里至少有一种是事业向好的，至少有一种是事业不如预期的。
- 金额和百分比只有你说过的才能出现。概率用语一律拒绝。

**规则。** `careermap.world.ts` 和 `careermap.rules.ts` 是不调用模型的纯函数：

| 规则 | 作用 |
|---|---|
| 外来的事 | 从第二轮起，约四成的选择后面有一种日子是外面发生的事带来的。只取决于世界编号和节点编号，回头再看不变 |
| 越线 | 状态低于你说的红线的日子会被标出 |
| 吃紧 | 某个维度到了最低一档，或连着两段在降，下一批选择里必须有一条是修复它的 |
| 不接受 | 对一种日子说“不行”，会补一条针对你最在意那一点的路 |
| 反复 | 一条线上在同一个维度第二次说“勉强”或“不行”，对话里会指出来 |

布局是一棵沿等距视角两条轴生长的树：每走一步前进一列，同一列里排开；展开一个节点时，旁边的节点可能平移让位，但不会换列。

### 图上的每个元素

| 画面 | 含义 |
|---|---|
| 一座建筑 | 一个选择。十二种外观，从写字楼、创业车库到学校、医院、车站 |
| 一处小场景 | 选择后面的一种日子。八种场景，从院子到夜路 |
| 晴、多云、雨 | 这种日子偏顺、不好不坏、偏难 |
| 石板路 / 土路 | 你自己提到的选项 / 模型的推演 |
| 里程碑 | 走向一种日子的路上过了多久，一块约半年 |
| 栏杆 | 去那里还缺的东西 |
| 雾 | 还没走到 |
| 变淡的节点 | 小人现在没走的平行世界 |
| 小球 | 你的反应：绿色能接受，黄色勉强，红色不行 |
| 红白桩 | 这种日子越过了你说不能动的事 |

## 目录结构

```text
app/
  agents/                 host、worldbuilder、scenewriter
  prompts/                三个 Agent 的提示词
  skills/                 Agent 调用的工具：ask_user、start_world、submit_choices、submit_scenes 等
  contracts/              共用类型：外观、维度、上限
  modules/careermap/      NestJS 模块（TypeScript）
    careermap.service.ts      编排：对话轮次、生成队列、预先生成
    careermap.world.ts        世界规则：状态、露面、表态、上限
    careermap.rules.ts        上面的五条规则
    careermap.validate.ts     内容校验
    careermap.layout.ts       树形布局
    careermap.share.ts        只读视图
  pages/careermap/        Vue 3 页面和 Three.js 沙盘引擎
demo/                     在线体验的入口、浏览器里的假后端、录好的世界
docs/                     官网（index.html）和构建好的在线体验（demo/），由 GitHub Pages 发布
scripts/                  世界规则测试、模型试跑、在线体验的录制和构建
sdd/                      设计文档：spec、plan、tasks
```

## 上限和不做的事

- 一条线最多走 6 轮。一个世界最多在沙盘上露面 90 个节点，总共最多 300 个。
- 出图前最多问 4 次。
- 不做：上传简历、登录、手机端适配、多人同时编辑一个世界。
- Boss 直聘只生成搜索链接，不抓取也不调用它的接口。

## 官网和在线体验

`docs/` 通过 `.github/workflows/pages.yml` 由 GitHub Pages 发布：`docs/index.html` 是官网，`docs/demo/` 是在线体验。

在线体验原样使用 `app/pages/careermap` 的页面代码，只把后端换成 `demo/mock-api.js`：它提供 `demo/worlds/` 里录好的世界，并在浏览器里运行 `careermap.world.ts`。改了页面或重录了示例之后，运行 `npm run demo:build`，提交 `docs/` 并推送到 `main`。

## 基于 Elpis

职途是一个业务仓库。Agent、Skill、Trace、模块加载、服务启动和前端构建都来自底层的 NestJS + Vue 框架 [Elpis](https://github.com/fsiaonma/elpis)。
