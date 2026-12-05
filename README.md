---
meta:
  title: 开发与使用老友来
  navLabel: 项目首页
  contentType: Landing
  category: 入门
---

<p align="center"><img src="apps/mobile-web/public/images/logo.svg" width="72" alt="老友来 Logo" /></p>

# 开发与使用老友来

老友来帮助邻居发起单次活动、报名见面，或加入小队按固定计划相聚。仓库包含居民移动 Web 客户端、运营后台、API 和共享业务规则。

本页面向接手项目的开发与运维人员，帮助你启动环境、找到文档和选择检查命令。功能以当前源码为准；生产容量、实体手机体验和外部服务开通情况需要单独验收。

## 启动本地开发环境

准备 Node.js 24、pnpm 12.3.4 和已启动的 Docker，然后在仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

`setup` 生成本地配置、启动 MySQL、应用迁移并补齐样例数据。它保留现有业务数据，但会同步管理员账号；不要把它当作生产升级命令。管理员凭据保存在本机根目录 `.env`，居民使用手机验证码或已启用的演示入口登录。

| 服务 | 本地入口 |
| --- | --- |
| 居民客户端 | [打开客户端](http://127.0.0.1:4311) |
| 运营后台 | [打开后台](http://127.0.0.1:4312) |
| API 健康检查 | [检查 API 与数据库](http://127.0.0.1:4310/api/v1/health) |
| 数据库 | MySQL 8.4，回环端口 3307 |

客户端开发服务监听所有网卡，后台和 API 仅监听本机。手机可通过电脑局域网地址的 4311 端口访问；精确定位需要受信任的 HTTPS 环境。高德和短信凭据在后台 **系统配置** 中填写，密文保存在数据库，解密依赖 `.env` 的 `SYSTEM_CONFIG_KEY`。

## 查看当前功能

居民可使用这些功能：

- 按城市发现活动和小队；GPS 定位时可切换距离与时间排序，本地无邀约且有参考坐标时推荐最近的有邀约城市
- 发起活动、上传封面、设置出游会合地点、保存草稿、报名和取消报名；发起人可点名、改期、取消及确认结束
- 创建每天、每周或公历/农历每月的小队计划，选择多个日期，加入和离开小队
- 不超过 3 人的小队由任意成员直接更正；更大的小队要求入队满 7 天后提议，由符合资格的成员投票
- 在 **我的** 查看小队和活动记录，点击头像昵称编辑资料，点击铃铛查看通知

最后一名成员离队会硬删除小队及相关记录。运营后台支持活动、小队、提议、居民、反馈、审计和系统配置；账号目前只分居民与系统管理员。

## 找到实现与文档

工程按以下职责划分：

| 目录 | 职责 |
| --- | --- |
| `apps/mobile-web` | React 19、React Router 7、自定义界面和 Ant Design 图标；没有引入 Ant Design 组件库 |
| `apps/operations` | React 与 Ant Design 6 运营界面 |
| `apps/api` | NestJS、Prisma 7、MySQL，处理鉴权、事务、外部服务和封面 |
| `packages/domain` | 类型、日期计算、编辑资格、投票和活动状态规则 |
| `docs` | 当前产品、架构、接口、使用与运维文档 |

从[文档库](docs/README.md)进入所需手册：

| 文档 | 解决的问题 |
| --- | --- |
| [项目计划书](docs/project-plan.md) | 产品目标、范围、需求、用例、资源和验收目标 |
| [系统架构设计](docs/architecture.md) | 系统边界、数据流、安全与扩展约束 |
| [详细设计](docs/detailed-design.md) | 模块、类图、数据模型和业务算法 |
| [接口文档](docs/api-reference.md) | 请求、响应、鉴权、错误和外部依赖 |
| [用户手册](docs/user-manual.md) | 居民和管理员的实际操作 |
| [部署和运维手册](docs/operations.md) | 启动、发布、配置、备份、恢复和故障处理 |

## 检查与构建改动

在仓库根目录运行静态检查与测试：

```powershell
pnpm typecheck
pnpm build
pnpm --filter @meetpal/mobile-web test
pnpm --filter @meetpal/api test:maps
pnpm --filter @meetpal/api test:auth
```

启动完整开发环境后，依次运行集成和浏览器检查，避免多个写入测试同时干扰数据库状态：

```powershell
pnpm --filter @meetpal/api test:integration
pnpm --filter @meetpal/api exec tsx scripts/check-covers-teams.ts
pnpm --filter @meetpal/mobile-web test:e2e
```

浏览器检查需要 Chrome。集成测试会创建业务数据、切换设置或使用演示账号，只能在开发或验收数据库运行；部分场景使用模拟短信和定位，不能替代真实供应商验证。生成的截图和报告不纳入版本控制。

## 了解运行边界

目前业务写入通过数据库全局锁串行，快照和列表仍读取完整业务状态后筛选，尚无生产容量结论。短信、高德、HTTPS、备份任务、监控和真实设备验收需要部署人员配置与确认。仓库未实现微信登录、外部推送、多级员工权限和封面孤儿文件自动回收。

第三方日历相关许可保存在[第三方声明](packages/domain/THIRD_PARTY_NOTICES.md)。部署前请阅读[运维手册](docs/operations.md)，尤其是密钥备份、迁移和数据恢复章节。
