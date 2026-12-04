# 技术栈与架构

首版采用 **TypeScript + MySQL 8.4 LTS**，单仓管理 API、移动 Web 和运营后台。脚手架已在本地跑通。业务实现阶段计划用 OpenAPI 生成两端共享的接口类型，核心业务规则由 API 统一执行。

## 分端选型

| 端 | 技术栈 | 选择理由 |
| --- | --- | --- |
| 后端 API | Node.js 24 LTS、TypeScript、NestJS、REST、OpenAPI、Prisma ORM 7、MySQL 8.4 LTS | 模块化组织身份、排期和治理，通过事务维护报名名额、状态和通知的一致性。由 OpenAPI 给两套前端生成类型。 |
| 移动 Web 客户端 | TypeScript、React 19、Tailwind CSS。建议用 React Router Framework Mode（Vite） | 小队和活动的公开详情由服务端渲染，支持从共享链接直接打开。用 Tailwind 和 CSS 变量统一适老字号、触控区域、间距和状态。 |
| 运营后台 | TypeScript、React 19、Vite、React Router、Ant Design 6 | 独立后台应用，用表格、表单和抽屉承载工单、筛选和核对任务。 |
| 工程与验证 | pnpm workspace、统一 TypeScript 与 lint 规则、API 集成测试、Playwright 和真机验证 | 一份锁文件管理三端依赖。真实 MySQL 覆盖并发和日期规则，端到端覆盖公开访问、报名、发起和治理。 |

脚手架使用 Node.js 24 和 pnpm 12.3.4，Prisma 固定为 7.10.1。依赖解析以仓库锁文件为准，数据库镜像跟随 MySQL 8.4 补丁线。试点发布时记录镜像摘要和实际数据库版本，以便复现。[依赖锁文件](../pnpm-lock.yaml) · [Compose 配置](../compose.yaml)

