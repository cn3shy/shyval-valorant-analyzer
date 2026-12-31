# 多人统计页面设计

- 日期：2026-12-31
- 状态：已确认（方案 A）
- 范围：新增独立页面 `/group` 与对应后端接口，不改现有单人查询页面与接口行为。

## 目标与非目标

目标：选定若干玩家与一段时间，展示这段时间内这些玩家参与的所有竞技对局：

- 每人汇总：场次、胜负平、胜率、总 K/D/A、场均 K/D/A、KDA、正负值、场均战斗评分、场均表现评分、回合均伤、总/场均首杀。
- 每局明细：每局每名选中玩家的英雄、结果、K/D/A、正负值、战斗评分、表现评分/评级、回合均伤、首杀，以及是否参加、是否为对手。
- 支持复制文本和下载 CSV，便于发给别人。

非目标：不提供局数输入；不做 Team Coder 过滤；默认不展开该局全部 10 人记分板；不引入新依赖。

## 数据口径

- **时间范围**：按北京时间自然日过滤，`from`/`to` 均包含当天；默认“今天”。预设为今天、昨天、近 7 天、自定义。
- **对局全集**：对每名选中玩家读取其战绩列表（受 `MVAL_MATCH_LIMIT`、`MVAL_MATCH_RANGE_MONTHS` 约束），过滤时间范围后按 `battleId` 合并去重；至少一名选中玩家参加即纳入统计。
- **每局每人**：每局只请求一次记分板（返回该局 10 人数据），按 `roleId` 或 `user_name` 匹配选中玩家：
  - 匹配到即视为参加，取英雄、K/D/A、战斗评分、表现评分/评级、回合均伤（`damage`）、首杀；
  - 队伍与第一个参加者不同则标记为“对手”，胜负按各自所在队伍计算；
  - 未匹配到即视为未参加。
  - 若某局来自某玩家的战绩列表但记分板中未匹配到该玩家，则用其战绩列表条目兜底填充该玩家数据。
- **正负值 (+/-)**：`总击杀 − 总死亡`；每局明细为该局 `击杀 − 死亡`。
- **KDA**：`(击杀 + 助攻) / 死亡`，死亡为 0 时按 1 计算（与现有口径一致）。
- **回合均伤**：按对局回合数加权，与现有六维 AUR 一致。
- **每人只统计自己参加的局**，各人场次、胜率、场均数值分母相互独立。顶部另给出 `共 N 局 · 全员同场 X · 部分同场 Y · 单人 Z`（多选时显示，三者互不重叠）。
- **容错**：
  - 某玩家战绩列表解析/权限失败时，整页不失败，仍统计其出现在其他人对局中的场次，并提示未读取到其完整战绩列表；
  - 若该玩家出现在其他人对局的记分板中，会从记分板行取得其 `scene` 与 `role_id` 并尝试补拉其完整战绩列表（上游搜索接口不可用时仍可统计其个人对局）；
  - 记分板获取失败的局跳过并在提示中说明数量；
  - 玩家战绩达到场数上限并截断时给出提示；
  - 认证过期/会话变化错误照常向上抛出，由页面引导重新连接。

## 接口

```text
GET /api/group/competitive/report?player=<key>&player=<key>&from=YYYY-MM-DD&to=YYYY-MM-DD&refresh=0
```

- `player` 可重复，1–10 个，按不区分大小写去重；解析规则与单人查询一致（完整 ID、本地映射、`JA-` UUID）。
- `from`/`to` 可选，默认当天（北京时间）；格式必须为 `YYYY-MM-DD` 且为合法日期，`from > to` 返回 400。
- `refresh=1` 跳过缓存重新拉取。
- 返回 `GroupCompetitiveReport`：
  - `players[]`：`key`、`displayName`、`summary`（见上）、`error`
  - `matches[]`（按时间倒序）：`battleId`、`playedAt`、`timestamp`、`mapName`、`mapImage`、`modeName`、`roundsWon`、`roundsLost`（来自该局基准玩家战绩条目的视角）、`participants`、`players[]`（顺序与选中玩家一致，含 `participated`、`isOpponent`、`result`、`agentName`、`agentIcon`、`kills`、`deaths`、`assists`、`killDeathDiff`、`kdaScore`、`score`、`performanceScore`、`performanceRating`、`adr`、`firstKills`）
  - 顶层：`from`、`to`、`totalMatches`、`allPlayersMatches`、`partialMatches`、`soloMatches`、`notices[]`、`fetchedAt`、`matchLimit`、`matchRangeMonths`

