<p><img src="../mobile-web/public/images/logo.svg" width="48" alt="老友来 Logo" /></p>

# 老友来运营后台

基于 React 和 Ant Design 6.7.2，连接 `apps/api` 与客户端共用的 MySQL 数据库。管理员登录与居民登录使用独立会话，工作台在确认登录后按需加载。

## 启动

按[根目录 README](../../README.md#快速开始)完成安装与初始化，然后在仓库根目录运行 `pnpm dev`。后台仅监听本机 http://127.0.0.1:4312，通过 `/api` 代理调用 4310 端口的 API。

管理员账号来自根目录 `.env` 的 `ADMIN_USERNAME` / `ADMIN_PASSWORD`。更改后执行 `pnpm seed`，将配置同步到数据库并撤销旧管理员会话。不要使用居民账号登录后台。

## 管理范围

| 入口 | 功能 |
| --- | --- |
| 工作台 | 查看业务概况 |
| 活动、小队 | 查看详情，暂停或恢复公开展示 |
| 小队提议 | 查看调整内容、表态与处理结果 |
| 居民反馈 | 查看参与反馈并回复，回复同步到居民站内消息 |
| 居民账号 | 查询账号、暂停或恢复使用 |
| 公共地点 | 维护名称、城市、坐标与启用状态 |
| 操作日志 | 查看治理操作记录 |

暂停展示保留已有参与者或成员的记录。治理操作与反馈处理保存在数据库中；公共地点城市限中国大陆地址库及香港、澳门、台湾。当前权限为系统管理员，尚未提供区域员工、多级审批或 MFA。

## 检查与构建

在仓库根目录执行：

```powershell
pnpm --filter @meetpal/operations typecheck
pnpm --filter @meetpal/operations build

# 完整开发环境运行后，验证居民与后台之间的流程：
pnpm --filter @meetpal/mobile-web test:e2e
```

构建产物位于 `dist`。生产环境需要静态资源服务、同源 API 反向代理和 HTTPS，并设置 API 的 `APP_ORIGINS`。部署配置与当前边界见 [API 实现说明](../../docs/api-implementation.md)。
