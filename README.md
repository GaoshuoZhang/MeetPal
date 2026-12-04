# 我来 / WooLai

我来是一款面向海南常住老人和越冬旅居老人的邻里约伴网站。居民可以找附近的小队或活动，先见一面，再一起约下一次。小队按周期持续，活动单次结束，居民自己发起、组织和交接。

当前阶段为 MVP 产品与技术定义。三端共用产品规则，分别验收。

技术栈采用 TypeScript 和 MySQL 8.4 LTS。后端使用 NestJS 和 Prisma 7，移动 Web 使用 React 和 Tailwind CSS，运营后台使用 React、Vite 和 Ant Design。

| 文档 | 内容 |
| --- | --- |
| [MVP 总纲](docs/mvp-overview.md) | 产品范围、角色、两条参与路径、共用规则和试点验证 |
| [移动 Web 客户端 PRD](docs/prd-mobile-web.md) | 页面、交互、异常状态和长辈使用验收 |
| [运营后台 PRD](docs/prd-operations.md) | 举报处置、片区管理、试点数据和权限 |
| [后端 API PRD](docs/prd-api.md) | 接口范围、核心对象、排期、名额、通知和验收 |
| [技术栈与架构](docs/technical-stack.md) | TypeScript 与 MySQL 的三端选型、部署边界和开发顺序 |

阅读时先看总纲，再按端进入对应 PRD。跨端行为以总纲和 API PRD 共同定义的规则为准。
