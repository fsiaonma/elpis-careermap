# 任务 · Elpis 2.2.0

实施依据为 [spec](spec.md)、[plan](plan.md) 和本任务板。

- [x] T01 验证 2.1.6 的生产构建、情境规则、隐私与分享回归。
- [x] T02 锁定 2.2.0，确认实际安装、来源与完整性。
- [x] T03 新锁文件重装、构建、业务回归、SSE、历史 Trace 与 T07 全部通过。

## 验证记录 · 2026-12-22

- 基线为 `be17509093` 的 2.1.6，使用 Node 22.22.0、npm 10.9.4。原版和升级版在独立副本按各自锁文件执行 `npm ci --offline --ignore-scripts`、`npm run build` 和 `npm run test:world`，均通过。
- 工作区使用 `npm install --offline --save-exact @fsiaonma/elpis@2.2.0 --ignore-scripts`。npm 更换 Elpis 并补装原锁文件中已有的 macOS 可选包 `fsevents@2.3.3`。`npm ls`、实际加载路径和锁文件均确认为官方 2.2.0，其余依赖记录不变。重新构建并运行同一业务脚本通过。
- 既有差异在 `be17509093` 复现。清单的应用版本为 0.2.0，锁文件顶层和根包仍为 0.1.0。在保留 Elpis 2.1.6 的副本执行 `npm install --offline --package-lock-only --ignore-scripts`，仅这两处自动对齐到 0.2.0。本次保留修正，应用版本未升级。
- `test:world` 三次均为 47 项通过，0 失败，输出相同。覆盖情境、随机世界布局、表态、只读分享和删除。两版临时服务都验证了生产页面、启动信息和无密钥对话 SSE 错误。通过 `GET /api/careermap/trace` 读回缺少计时字段的历史样本，原文件逐字节一致。
- 当前 TraceService 仍通过框架内部路径加载，下轮升级需继续复核。保留原有大于 500 kB 的分包提示。未调用真实模型，未改变 v3 的待办状态。
- 在 Elpis 仓库执行 `npm run compat -- --project elpis-careermap`，试装、最小 Job、生产构建、2 个模板与业务回归均通过。归档 SHA-512 与官方锁定值相同。报告保存在框架仓库本地 `outputs/compat/2026-12-22T08-10-06-565Z-Bzt3z4/report.md`。
