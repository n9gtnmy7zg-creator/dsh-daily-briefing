# 每日天气新闻日记（dsh-daily-briefing）

[![npm version](https://img.shields.io/npm/v/dsh-daily-briefing.svg)](https://www.npmjs.com/package/dsh-daily-briefing)
[![GitHub](https://img.shields.io/badge/GitHub-dsh--daily--briefing-181717?logo=github)](https://github.com/n9gtnmy7zg-creator/dsh-daily-briefing)

给 DeepSeek Harness 用的零配置每日简报插件：到了你设置的时间，自动新建一个会话，让助手查天气、从公开 RSS 挑新闻、写一篇当天日记，再用几句话向你汇报。

不绑定 QQ、不需要 API Key，也不会写死城市、人名或路径。安装后默认可直接运行；「什么时候做、做什么、做多少」都可以在 DSH 的 **设置 → 每日简报** 页面里改，也可以直接改插件配置。

## 功能

- **什么时候做**：设置执行时间、IANA 时区和每周哪几天（默认每天 07:30）；选择部分星期时会自动改成每周任务。
- **天气**：Open-Meteo（免密钥）查询实况、体感温度、湿度、风速与 1–7 天预报；可关闭天气、改城市、改预报天数。
- **新闻**：抓取配置的 RSS/Atom 源，按发布时间取最新的若干条，带标题、来源、摘要和链接；可关闭新闻、设置条数（1–12）和默认话题关键词；单个源失败会自动跳过。
- **日记**：每天一篇，保存为 `YYYY-MM-DD.md`，同一天再次写入会覆盖；可开关，支持短/中/长三档长度和温柔日常、文艺细腻、朴素直白、轻松幽默四种风格。
- **每日定时**：检测到 DSH 的 `schedule` 服务时，自动创建并维护「每日天气新闻日记」任务，默认目标是新建一个会话；可在设置页关闭自动维护。
- **设置页面**：在 **设置 → 每日简报** 里可视化管理所有选项，保存后自动更新插件配置与定时任务。
- **工具**：`daily_life_weather`、`daily_life_news`、`daily_life_write_diary`、`daily_life_status`，也可以在普通对话里手动调用。

## 安装

1. 在 DSH 的 **插件管理 / 插件市场** 里搜索 `dsh-daily-briefing` 安装，或在 DSH 里执行：

   ```bash
   dsh plugin add dsh-daily-briefing
   ```

   也可以安装 GitHub Release 里打包好的 `.tgz` 文件：

   ```bash
   dsh plugin add https://github.com/n9gtnmy7zg-creator/dsh-daily-briefing/releases/download/v0.2.0/dsh-daily-briefing-0.2.0.tgz
   ```
2. 安装后在插件列表里确认「每日天气新闻日记」已启用；启用后会自动创建或更新定时任务。
3. 打开 **设置 → 每日简报**，按自己的习惯选择执行时间、星期、城市、天气/新闻开关、新闻条数、日记长度与风格等。
4. 本地开发时也可以尝试直接安装插件目录；如果该目录不在当前 DSH profile 的 `node_modules` 里，可能提示找不到 `@deepseek-ai/dsh-tools` 或其他 DSH 内建依赖，此时请改用上面的 `.tgz` 安装方式。

要求：DSH 版本支持 Host 插件 bundle、Client 插件与 `dsh.bundle.patch`。自动定时还需要内置的 `schedule` 插件；自动新建会话需要桌面 Web 环境的 `sessionController`。没有它们时四个工具仍可手动使用。

## 设置页面

安装后进入 **设置 → 每日简报**：

- **什么时候做**：执行时间、时区、每周执行日（选满七天＝每天）、是否自动维护定时任务。
- **天气**：是否包含天气、城市、预报天数（1–7）。
- **新闻**：是否包含新闻、条数（1–12）、默认话题关键词、RSS/Atom 地址列表（每行一个，留空使用默认源）。
- **日记**：是否写当天日记、长度、风格。
- **高级**：每日新会话所在的工作区目录、日记保存目录。

保存后插件会自动重载，并按新设置更新定时任务。

## 配置

除了设置页面，也可以直接编辑插件配置：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `city` | `上海` | 天气查询城市，可填中英文城市名 |
| `time` | `07:30` | 执行时间，24 小时制 `HH:mm` |
| `timezone` | 空（跟随系统） | IANA 时区，如 `Asia/Shanghai` |
| `scheduleDays` | `[1,2,3,4,5,6,7]` | 每周执行日，1=周一 … 7=周日；七天全选即每天 |
| `weatherEnabled` | `true` | 每日简报是否包含天气 |
| `weatherDays` | `3` | 天气预报天数（1–7） |
| `newsEnabled` | `true` | 每日简报是否包含新闻 |
| `newsCount` | `5` | 每次简报的新闻条数（1–12） |
| `newsTopic` | 空 | 默认新闻话题/关键词；留空不限话题 |
| `feeds` | 4 个公开源 | RSS/Atom 地址列表 |
| `writeDiary` | `true` | 是否在简报里写日记 |
| `diaryLength` | `medium` | 日记长度：`short` / `medium` / `long` |
| `diaryStyle` | `gentle` | 日记风格：`gentle` / `literary` / `plain` / `humorous` |
| `diaryDir` | 空（`<DSH_HOME>/daily-life/diary`） | 日记保存目录 |
| `workspaceDir` | 空（优先使用 DSH 第一个已注册工作区） | 每日新会话所在的工作区目录；填绝对路径可固定到某个项目 |
| `autoSchedule` | `true` | 自动创建/更新定时任务；设为 `false` 会删除插件创建的日程 |

默认新闻源：

- `https://36kr.com/feed`
- `https://sspai.com/feed`
- `https://www.zaobao.com.sg/rss/realtime/china`
- `https://feeds.bbci.co.uk/news/world/rss.xml`

## 使用

- 安装并启用后，每到设定时间会自动新建会话并完成简报。
- 也可以直接说：「用 daily_life_weather 看看今天天气」「用 daily_life_news 找几条科技新闻」「调用 daily_life_status 看看设置好了没」。
- 每日任务在 DSH 的自动化任务页面里，标题是「每日天气新闻日记」，可以查看、暂停或删除。

## 数据与隐私

- 天气请求发往 `geocoding-api.open-meteo.com` 与 `api.open-meteo.com`（Open-Meteo）。
- 新闻请求发往你在 `feeds` 里配置的 RSS/Atom 地址。
- 日记只写入本机的 `diaryDir`。
- 设置页面只通过本机回环的 DSH Web 接口读写配置，不向外部服务器上传配置；插件不发送任何 QQ/微信消息，也不上传日记内容。

## 已知限制

- 暂停或卸载插件不会自动删除已经创建的「每日天气新闻日记」日程；如不想再运行，请到自动化任务里手动删除，或先在设置里关闭「自动维护定时任务」保存一次，再停用插件。
- 自动「新建会话」需要 DSH 的会话创建服务（桌面 Web 环境提供）；没有时会提示失败，四个工具仍可手动使用。
- Open-Meteo 需要联网；小城市或别名可能查不到，换一个更大的城市名即可。
- RSS 摘要来自源站，可能不完整或含源站格式残留；部分源可能限流或失效，会被自动跳过。
- 每日请求会消耗少量模型 token，用于天气/新闻工具调用、日记和汇报。

## 许可证

MIT
