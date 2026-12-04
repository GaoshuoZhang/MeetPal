# 我来 / WooLai

我来是一款面向海南常住老人和越冬旅居老人的邻里约伴网站。居民可以找附近的小队或活动，先见一面，再一起约下一次。小队按周期持续，活动单次结束，居民自己发起、组织和交接。

开发分为三个阶段。第一阶段搭建三端工程与本地数据库。第二阶段用 mock 数据验证移动客户端的主要流程。第三阶段实现真实 API、运营后台和客户端业务，按 PRD 联调验收。

技术栈采用 TypeScript 和 MySQL 8.4 LTS。后端使用 NestJS 和 Prisma 7，移动 Web 使用 React 和 Tailwind CSS，运营后台使用 React、Vite 和 Ant Design。

## 本地启动

使用 Node.js 24、pnpm 12.3.4 和支持 Compose 的 Docker。在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

初始化脚本创建本地随机数据库密码、等待 MySQL 就绪并生成 Prisma Client。再次运行时会沿用现有的 `.env` 和数据库卷。保留 `.env` 以便连接已有数据库。

| 工程 | 本地入口 |
| --- | --- |
| 移动 Web · `apps/mobile-web` | http://127.0.0.1:4311 |
| 运营后台 · `apps/operations` | http://127.0.0.1:4312 |
| 后端 · `apps/api` | http://127.0.0.1:4310/api/v1/health |
| MySQL | 127.0.0.1:3307，数据库与业务账号均为 `woolai` |

健康接口通过 Prisma 执行数据库查询。两个前端都显示连接状态。执行 `pnpm typecheck` 和 `pnpm build` 检查三端。结束开发时用 Ctrl+C 停止应用，执行 `docker compose stop` 停止数据库并保留数据。

## 产品文档

| 文档 | 内容 |
| --- | --- |
| [MVP 总纲](docs/mvp-overview.md) | 产品范围、角色、两条参与路径、共用规则和试点验证 |
| [移动 Web 客户端 PRD](docs/prd-mobile-web.md) | 页面、交互、异常状态和长辈使用验收 |
| [运营后台 PRD](docs/prd-operations.md) | 举报处置、片区管理、试点数据和权限 |
| [后端 API PRD](docs/prd-api.md) | 接口范围、核心对象、排期、名额、通知和验收 |
| [技术栈与架构](docs/technical-stack.md) | TypeScript 与 MySQL 的三端选型、部署边界和开发顺序 |

阅读时先看总纲，再按端进入对应 PRD。跨端行为以总纲和 API PRD 共同定义的规则为准。