## 后端流程与缓存

1. `player-service.ts` 的 `getGroupReport` 校验参数、解析玩家、并发 2 读取每名玩家资料与战绩列表并过滤时间范围。
2. 按 `battleId` 取并集，第一个包含该局的玩家作为该局基准方。
3. 并发 8 拉取并集内每局记分板，匹配选中玩家行，调用 `group-report.ts` 纯函数生成每局数据与每人汇总。
4. 缓存：
   - 复用现有资料缓存（5 分钟）。
   - 新增每人战绩列表缓存 60 秒，切换日期范围无需重拉列表。
   - 新增记分板缓存 5 分钟（按 `scene:battleId`）并合并并发请求；`loadScoreboardExtras` 与 `getMatchDetail` 复用该缓存。
   - 会话变化/断连时随 `clearAllCaches` 清空。

## 页面

- 路由 `/group`；顶栏在单人页增加“多人统计”入口，在多人页显示“单人查询”返回链接，并复用连接状态、连接弹窗、刷新与 toast；多人页隐藏单人搜索与 Team Coder 开关。
- 控件：玩家多选（已知玩家列表勾选 + 输入完整游戏 ID 添加，可移除）；时间预设与自定义日期；URL 同步 `players/from/to` 便于收藏与分享。
- 展示：
  - 概览条：总局数、同场统计与提示信息；复制文本 / 下载 CSV 按钮。
  - 汇总表：玩家 × 场次、胜-负、胜率、正负值、总 K/D/A、场均 K/D/A、KDA、场均战斗评分、场均表现评分、回合均伤、场均首杀。
  - 每局明细：每局一个区块（时间、地图、比分），表格列出每名选中玩家；未参加置灰，对手带标记。
- 导出：复制文本为 Markdown 风格；CSV 含“汇总”和“每局明细”两段，UTF-8 无 BOM，纯前端生成。

## 涉及文件

| 文件 | 操作 | 说明 |
|---|---|---|
| `docs/superpowers/specs/2026-12-31-group-stats-design.md` | 新增 | 本设计文档 |
| `src/shared/types.ts` | 修改 | 新增多人报告相关类型 |
| `src/server/group-report.ts` | 新增 | 日期解析/校验、记分板行匹配、每局数据与汇总计算 |
| `src/server/player-service.ts` | 修改 | 新增 `getGroupReport`、战绩列表缓存、记分板缓存并让现有逻辑复用 |
| `src/server/index.ts` | 修改 | 新增 `GET /api/group/competitive/report` 路由 |
| `src/web/api.ts` | 修改 | 新增 `getGroupCompetitiveReport` |
| `src/web/App.tsx` | 修改 | 按路径渲染 `/group` 页面，顶栏导航 |
| `src/web/components/GroupPage.tsx` | 新增 | 新页面：控件、状态与布局 |
| `src/web/components/GroupSummaryTable.tsx` | 新增 | 汇总表 |
| `src/web/components/GroupMatchRecords.tsx` | 新增 | 每局每人明细 |
| `src/web/components/group-export.ts` | 新增 | 复制文本与 CSV 导出 |
| `src/web/styles.css` | 修改 | 新页面样式 |
| `README.md` | 修改 | 功能与接口说明 |

## 验证

- `bun run check`、`bun run build`。
- 本地启动服务后实际请求接口并打开页面确认数据与导出；临时验证脚本与产物用完删除，不保留测试代码。
