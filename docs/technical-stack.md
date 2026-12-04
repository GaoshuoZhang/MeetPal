# 技术栈与架构

首版建议采用 **TypeScript + MySQL**，单仓管理 API、移动 Web 和运营后台。两套前端通过 OpenAPI 类型复用接口契约，核心业务规则在 API 中统一执行。

## 分端选型

| 端 | 建议技术栈 | 选择理由 |
| --- | --- | --- |
| 后端 API | Node.js 24 LTS、TypeScript、NestJS、REST、OpenAPI、Prisma ORM 7、MySQL 8.4 LTS | 模块化组织身份、排期和治理，通过事务维护报名名额、状态和通知的一致性。由 OpenAPI 给两套前端生成类型。 |
| 移动 Web 客户端 | TypeScript、Vue 3、Nuxt 4、Vant 4、CSS 设计变量 | 小队和活动公开详情采用服务端渲染，支持从共享链接直接打开。Vant 提供移动表单和反馈组件，适老字号、间距和状态用项目变量统一。 |
| 运营后台 | TypeScript、Vue 3、Vite、Vue Router、Element Plus | 独立后台应用，用表格、表单和分栏详情承载工单、筛选和高信息密度管理任务。 |
| 工程与验证 | pnpm workspace、统一 TypeScript 与 lint 规则、API 集成测试、Playwright 和真机验证 | 一份锁文件管理三端依赖。真实 MySQL 覆盖并发和日期规则，端到端覆盖公开访问、报名、发起和治理。 |

Node.js 24 属于 LTS 线，MySQL 8.4 属于 LTS 系列。本方案将 Prisma 固定在 7 系列，官方仍将 Prisma 8 的 MySQL 支持标为 Early Access。实际开工时锁定各技术的兼容小版本，并跑一次 MySQL 迁移和事务验证。[Node.js 发布线](https://nodejs.org/en/about/previous-releases) · [MySQL LTS](https://dev.mysql.com/doc/refman/8.4/en/mysql-releases.html) · [Prisma 数据库支持](https://www.prisma.io/docs/orm/supported-databases)

## 单仓和部署边界

| 拟用目录 | 归属 |
| --- | --- |
| `apps/api` | NestJS REST API、业务模块、数据库迁移和通知处理任务 |
| `apps/mobile-web` | 居民移动网页、公开直达详情和个人管理页 |
| `apps/operations` | 工作人员后台 |
| `packages/api-client` | 根据 OpenAPI 生成的前端接口类型和薄客户端 |
| `docs` | MVP 总纲、三端 PRD 和技术选型 |

移动站和后台使用独立站点与独立会话。HTTPS 入口把各前端的 `/api/v1` 请求同源转发至同一后端，居民站路由仅转发居民与公开 API，后台接口仍在服务端进行授权。会话 Cookie 采用主机隔离及 `HttpOnly`、`Secure` 等属性，写请求验证来源并实施 CSRF 保护。公开详情可做短时缓存，含余位及个人状态的数据按实时 API 更新，私有页面和响应不进入共享缓存。

API 采用模块化单体，MySQL 使用 InnoDB 与 `utf8mb4`。首版由同库的计划任务和通知任务表承担排期与短信重试。短信供应商通过独立适配层接入。试点环境检查数据库备份和恢复、关键变更通知可用性、结构化日志和异常告警。

## 建设顺序

1. **先对齐契约。** 确定小队、场次、活动、参与和举报的字段、状态与接口错误码。三端按同一套示例日期和状态对齐。
2. **贯通居民见面。** API 与移动 Web 先完成发现、直接打开详情、验证、报名或确认、集合、到场、发布和改期。同步建立后台的片区与举报入口。
3. **贯通自运营和治理。** 完成周期场次、试参加、队长交接、下架影响、通知重试及审计。用本地和旅居居民的端到端场景验证。
4. **完成试点验收。** 在真实设备检查微信内入口、弱网与大字。在 MySQL 上复现名额争抢和计划任务重试，确认短信模板、到场统计和回访口径。

## 选型依据

- 接口契约与单仓。[NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction) · [pnpm Workspace](https://pnpm.io/workspaces)
- 移动站渲染与组件。[Nuxt 渲染模式](https://nuxt.com/docs/4.x/guide/concepts/rendering) · [Vant](https://github.com/youzan/vant)
- 后台构建与组件。[Vite](https://vite.dev/guide/) · [Element Plus](https://element-plus.org/en-US/guide/installation)

建议方案与具体需求分别见 [API PRD](prd-api.md)、[运营后台 PRD](prd-operations.md) 和 [移动 Web PRD](prd-mobile-web.md)。
