<p align="center"><img src="apps/mobile-web/public/images/logo.svg" width="72" alt="老友来 Logo" /></p>

# 老友来 · MeetPal

老友来帮助邻居发起单次活动、报名见面，或加入小队按固定计划相聚。仓库包含居民移动 Web 客户端、运营后台、API 和共享业务规则。

[快速开始](#快速开始) · [功能](#功能) · [技术栈与目录](#技术栈与目录) · [文档](#文档) · [测试与构建](#测试与构建)

## 快速开始

准备 Node.js 24、pnpm 12.3.4 和已启动的 Docker，然后在仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

`setup` 生成本地配置、启动 MySQL、应用迁移并补齐样例数据。管理员凭据保存在根目录 `.env`；居民使用手机验证码或已启用的演示入口登录。

> [!IMPORTANT]
> `setup` 用于本地开发；数据库没有管理员时才创建管理员，已有账号和业务数据保留。生产升级请按[部署和运维手册](docs/operations.md)执行。

| 服务 | 本地入口 |
| --- | --- |
| 居民客户端 | [打开客户端](http://127.0.0.1:4311) |
| 运营后台 | [打开后台](http://127.0.0.1:4312) |
| API 健康检查 | [检查 API 与数据库](http://127.0.0.1:4310/api/v1/health) |
| 数据库 | MySQL 8.4，回环端口 3307 |

客户端开发服务监听所有网卡，后台和 API 仅监听本机。手机可通过电脑局域网地址的 4311 端口访问；精确定位和麦克风通常需要受信任的 HTTPS 环境。高德、短信和 AI 线路凭据在后台 **系统配置** 中填写，密文保存在数据库，解密依赖 `.env` 的 `SYSTEM_CONFIG_KEY`。

## 功能

- 按城市发现活动和小队，每页 10 张卡片；精确定位时可切换距离与时间排序，本地无邀约且有参考坐标时推荐最近的有邀约城市
- 分步发起活动、上传封面，用文字或最长 60 秒的语音说明碰头点和费用；支持目的地会合、无障碍条件、草稿、报名和取消报名
- 开通 AI 对话线路后可通过连续语音或文字对话发起活动、小队，补齐要素后朗读核对，由居民确认发布。运营后台可独立配置对话理解、语音识别及语音合成线路
- 发起人可点名、改期、取消；活动于北京时间次日零点自动结束，保留到场记录
- 创建每天、每周或公历/农历每月的小队计划，选择多个日期，加入和离开小队
- 不超过 3 人的小队由任意成员直接更正；更大的小队要求入队满 7 天后提议，由符合资格的成员投票
- 在 **我的** 查看接下来的安排、小队和活动记录；活动页与我的页支持下拉刷新，铃铛未读数随后台刷新更新

客户端支持大字模式。首页卡片与详情使用展开、合拢过渡，其他页面采用基础过渡；系统开启减少动态效果时会降低动画。

最后一名成员离队会硬删除小队及相关记录。运营后台支持城市和状态筛选、活动及小队完整详情、录音播放、关联居民和反馈处理，以及账号、审计和系统配置；账号目前只分居民与系统管理员。

## 技术栈与目录

| 目录 | 职责 |
| --- | --- |
| `apps/mobile-web` | React 19、React Router 7、自定义界面和 Ant Design 图标；没有引入 Ant Design 组件库 |
| `apps/operations` | React 与 Ant Design 6 运营界面 |
| `apps/api` | NestJS、Prisma 7、MySQL，处理鉴权、事务、外部服务和封面 |
| `packages/domain` | 类型、日期计算、编辑资格、投票和活动状态规则 |
| `docs` | 当前产品、架构、接口、使用与运维文档 |

## 文档

[文档库](docs/README.md)包含以下六份文档：

| 文档 | 解决的问题 |
| --- | --- |
| [项目计划书](docs/project-plan.md) | 产品目标、范围、需求、用例、资源和验收目标 |
| [系统架构设计](docs/architecture.md) | 系统边界、数据流、安全与扩展约束 |
| [详细设计](docs/detailed-design.md) | 模块、类图、数据模型和业务算法 |
| [接口文档](docs/api-reference.md) | 请求、响应、鉴权、错误和外部依赖 |
| [用户手册](docs/user-manual.md) | 居民和管理员的实际操作 |
| [部署和运维手册](docs/operations.md) | 启动、发布、配置、备份、恢复和故障处理 |

## 测试与构建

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
pnpm --filter @meetpal/api exec tsx scripts/check-ai-invitation.ts
pnpm --filter @meetpal/mobile-web test:e2e
pnpm --filter @meetpal/operations test:e2e
```

浏览器检查需要 Chrome。集成测试会创建业务数据、切换设置或使用演示账号，只能在开发或验收数据库运行。AI 检查使用本机模拟供应商及地点数据，运行期间会临时修改 AI 设置，完成后恢复。模拟检查不能替代真实供应商和设备验证。生成的截图和报告不纳入版本控制。

后台浏览器回归中的登录与查询连接真实本地 API，暂停展示和反馈回复使用模拟写请求。具体覆盖与限制见[后台开发说明](apps/operations/README.md)。

## 部署前须知

目前业务写入通过数据库全局锁串行，快照和列表仍读取完整业务状态后筛选，尚无生产容量结论。短信、高德、HTTPS、备份任务、监控和真实设备验收需要部署人员配置与确认。仓库未实现微信登录、外部推送、多级员工权限和封面孤儿文件自动回收。

第三方日历相关许可保存在[第三方声明](packages/domain/THIRD_PARTY_NOTICES.md)。部署前请阅读[运维手册](docs/operations.md)，尤其是密钥备份、迁移和数据恢复章节。

## 使用本地演示数据

当前种子覆盖海口、三亚、儋州、文昌、琼海、万宁、东方、五指山：160 位居民、272 场活动、32 个小队，以及 33 张写实主题封面。每市包含 30 场待开展活动和 4 场历史活动；地点来自真实地图 POI，人物、邀约和封面场景用于演示。

先校验种子和图片，再按需要补充数据：

```powershell
pnpm --filter @meetpal/api seed --check
pnpm seed
```

`pnpm seed` 只补充缺失记录，不重置已有活动日期或管理员密码。需要替换本地演示数据时，运行 `pnpm --filter @meetpal/api seed --replace`；该命令先备份旧业务数据，再事务替换，并保留管理员和配置。它只允许连接本机数据库，旧居民会话会失效。

演示账号是陈建华、陈秀英；入口由后台设置控制。种子手机号是不能用于短信登录的测试占位号码。图片来源、主题映射和校验命令见[种子数据说明](apps/api/seed-assets/README.md)。
