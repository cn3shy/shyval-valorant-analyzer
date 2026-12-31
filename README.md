# ShyVal

本地自用的无畏契约竞技战绩查询网站。接口协议来自掌上无畏契约抓包，网站运行时实时请求上游接口，不解析 HAR 中的历史战绩。

## 功能

- 输入游戏 ID 或当前登录账号可识别的角色名进行查询；候选玩家统一收在搜索框下拉菜单中。
- 页面只展示竞技模式；默认查询近两个月内最新 100 场，时间范围（`MVAL_MATCH_RANGE_MONTHS`）和场数上限（`MVAL_MATCH_LIMIT`）可配置。
- 搜索成功后展示玩家概览、竞技汇总和比赛记录，当前玩家雷达图嵌在段位卡片旁，不再单独成块，也不展示英雄与地图分布；点击某场比赛后才加载并展开单场详情，默认不选中比赛。
- 首页展示全部常驻玩家（含号主账号角色）的不同颜色雷达图对比，点击图例可隐藏或显示玩家，悬停图例可高亮查看数值。
- 顶栏提供默认开启的“Team Coder 过滤”开关：每场对局需同队队友（不含目标玩家本人）中至少包含 1 名 `watchlist.local.json` 玩家才有效，否则该局在列表置灰禁用，且不参与首页雷达对比；关闭开关后恢复全部比赛。
- 首页在开启 Team Coder 过滤开关时显示雷达图，以及位于雷达图左侧并纵向排列的“Team Coder 有效场数占比”区块（有效场数 / 总场数，按占比倒序排列）；关闭开关后这两个区域隐藏。首页雷达图不展示“当前高亮玩家”数值面板。
- 单场详情展示目标玩家的 ADR、KAST、精准击败率、总伤害、首杀、下包拆包、残局及攻防表现，并展示本局其余队友的数据；命中 Watchlist 的队友会高亮并标记为“Team Coder 成员”。
- 顶栏“多人统计”进入独立页面 `/group`：选择多名玩家与时间范围（今天 / 昨天 / 近 7 天 / 自定义，默认今天，按北京时间自然日），合并这些玩家参与的对局并汇总每人的场次、胜-负、胜率、总/场均 K/D/A、KDA、正负值（总击杀 − 总死亡）、场均战斗评分、场均表现评分、回合均伤与首杀；展示每局每名选中玩家的明细（未参加置灰、对阵标记“对手”），支持复制文本与下载 CSV。
- 登录 Cookie 仅保存在后端进程内存中，前端无法读取。

## 环境

- 本地开发：Bun 1.5+
- 服务器部署：Node.js 20.19+、pnpm
- Windows、macOS 或 Linux

## 宝塔 / pnpm 启动

```bash
cd D:\Dev\self\ShyVal
pnpm install
pnpm run start
```

访问：

```text
http://127.0.0.1:8787
```

`pnpm run start` 会先自动执行 `vite build`，再通过 `tsx` 启动 Node 服务。

宝塔 Node 项目建议配置：

```text
项目目录：/www/wwwroot/ShyVal
启动命令：pnpm run start
Node 版本：20.19 或更高
```

使用 Nginx 反向代理时保持 `HOST=127.0.0.1`；需要直接监听公网网卡时改为 `HOST=0.0.0.0`。

## 本地 Bun 开发

```bash
bun install
bun run dev
```

开发页面地址为 `http://127.0.0.1:5173`。

项目同时保留 `bun.lock` 与 `pnpm-lock.yaml`：本机使用 Bun，服务器使用 pnpm，互不依赖。

## 连接掌瓦

首次打开网站后点击顶栏“连接掌瓦”，从抓包工具中复制 `app.mval.qq.com` 请求的完整 `Cookie`，粘贴并验证即可。

- Cookie 只在验证通过后保存到后端内存。
- 不写入浏览器 `localStorage`、`sessionStorage` 或 Cookie。
- 不进入接口响应和日志。
- 后端重启或主动断开后失效，需要重新连接。
- 也可以通过 `.env` 或 `.env.local` 的 `MVAL_COOKIE` 在启动时注入，参考 `.env.example`。

网站不会在运行时读取 HAR 文件。抓包只用于获得接口协议与登录 Cookie。

