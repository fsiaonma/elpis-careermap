# 3.0 复验

[规格](spec.md) · [计划](plan.md)

按 APP-08 升级 → APP-12 业务 → APP-13 影响 → APP-14 运行 → APP-17 展示 → APP-19 重装 → APP-20 公开验收推进。

## APP-08

原锁 2.2.0 下 node scripts/verify-elpis.cjs 如期拒绝。更新清单和锁，npm ci --ignore-scripts、node scripts/verify-elpis.cjs、npm run build、npm run test:world 通过。改用 @fsiaonma/elpis/nest 的 TraceService。2 张模板，世界与只读分享 47 项通过。node scripts/check-trace.cjs 验证旧记录形状和非法编号零读取。未接入真实模型和用户世界。
