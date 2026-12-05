# React 过渡与性能 · 2026-12-05

沿用用户选定的 C 界面与 B 日期卡布局。参考 vercel-react-best-practices、vercel-react-view-transitions，并核对 [React ViewTransition 官方文档](https://react.dev/reference/react/ViewTransition)。

## 导航边界

| 来源 | 目标 | 过渡 |
| --- | --- | --- |
| 活动列表 / 我的小队 / 记录 | 小队、活动、记录或本场管理详情 | forward，旧页退场后新页入场 |
| 我的 | 我的小队、活动记录、消息 | forward |
| 详情 | 修改或本场管理 | forward |
| 分步表单 | 上一步、下一步 | back / forward |
| 底部入口 | 另一入口 | 依次淡出、淡入 |
| 页内返回 | 浏览历史上一页 | 保留原历史返回；无类型时直接切换 |
| 直达详情后返回 | 对应一级页 | back |
| 日期、位置变化 | 列表重排 | 单项 update 过渡 |

## 重叠问题与修复

原实现让两份透明页面快照同时位移，且图片被单独抽为共享元素，造成首页与详情的文字和按钮同时可见。`PageTransition` 现在只捕获一个具有纸色背景的 `.route-page` 容器；插画随整页过渡，不单独抽离。

退出在 100ms 内完成，新页面在第100ms开始用160ms入场。退出快照使用 both 填充保持不可见，入场等待期间保持透明，因此文字不会同时出现。层级导航保留24px方向位移；底部导航只淡入淡出。固定顶栏与底栏独立隔离，不随内容移动。prefers-reduced-motion 下时长和延迟均为0，不支持 ViewTransition 时使用普通导航。

所有动画由 React 的 startTransition / ViewTransition 协调，没有手动调用 document.startViewTransition。保留返回 Promise 的路由导航，使懒加载路由仍能携带导航类型。业务刷新与字号切换不启用页面过渡。

## 验证

`node scripts/check-transitions.mjs` 检查393px和768px宽度下的9条路径；每条冻结0、40、99、100、140、200、260ms的真实浏览器动画，断言至多一份页面内容可见，共126个中间帧。还检查减少动态效果、历史返回、每次导航仅剩一个页面容器及运行时异常。截图与结果保存在 artifacts，不纳入版本控制。

## 性能边界

路由按需加载，WebP插画独立缓存，数据视图通过API刷新。业务状态只由服务端修改，本地存储仅保留草稿与偏好。日历格式化器模块级复用，普通派生计算不增加无必要的 memo 或 effect。
