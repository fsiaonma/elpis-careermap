# careermap.share · 生成只读职业地图

分享视图使用独立编号，仅保留已定位节点，过滤隐藏分支和私有对话。分享前仍要检查生成文字。

Use a separate share ID. Hide unplaced branches and private conversations. Review generated text before sharing.

## Decision

以 [careermap.service.ts](../../app/modules/careermap/careermap.service.ts) 调用的 [shareView](../../app/modules/careermap/careermap.share.ts) 为依据。
[合成样例](../../scripts/business/sample.cjs) 只选择 map-01，实际调用本项目业务函数，限定输出字段。
[独立断言](../../scripts/business/check.cjs) 按上述规则固定预期，修改前需复核业务含义。

在仓库根用 Node.js 22.12+ 执行 `npm ci --ignore-scripts`、`npm run build:modules` 和 `npm run verify:business`。
`node_modules/.bin/elpis capability show careermap.share` 查看声明。check-careermap 为验收用 Skill 名称。声明不注册线上接口，离线校验不能证明生产授权或模型质量。
