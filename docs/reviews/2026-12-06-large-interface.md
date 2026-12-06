# 客户端大字模式排版审查

## 范围与覆盖

使用 better-interface 及其可用领域技能审查活动列表、活动和小队详情、发起入口、活动和小队表单、“我的”、活动记录、城市弹窗。使用 React、React Router、现有 CSS 和暖色语义色；保留 36px 大字模式正文，不缩小字体或截断多行内容。

项目约束来自 project-plan.md、detailed-design.md、user-manual.md 和 operations.md。浏览器截图使用本地 API 读取的种子快照，其余业务写入均被拦截；没有更改真实报名、用户或草稿。

| 领域 | 检查证据 | 结果 |
| --- | --- | --- |
| Accessibility | 320/393px 大字模式、18→36px 字号、时间宽度、弹窗关闭名称、Escape 和焦点恢复 | 修复窄列阅读问题；未做读屏器实测 |
| Layout | 列表、详情、表单、近期安排、城市弹窗截图及元素边界 | 修复下表 5 项 |
| Writing | 本次涉及的标签、按钮和信息项 | Clear，保留现有文案 |
| Typography | 完整标题、时间不折行、标签完整显示 | 修复窄列导致的碎行 |
| Colors | 现有正文、次要文字和强调色对纸色的对比度 | Clear：13.25:1、6.00:1、9.46:1；未改变配色 |
| UI | 图片比例、关闭控件位置、按钮排布 | 修复共享布局，保留圆角与表面风格 |
| Motion | better-motion 技能文件不存在 | Not reviewed；本轮未改动动画 |

## 发现与修复

| Severity | Domain | Location | Before | After | Why |
| --- | --- | --- | --- | --- | --- |
| MEDIUM | Layout | apps/mobile-web/app/styles.css:1413 | 封面旁的窄列贯穿标题和时间 | 大字模式让时间、标题跨满整行，封面保持比例 | 避免大字标题被挤成碎行 |
| MEDIUM | Layout | apps/mobile-web/app/styles.css:1434 | 表单两个底部按钮并排，多段生硬折行 | 大字模式上下排列，长文案均衡换行 | 保留字号和完整操作名称 |
| MEDIUM | Layout | apps/mobile-web/app/styles.css:549 | 弹窗关闭按钮换到标题下方 | 独立右侧列，与标题顶部对齐 | 明确关闭控件位置，减少纵向占用 |
| MEDIUM | Layout | apps/mobile-web/app/styles.css:1222 | 参与信息标签列仅 2.5em，“无障碍友好”拆成三行 | 普通字号 5em 标签列；大字模式标签和内容上下排 | 对齐费用、体力、无障碍与时长，保留长内容 |
| MEDIUM | Layout | apps/mobile-web/app/styles.css:1397 | 大字无障碍选项挤在两列 | 改为单列完整按钮 | 选项更容易扫读，避免单字换行 |

所有列出的项均已修复；没有因条数上限排除发现。近期安排卡片同时取消等高拉伸，减少被其他卡片撑出的空白。

## 验证

- `node apps/mobile-web/scripts/check-large-interface.mjs`：45 个截图/布局场景通过，页面异常为 0；覆盖 320/393px 大字模式及 320/393/768px 普通字号和参与信息区。断言元素不越出视口、时间不被挤出、标签保持完整、关闭按钮与标题同行、Escape 关闭和焦点恢复。
- `node apps/mobile-web/scripts/check-detail-polish.mjs`：详情布局、操作可达性、大字模式检查通过；无业务写入。
- `pnpm --filter @meetpal/mobile-web typecheck`：通过。
- `pnpm --filter @meetpal/mobile-web build`：通过。
- 截图保存在本地 `artifacts/large-interface/after/`，其中 `participation-normal-320.png` 和 `participation-large-320.png` 展示新增信息区排版。
- Not verified：实体手机、系统字体缩放、读屏器、全量后台页面；浏览器模拟不代替这些验证。

## 结论

Approve：已审查范围内没有遗留 HIGH 问题。Motion 为 Not reviewed，不包含在本次通过范围内。