## 游戏 ID 解析

输入完整 `名称#编号` 后，后端会按以下顺序把游戏 ID 解析为掌瓦用户：

1. 当前登录账号绑定的无畏契约角色。
2. `targets.local.json` 中保存的本地 ID 映射。
3. 调用掌上无畏契约玩家搜索接口，精确匹配完整 `名称#编号` 并取得对应 UUID。

动态搜索结果缓存 5 分钟，同一 ID 的并发查询会合并为一次上游请求。预置用户和 `watchlist.local.json` 仅用于首页快捷入口及“全部用户”导出，不再限制可查询范围。未输入 `#编号` 且本地无法唯一匹配时，页面会要求输入完整游戏 ID。也可以直接输入 `JA-` 开头的掌瓦 UUID。

战绩接口仍会执行游戏好友权限校验。非好友可能返回：

```text
战绩仅支持游戏好友查看
```

## 查询范围

- 页面固定请求 `filter=competitive`。
- 查询最多场数与时间范围通过环境变量配置：
  - `MVAL_MATCH_LIMIT`：查询最多场数，默认 `100`（有效范围 1–600）。
  - `MVAL_MATCH_RANGE_MONTHS`：查询最多范围（最近 N 个月），默认 `2`（有效范围 1–24）。
- 例如设置 `MVAL_MATCH_RANGE_MONTHS=1`、`MVAL_MATCH_LIMIT=50` 即为“最近 1 个月、最多 50 场”。
- 页面按配置读取 `ceil(MVAL_MATCH_LIMIT / 10)` 页、每页 10 场；达到场数上限且仍有更多记录时显示截断提示。
- 超出配置时间范围的对局会被过滤；上游本身通常只提供近两个月数据，配置超过 2 个月也不会取得更早记录。

## API

```text
GET    /api/health
GET    /api/session
POST   /api/session
DELETE /api/session
GET    /api/players
GET    /api/players/:key/competitive/overview
GET    /api/players/:key/competitive/matches/:battleId
GET    /api/group/competitive/report
GET    /api/six-dim/compare
```

多人统计接口参数：`player` 可重复（1–10 个），`from`/`to` 为 `YYYY-MM-DD`（可选，默认当天，北京时间），`refresh=1` 跳过缓存重新获取。

会话写接口只接受来自本机 `localhost`、`127.0.0.1` 或 `::1` 来源的请求。

## 配置

参考 `.env.example`：

```dotenv
MVAL_COOKIE=
MVAL_SELF_UUID=
MVAL_TARGETS_FILE=targets.local.json
MVAL_WATCHLIST_FILE=watchlist.local.json
MVAL_MATCH_LIMIT=100
MVAL_MATCH_RANGE_MONTHS=2
HOST=127.0.0.1
PORT=8787
```

`MVAL_MATCH_LIMIT` 和 `MVAL_MATCH_RANGE_MONTHS` 只接受正整数，非法值会回退到默认值（100 场、2 个月）；页面查询和首页雷达都会使用配置的时间范围。

服务端启动时会自动读取项目根目录的 `.env.local` 和 `.env`，优先级为：

```text
系统环境变量 > .env.local > .env > 代码默认值
```

修改环境文件后需要重启 Node 项目。宝塔项目重启后会自动重新读取项目根目录下的 `.env`。

以下文件已加入 `.gitignore`，不要提交：

- `.env`
- `.env.local`
- `targets.local.json`
- `watchlist.local.json`
- `*.har`

## 项目结构

```text
src/server/           Node / Bun 兼容的 Hono 服务端
src/server/mval-client.ts
src/server/session-store.ts
src/server/player-service.ts
src/shared/types.ts   前后端共享类型
src/web/              React + Vite 前端
```

## 验证

```bash
pnpm run check
pnpm run build
```

项目按照用户要求不保留测试代码；功能验证使用临时请求和临时产物完成，验证结束后删除。

## 注意事项

- 这是掌上无畏契约非公开接口，字段、权限或接口路径可能随 App 更新变化。
- 请只查询自己或已获得授权的数据，不要公开传播登录 Cookie。
- 本项目默认只监听 `127.0.0.1`。不要使用个人共享 Cookie 直接部署公网服务。
