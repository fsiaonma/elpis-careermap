# Tasks · 职途 Careermap v1 MVP

按顺序执行。T03 可以和 T04 到 T07 并行，其余依赖前一项。

状态更新于 2026-12-20。和原计划不一样的地方见 [plan 第 9 节](./plan.md)。

| 编号 | 任务 | 完成标准 | 状态 |
| :--- | :--- | :--- | :---: |
| T01 | 搭建 Elpis 项目骨架 | `server.js`（8033）、`build.js`、`package.json`、`tsconfig.json`、`config/`、`model/careermap/`、`.gitignore` 就绪；`git init`；`npm install` 成功；`npm start` 后 `http://localhost:8033/` 能打开一个空的 `/view/careermap` 页面 | 完成 |
| T02 | 数据契约与仓库 | `careermap.types.ts` 定义 plan 第 5 节的全部结构；`careermap.repository.ts` 能读写 `data/` 下的 JSON；`basis` 由 `sources` 自动得出；`tsc` 通过 | 完成 |
| T03 | 内置数据：技能、岗位、路径 | `data/library/` 下约 80 项技能、30 个岗位、90 条路径；8 个起点方向各有默认技能组；每个起点至少能到 6 个岗位；每条 `sources` 里的链接都实际打开确认过；找不到出处的条目 `sources` 为空；案例库为空 | 完成。实际 90 项技能、36 个岗位、153 条路径；26 个岗位有出处，路径全部是推测 |
| T04 | 出图引擎与布局 | `careermap.engine.ts`、`careermap.layout.ts` 完成 plan 4.3、4.4；`npm run test:engine` 通过 spec 第 7 节列出的引擎断言 | 完成，34 项断言通过 |
| T05 | 业务接口 | `POST /api/careermap/generate`、`GET /api/careermap/map?id=` 可用；生成后自动保存到 `data/maps/`；接口加入签名白名单；用三组固定背景调用，各返回 4 到 6 条路 | 完成 |
| T06 | 后台五个页面 | `model/careermap/model.js` 配好岗位库、技能库、路径库、案例库、生成记录；`/api/careermap/manage/*` 按 Elpis 约定实现；前四个页面可增删改查，生成记录只能看和删；改动岗位库后重新生成的图随之变化 | 完成 |
| T07 | 2.5D 沙盘引擎 | `MapEngine.js` 及其子模块完成：广场、小人、六类建筑、石板路与土路、路牌、旗子、雾、文字标签；平移和缩放可用；用一份固定的图数据渲染，1920×1080 下文字清晰；先完成一类建筑并确认质感后再做其余五类 | 完成 |
| T08 | 主页面与交互 | `ProfilePanel`、`DetailPanel`、`BasisTag` 完成；填写后出图并播放铺路动画；悬停高亮；点击建筑后小人走过去、面板打开；面板内容符合 spec 3.4；地址栏带上图的编号，刷新和新窗口打开结果一致 | 完成 |
| T09 | 补技能试算 | `gap-client.js`、`layout-client.js` 与后端算法一致（测试脚本用同一批用例比对）；勾选后路牌消失、路缩短，两站的路后一段同步变化；“试算中”提示和一键还原可用；试算不写入保存的图 | 完成 |
| T10 | Agent 与说明生成 | `interpreter`、`advisor` 两个 Agent 和四个 Skill 完成；`POST /api/careermap/advise/stream` 流式返回步骤和说明；`submit_advice` 拒绝库外岗位、薪资数字、概率用语（有断言测试）；`npm run try:advise` 用真实模型跑通三组固定背景；详情面板能打开对应 Trace；没配 Key 和生成失败时的提示符合 plan 4.9 | 完成。`deepseek-v4.1-flash` 三组背景全部通过，用时 19 到 29 秒；页面上流式填入和 Trace 已实测 |
| T11 | Boss 直聘跳转与出处检查 | 搜索链接格式实机确认并写进配置；详情面板的按钮在新窗口打开正确的搜索结果；`check-sources` Job 能列出所有打不开的出处链接 | 未完成。`check-sources` 完成并跑过；Boss 直聘未登录时跳到登录页，**搜索链接和城市编码没能确认** |
| T12 | 整体验收与说明文档 | spec 第 7 节全部通过；按 spec 第 2 节的七个步骤在浏览器里完整走一遍并截图；界面上没有缺少依据标签的结论；`README.md` 与 `README.zh-CN.md` 写明启动方式、依据标注规则和第一期不做的事 | 除 T11 的 Boss 直聘链接外，spec 第 7 节的验收项已通过；说明文档已写 |