移动端先以 Tailwind CSS 4 作为实现基线，在试点老人实际使用的微信浏览器和手机上检查兼容性。后台以 Ant Design `6.7.2` 作为已核验的组件 API 基线，开始实现时与锁文件版本对齐。[Tailwind CSS 兼容性](https://tailwindcss.com/docs/compatibility) · [Ant Design 6 的 React 支持](https://ant.design/docs/react/migration-v6/#react-version-support)

## 单仓和部署边界

| 目录 | 当前状态及职责 |
| --- | --- |
| `apps/api` | 已有 NestJS 健康接口和 Prisma 数据库探测。业务模型、迁移及通知任务在业务阶段补充。 |
| `apps/mobile-web` | 居民移动网页、公开直达详情和个人管理页 |
| `apps/operations` | 工作人员后台 |
| `packages/api-client` | 规划目录，业务契约稳定后生成接口类型和薄客户端。 |
| `docs` | MVP 总纲、三端 PRD 和技术选型 |

移动站和后台使用独立站点与独立会话。HTTPS 入口把各前端的 `/api/v1` 请求同源转发至同一后端，居民站路由仅转发居民与公开 API，后台接口仍在服务端进行授权。会话 Cookie 采用主机隔离及 `HttpOnly`、`Secure` 等属性，写请求验证来源并实施 CSRF 保护。公开详情可做短时缓存，含余位及个人状态的数据按实时 API 更新，私有页面和响应不进入共享缓存。

API 采用模块化单体，MySQL 使用 InnoDB 与 `utf8mb4`。首版由同库的计划任务和通知任务表承担排期与短信重试。短信供应商通过独立适配层接入。试点环境检查数据库备份和恢复、关键变更通知可用性、结构化日志和异常告警。

## Ant Design 组件查询

仓库级 [Codex 配置](../.codex/config.toml) 将本机 Ant Design CLI 注册为 `antd` MCP，以 `6.7.2` 查询组件。Windows 开发机需能从 `PATH` 找到 `antd.cmd`。在项目内以 `codex mcp get antd` 查看已加载的配置，组件也可直接用 `antd info Table --version 6.7.2 --format json` 查询。[Ant Design CLI](https://github.com/ant-design/ant-design-cli) · [Codex 项目级 MCP 配置](https://developers.openai.com/codex/mcp)

## 建设顺序

1. **搭建三端脚手架。** pnpm 单仓管理三个应用，Docker 运行 MySQL 8.4。验收本地启动、数据库连接、类型检查和构建。
2. **制作 mock 版客户端。** 用示例数据走通发现、试参加或报名、查看集合信息、发起小队或活动。在真机上检查微信内入口、弱网和大字，并确定需要的接口契约。
3. **落地三端。** 实现 API 和后台治理，把移动端 mock 数据替换为真实接口。联调名额争抢、排期与交接、通知重试、举报及审计，再用居民端到端场景验收。

## 选型依据

- 接口契约与单仓。[NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction) · [pnpm Workspace](https://pnpm.io/workspaces)
- 移动站渲染与样式。[React Router Framework Mode](https://reactrouter.com/start/modes) · [Tailwind CSS 的 Vite 集成](https://tailwindcss.com/docs/installation/using-vite)
- 后台构建与组件。[Vite](https://vite.dev/guide/) · [Ant Design 与 Vite](https://ant.design/docs/react/use-with-vite/)

建议方案与具体需求分别见 [API PRD](prd-api.md)、[运营后台 PRD](prd-operations.md) 和 [移动 Web PRD](prd-mobile-web.md)。

## 开发环境与交付边界

| 环境 | 数据及依赖 | 验证责任 |
| --- | --- | --- |
| 本地脚手架 | Docker MySQL、Prisma 探测、两个状态页。启动入口见仓库 [README](../README.md)。 | 开发者确认三端启动、健康查询、类型检查和构建。 |
| mock 预览 | 复用移动端应用及固定示例时钟，使用虚构账号、隔离数据和可重置场景。 | 产品和设计按 WL-01 至 WL-03 走查，记录页面版本、设备和阻塞点。WL-04 在移动端先验证取消与工单回执的呈现。 |
| 集成与预发布 | 独立 MySQL、与待发布版本相同的迁移及契约、测试账号和受控短信通道。 | 开发与测试跑全套跨端场景，覆盖重复请求、权限、回执失败和恢复。 |
| 单片区试点 | 正式数据、单独的凭据和运行日志。建立备份、告警、故障处理联系人。 | 发布负责人检查版本和回退路径，运营核对片区、队长接应与通知通道。 |

### 接口替换与持续验证

mock 与真实服务在数据访问层切换。按「公开发现与详情 → 身份与参与 → 发起与名单 → 排期交接及治理」逐段替换。每段使用同一组验收样例检查两种数据源。若字段或错误语义变化，先更新对应 PRD 和示例，再更新 OpenAPI 与调用方。生产构建应拒绝启用模拟身份和数据重置入口。

仓库现有检查命令是 `pnpm typecheck` 和 `pnpm build`。持续集成规划为冻结锁文件安装、生成 Prisma Client、类型检查和构建。加入业务模型后，在一次性 MySQL 8.4 测试库中应用迁移，运行并发、权限与排期测试，再启动三端跑浏览器关键路径。固定样例时钟与登录身份，每个任务使用隔离数据。失败报告记录提交号、步骤、预期与实际结果，以便在本机复查。

### 发布、回退和恢复演练

1. **准备版本。** 发布记录写入 Git 提交、三端构建产物、数据库迁移顺序、配置项名和上一个可用版本。将本地回环地址和开发代理换成部署环境地址，检查 SSR 服务、静态后台、HTTPS 入口和员工会话隔离。
2. **演练迁移。** 在隔离环境从备份恢复，使用与线上相同的 MySQL 版本和待发迁移。优先新增兼容字段，完成回填并抽查，再切换读写逻辑。旧版本仍有流量时保留它需要的字段。
3. **小范围开放。** 先开放一个片区，用受控账号验证分享直达、最后一席、变更通知、员工处置与审计。记录版本切换时刻、错误率、积压任务及处置负责人。
4. **处理故障。** 出现名额错误先暂停受影响场次的新报名并保全记录。通知积压时保持页面最新状态，核实供应商回执后恢复消费。应用回退到与现有表结构兼容的版本，重新检查健康接口及核心流程。
5. **恢复数据。** 由获授权人员把备份恢复到隔离实例，核对有效占位、已取消场次、业务变更和待发通知。切换前确认恢复时间点之后的新报名如何对账，并先隔离短信发送，避免回放重复通知。记录实际恢复用时和数据缺口，与试点约定的恢复目标比较。

### 运行观察与交接

除数据库连通性外，真实业务阶段观察报名失败原因、排期生成延迟、待发任务最老等待时间、回执结果未知数量和未受理举报。用请求 ID 串联页面反馈、API 日志、工单和任务。告警阈值、值守时段、恢复时间及可接受的数据丢失窗口由试点负责人根据场次频率和运营能力确定。

版本复盘记录已验证环境、发生过的故障及修复、未决问题、负责人和下次检查时间。更新依赖后重复验证 SSR 直达、Tailwind 在目标手机的效果及后台表单操作，实际组件版本以锁文件为准。
