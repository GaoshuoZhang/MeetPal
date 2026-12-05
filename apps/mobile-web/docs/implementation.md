# 客户端初版原型实现记录 · 2026-12-05

> 历史记录：下文为最初 Mock 阶段的交付证据。本轮已移除运行时演示模式并接入 API/MySQL，当前运行方式见 [客户端 README](../README.md) 和 [API 实现说明](../../../docs/api-implementation.md)。下列旧命令与验收数字不代表本轮结果。

用户要求按 `design-demos/client-20261205/client.html` 的组合版原型，在 `apps/mobile-web` 实现客户端页面并先填充 Mock 数据。随后明确要求参考 `vercel-react-best-practices` 和 `vercel-react-view-transitions`。

## 实现范围

完成活动列表、小队详情、活动详情、发起入口、分步创建/发布、分步修改小队、我的、我的小队与表态、活动记录与个人快照、本场管理、消息反馈以及无效链接页面。各页面拥有可直接访问的路由。

活动页沿用 B 的日期索引，320px 和200%文字时横排；其它页面沿用 C 的橙色、字体、照片条、内容分组和导航。发起页保持 C 的两个文字入口，我的保持小队与记录入口，并补充次要的消息反馈入口。

Mock 动作层负责资格、名额与业务状态校验；不是只有按钮变色。加入、报名、发布、修改与投票结果在发现、详情和个人入口同步。版本化存档支持刷新保留与重置，分步草稿支持刷新恢复。日期统一以北京时间计算，农历支持实际闰月和跳过不存在日期。

React Router 使用 Framework SPA 模式；路由自动分包。图像从原型提取为独立 WebP，客户端不依赖原型文件、图像CDN或真实API。保持 pnpm workspace 与统一锁文件，React 最低版本明确为19.3.1。

## 两轮看图与修正

第一轮查看首页、发起、我的小队截图。首页日期索引已还原；把初次实现中过度扩展的发起图卡恢复为原 C 的纯文字入口，并把「我的」恢复为原 C 的顺序与文案。新增管理与反馈页面使用已有的 C 表单和信息样式。

第二轮查看最终首页、发起、我的及200%文字截图。日期、时间、集合点层级与选定原型一致；导航固定，正文区域可单独滚动；小屏和大字允许纵向重排。

浏览器回归中修复两个实际问题：原生 dialog 在 React 开发模式 effect 重放时自动关闭；出游双命中时将最近匹配距离误标为出发点距离。再次验证对应流程通过。

## 过渡验证

采用 React 原生 ViewTransition 与 startTransition；没有直接从应用调用 document.startViewTransition。导航返回 navigate Promise，保证懒加载的路由完成后仍保留前进/同级过渡类型。实际浏览器动画证据记录到了同一轮 `nav-forward` 中的 `page-slide` 与 `image-chess` 共享图片动画，持续240ms。

历史返回沿用浏览器历史，不为了方向动画添加新的历史项；共享图片仍能配对。减少动态效果时动画时长为0；模拟移除浏览器ViewTransition能力时，浏览和加入正常。

## 检查与证据

- `pnpm install --filter @meetpal/mobile-web --frozen-lockfile --ignore-scripts`：通过。
- `pnpm --filter @meetpal/mobile-web typecheck`：通过。
- `pnpm --filter @meetpal/mobile-web test`：16项通过。覆盖日历闰月/小月/缺失月日、7天边界、3/4/15人规则、改投与冲突、最后名额、会合点、权限、预计时长、到场与显式结束、改期通知、发布幂等、记录去重排序。
- `pnpm --filter @meetpal/mobile-web build:mock`：通过，产出 `build/client`。
- 浏览器脚本 `scripts/verify.mjs`：基于构建预览执行，45项检查通过，脚本和资源错误为0。逐项结果见 `artifacts/verification.json`。包括11条页面路径在320、375、393、440px及852×393横屏的55组布局测量，200%文字、RTL、弹窗焦点、刷新与直达链接，以及主要业务流程。
- 最终截图：`artifacts/home-final.png`、`team-final.png`、`activity-final.png`、`start-final.png`、`me-final.png`、`my-teams-final.png`、`records-final.png`、`home-320-final.png`、`home-200-final.png`。
- `git diff --check -- apps/mobile-web pnpm-lock.yaml`：通过。

当前为本地 Mock 客户端。真实地图点选、短信身份、IP服务、跨浏览器并发事务、真实通知/反馈处理尚未接入；iOS Safari、Android实体设备、微信内置浏览器和老人独立试用未在本次验收中完成。
