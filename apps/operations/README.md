# 开发运营后台

本目录的开发说明统一收录在根文档库，避免页面和接口变化后出现多份冲突说明。先按[项目首页](../../README.md)启动完整环境，再按[详细设计](../../docs/detailed-design.md)定位模块。

查看[用户手册](../../docs/user-manual.md)了解页面操作，查看[接口文档](../../docs/api-reference.md)核对请求，部署步骤见[运维手册](../../docs/operations.md)。

## 开发与检查

在仓库根目录运行：

```powershell
pnpm --filter @meetpal/operations dev
pnpm --filter @meetpal/operations typecheck
pnpm --filter @meetpal/operations build
pnpm --filter @meetpal/operations test:e2e
```

浏览器回归需要启动本地 API 和后台，并安装 Chrome。脚本使用真实管理员登录和本地数据读取，检查城市与状态筛选、详情、居民抽屉、配置加载和退出登录。暂停展示、反馈回复通过浏览器拦截模拟提交，不会修改真实业务和配置；它们的服务端写入仍需集成测试覆盖。

## 定位实现

- `src/workbench.tsx`：搜索、城市与状态筛选、分页、关联资源入口和刷新请求管理。
- `src/resource-detail.tsx`：活动与小队详情、封面预览、语音、目的地、报名及成员信息。
- `src/resident-detail.tsx`：居民资料与相关记录。
- `src/settings.tsx`：业务配置、地图和短信服务设置。
- `src/ai-settings.tsx`：AI 对话、语音识别和语音合成线路配置及测试。

详情及配置模块按需加载，语音使用 `preload="none"`。列表支持每页 10、20 或 50 条，但筛选和分页仍在完整状态读取后由客户端完成。操作日志仅展示最近 200 条，不能作为完整历史导出。
