<p align="center"><img src="apps/mobile-web/public/images/logo.svg" width="72" alt="老友来 Logo" /></p>

# 老友来 MeetPal

面向中老年人的邻里约伴应用。一次出游可以发起活动、报名和点名；固定相聚可以创建开放的小队，让邻居订阅长期计划。

仓库包含移动 Web 客户端、NestJS API 和 Ant Design 运营后台。业务数据保存在 MySQL 中，种子数据用于本地开发，没有演示身份切换或模拟时钟。

## 快速开始

准备 **Node.js 24、pnpm 12.3.4、Docker Desktop（或支持 Compose 的 Docker）**，启动 Docker 后在仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

`setup` 会补齐根目录 `.env` 的本地配置、启动 MySQL、生成 Prisma Client、应用迁移并填充种子数据。重复执行保留已有业务数据；`dev` 同时启动 API、客户端、后台及共享包的开发监听。

| 服务 | 本机地址 | 说明 |
| --- | --- | --- |
| 居民客户端 | http://127.0.0.1:4311 | 监听所有网卡，可用于局域网测试 |
| 运营后台 | http://127.0.0.1:4312 | 仅本机访问 |
| API 健康检查 | http://127.0.0.1:4310/api/v1/health | API 仅本机监听，由两端代理调用 |
| MySQL | `127.0.0.1:3307` | Docker 内端口为 3306 |

管理员账号来自 `.env` 的 `ADMIN_USERNAME` / `ADMIN_PASSWORD`。修改后运行 `pnpm seed` 同步并撤销旧管理员会话。居民可以自行注册，也可使用根目录 `.seed-accounts.json` 中生成的种子账号。两个凭据文件都已被 Git 忽略。

> [!NOTE]
> 手机与电脑连接同一局域网后，访问 `http://<电脑局域网IPv4>:4311/`。Windows 防火墙需要允许 Node.js 入站连接。普通局域网 HTTP 通常无法使用浏览器 GPS；测试手机 GPS 需要受信任的 HTTPS 地址。

## 当前功能

- **发现邀约**：日期索引卡片、城市选择和大字模式。GPS 可用时按距离排序；否则按 IP 识别城市，不显示精确距离。同城没有邀约时推荐其他城市较近的邀约，并在卡片中显示城市。
- **长期小队**：开放加入，支持每天、每周多选、公历或农历每月多选。小队本身就是周期计划，不另外生成单次活动。
- **共同维护计划**：本次入队满 7 天可以编辑；成员不超过 3 人时直接生效，否则由其他符合资格的成员表态，赞同或不赞同先达到 `Math.round((成员数 - 1) / 3)` 票决定结果。
- **单次活动**：分步发布、报名、选择出游会合点、取消报名、开场后点名、发起人确认结束。只保存开始时间和可选预计时长，不按预计时长自动结束。
- **个人记录**：已加入小队、发起与参与活动的合并列表、本人会合安排和参加结果、站内消息与反馈。
- **运营管理**：活动、小队、提议、居民账号、公共地点、反馈和操作日志；支持暂停展示、暂停账号及回复反馈。

用户、活动和小队都有不可变 UUID；详情链接使用资源编号。创建小队、发布活动支持幂等重试，表单草稿按账号保存在当前浏览器。

## 工程结构

| 目录 | 职责 |
| --- | --- |
| [`apps/mobile-web`](apps/mobile-web/README.md) | React 19 / React Router 7 移动 Web 客户端 |
| [`apps/operations`](apps/operations/README.md) | React / Ant Design 6.7.2 运营后台 |
| `apps/api` | NestJS / Prisma 7 / MySQL 8.4，负责鉴权、事务、通知和审计 |
| `packages/domain` | 共用类型、日历计算和业务规则 |
| `docs` | 产品规则、接口契约及实现说明 |
| `design-demos` | 设计参考与历史原型，独立于当前客户端 |

## 检查与构建

以下命令均在仓库根目录执行：

```powershell
pnpm typecheck
pnpm build
pnpm --filter @meetpal/mobile-web test
pnpm --filter @meetpal/api test:location

# MySQL、API、客户端和后台均已启动后执行：
pnpm --filter @meetpal/api test:integration
pnpm --filter @meetpal/mobile-web test:e2e
```

浏览器回归需要本机已安装 Chrome，会读取本地测试账号并进行业务写入，适用于开发数据库。测试覆盖登录、报名与到场、提议表态、运营处理、定位、异常恢复、页面过渡及弹窗交互；截图和报告位于已忽略的 `apps/mobile-web/artifacts/`。

构建后可运行 `pnpm --filter @meetpal/mobile-web preview`，在 http://127.0.0.1:4313 查看客户端产物，API 仍需运行。生产部署需要为两端配置 SPA 路径回退、同源 API 代理、HTTPS 和明确的来源白名单，参见 [API 实现说明](docs/api-implementation.md)。

## 使用边界与文档

定位城市支持中国大陆地址库中的名称，香港、澳门、台湾分别统一显示对应名称，其他地区显示“海外”。城市选择列表只包含当前有公开活动或小队的城市。定位依赖外部服务，IP 结果可能受到代理或 VPN 影响；无法定位时可手动选城。

当前使用账号密码登录、数据库站内消息和后台维护的公共地点目录。尚未接入短信、微信登录、外部推送、多级员工权限或账号找回。种子地点是样例，正式使用前需要核对坐标。自动测试不代表已通过实体手机、微信内置浏览器或用户试用验收。

- [产品规则](docs/product-rules.md)
- [资源接口契约](docs/api-resource-contract.md)
- [API 与部署配置](docs/api-implementation.md)
- [客户端 UI 整改记录](docs/client-ui-remediation-20261205.md)
