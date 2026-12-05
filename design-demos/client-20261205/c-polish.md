# C 看图赴约：打磨与验证

## 方向与来源

- 已亲眼查看 `../refs/app-references-2.jpg`（Meetup）。只借「相关活动图片帮助辨认，再阅读邀请」机制，不借其品牌色、年轻人社交文案或群组管理规则。
- 服从用户最新指示「请忽略旧的文档存在的配色和文字方案」，采用日常橙 `#A94718`、暖白 `#FFFCF7`、深字 `#302E29`、辅助字 `#6A6055`。沿用已有椰树图形并改为新橙色；图片全部来自已有 assets.json。
- Form 来自内容：用象棋桌、步道、钓鱼示意横图帮助辨认兴趣；赴约必需的日期、时间、公共地点紧接大标题出现；小队计划与单次报名分别表达。
- 展示板：408px内容主屏 + 会合信息局部特写 + 下方3台372px次屏，错位放置。每台可独立导航，业务演示状态同步。

## 第一轮截图与修改

已实际打开 `shots/c-first-mobile.png` 与 `shots/c-first-board.png`，最伤的三处：

1. 中文正文笔画偏细，邀请语气不够明快。调整为明确中文无衬线字体优先：Noto Sans SC → Microsoft YaHei → 系统字体；保留18px正文和16px辅助字。
2. 单次活动先读完较长介绍才看到报名。将名额、费用、预计时长与报名按钮移到会合信息后；详细内容移到下一段。最终393×852中报名按钮完整可见。
3. 我的小队大横图与重复标题将投票按钮挤出首屏。改为72×58px小图的紧凑计划摘要，保留完整日期、开始时间、地点和周期；投票与卡片导航分离，三个表态按钮完整进入首屏。

第二次实际打开最终首页、活动详情、我的小队、200%字号和完整展示板截图。额外修正：320px/200%下首页标题与日期允许换行；示意图标签改为16px；演示设置的200%字号确为36px（正文基准18px）。未出现横向裁切，放大内容可纵向滚动。

最终图：`shots/c-final-mobile.png`（393×852）、`shots/c-final-activity.png`、`shots/c-final-teams.png`、`shots/c-final-board.png`、`shots/c-200pct-320.png`。

## 实际执行的验证

使用本机 Chrome + Node Playwright，执行 `c-verify.cjs`，43个检查通过，结果在 `c-verification.json`。没有安装依赖或调用远程CDN。

- 公开小队详情；加入/离开真实写入状态；刚加入的编辑入口禁用并解释7天；访客身份切换后继续原加入动作。
- 报名增加占位；刷新保留；我的活动记录出现报名；取消释放名额；满员禁用；出发点与目的地会合信息；未展示结束时间。
- 钓鱼提议不赞同→不清楚改投；原时间仍07:30；第5张赞同票通过后更新08:00并冻结；编辑分步预览、提交后原资料保持，新增待处理提议。
- 单次活动引导→三步填写→预览→发布；返回保留地点、认人方式；预计1.5小时保存；小队分步发布、后续日期预览、创建者自动加入。
- IP回退隐藏距离并以开始时间排序；不可用提供重试并恢复列表。
- 320、375、393、440px首页与活动详情无横向溢出；320px/200%字号无横向溢出且能纵向滚动。
- 展示板4台均可操作，宽408/372/372/372px；页面脚本错误0；最终HTML约596KB，61行，图片与logo内嵌，无外部运行依赖。

## 本轮边界

这是供用户选择方向的本地客户端初稿，不是完整业务验收。周期填写只覆盖每周多选与实际日期预览；未实现完整公历/农历规则。投票包含指定15人样例、资格与达标冻结；新编辑提议只保存并展示待处理，不模拟完整通用提议裁决或并发、冲突。未展开活动开始后点名/结束/快照、治理举报、更正、真实定位/IP、短信和业务API。暂无真机、微信内置浏览器、屏幕阅读器或老人独立走查结论。

## 交互选择器

- 单屏入口：`dir-3.html?mode=mobile`；根 `#app-mobile`；展示板根 `#app-main` / `#app-team` / `#app-activity` / `#app-me`。
- 卡片：`[data-action="open"][data-id="chess|walk|fishing|coast"]`。
- 小队：`[data-action="join"]` / `[data-action="confirm-leave"]` / `[data-action="edit"]`。
- 活动：`[data-action="register"]` / `[data-action="confirm-cancel"]`。
- 投票：`[data-action="vote"][data-value="yes|no|unsure"]`。
- 导航：`[data-action="tab"][data-view="discover|start|me"]`；我的入口 `[data-action="goto"][data-view="teams|records"]`。
- 发布：`[data-action="begin"][data-type="activity|team"]`、`form-next`、`form-prev`、`publish`；字段以`name`定位。
- 演示：`settings`、`identity`（guest/zhang）、`location`（normal/ip/none）、`text-size`、`reset`、`close-modal`。
- 状态键：`meetpal-client-20261205-c-v1`；各方向独立。
