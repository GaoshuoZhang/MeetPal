# 开发居民客户端

本目录的开发说明统一收录在根文档库，避免页面和接口变化后出现多份冲突说明。先按[项目首页](../../README.md)启动完整环境，再按[详细设计](../../docs/detailed-design.md)定位模块。

查看[用户手册](../../docs/user-manual.md)了解页面操作，查看[接口文档](../../docs/api-reference.md)核对请求，部署步骤见[运维手册](../../docs/operations.md)。

## 开发与检查

在仓库根目录运行：

```powershell
pnpm --filter @meetpal/mobile-web dev
pnpm --filter @meetpal/mobile-web typecheck
pnpm --filter @meetpal/mobile-web test
pnpm --filter @meetpal/mobile-web build
pnpm --filter @meetpal/mobile-web test:e2e
```

端到端检查需要本地 API、客户端服务和 Chrome，请使用独立验收数据库。命令与供应商验证边界见[运维手册](../../docs/operations.md#执行发布前检查)。

语音邀约入口位于 `app/routes/voice-invitation.tsx`。`app/data/ai-invitation.ts` 管理邀约字段及草稿，`app/data/voice-conversation.ts` 处理录音、识别与播报。启用 AI 对话线路后，从 **发起** 进入；线路和测试配置见[运维手册](../../docs/operations.md#ai-线路)。

## 动画回归

只有“活动”首页卡片与对应活动、小队详情之间使用元素衔接动画。其他页面切换使用基础过渡，普通字号与大字模式共用这一范围。关闭动画或启用减少动态效果时，导航和表单操作仍应可用。

运行 `pnpm --filter @meetpal/mobile-web exec node scripts/run-motion-audit.mjs` 检查展开、返回、分页恢复、快速导航和底部按钮时序。完整规则与证据边界见[动画审查说明](scripts/motion-audit.md)。浏览器仿真不替代实体手机或其他浏览器验收。
