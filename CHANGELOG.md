# Changelog

## 0.2.2 — 2026-12-23

- Settings HTTP routes now require DSH `connection` admission (`connection.requestRejection`), covering the Host/Origin fence and browser/API session authentication. Unauthenticated requests receive 401/403 before any config read or write.

## 0.2.1 — 2026-12-21

- 设置页保存改为完整校验：时间、时区、执行日、天气预报天数、新闻条数/话题、日记长度/风格、新闻源地址等无效时会明确提示，不再静默修正。
- 设置页读取和保存保留空默认值（时区、日记目录、工作区目录），并显示实际生效的目录；空新闻源仍回退默认源。
- 修复 schedule/sessionController 服务比插件稍晚注册时定时任务不会创建的问题。
- 天气工具传空城市时回退到配置城市；日记日期会校验真实日期；预报天数说明改为包含今天。
- 客户端样式随组件挂载/卸载（不再操作 `document.head`）；保存后等待插件重载并重试刷新设置与定时任务状态。

## 0.2.0 — 2026-12-20

- 新增「设置 → 每日简报」页面，可配置执行时间、星期、时区、城市、天气预报天数、新闻条数/话题/来源、日记开关/长度/风格、工作区与日记目录。
- 定时任务会随设置自动更新：选部分星期时改为每周任务，关闭自动维护时删除插件创建的任务。
- 包名改为 `dsh-daily-briefing`，避免与 npm 上已有的 `dsh-daily-life` 冲突。

## 0.1.4 — 2026-12-20

- 自动创建定时任务前等待 `sessionController` 就绪，修复启动时序问题。
- 新建会话默认使用 DSH 已注册的工作区，并补充定时任务提示词与每日简报内容。

## 0.1.0 — 2026-12-20

- 首个可用版本：天气、RSS 新闻、日记工具与每日定时任务。
