# B 见面日历：打磨与实际验证

本轮为三方向选择用的可操作初稿，未完成完整客户端或业务验收。依据当前 spec.md 与 brand-spec.md，已执行用户最新「请忽略旧的文档存在的配色和文字方案」：使用三角梅紫红 #8D3156、正文 #302330、辅助 #705867、背景 #FCF8FA、信息面 #F5E8EF；重写列表与计划的短句，数字采用 Bahnschrift / DIN Alternate 回退，中文采用清楚的系统无衬线。沿用椰树形状但使用新颜色，logo 以 SVG data URI 内嵌。

## 来源与形式

- 亲眼查看 `../refs/app-references-1.jpg` 的 TimeTree 参考板。只借「日期是内容的索引」：本版将日期放在单卡左栏，发现列表仍按距离排序；详情列出相邻的真实周期日期。
- 主角是下次相聚的日期，不做整页月历，也不生成小队逐次场次。公共地点、时间与直接参加的解释保留在每张卡。
- 展示板两行：发现到公开计划、这次个人邀约到共同维护。主屏 393px，次屏 360px；四台独立切换页面，共享本方向的业务演示状态，无设备硬件框。
- `?mode=mobile` 显示单屏客户端。320px 及演示200%字号时日期转横排。

## 第一轮看图后修改

已生成并实际打开 `shots/b-first-mobile.png` 与 `shots/b-first-board.png`。最影响体验的三处：

1. 小队与活动详情的加入/报名落在初始可见范围外。新增独立底部操作区，滚动正文时操作仍可用，保留原内容顺序。
2. 我的小队重复了完整发现卡，导致成员提议的三种表态落得太深。改为精简的小队导航摘要，将提议内容和表态提前；第二行共同维护屏高度850px，首次展示能看到三种表态。
3. 日期、距离、地点状态都争用紫红色，扫读层级偏平。日期数字与操作继续使用紫红，星期、月份、距离和位置提示改用正文或辅助色，数字采用更有分量且稳定的数字字面。

最终已再次实际打开 `shots/b-final-mobile.png`、`shots/b-final-board.png` 与 `shots/b-final-320-large.png`。`b-reference-compare.jpg` 已生成并查看：表达层明显不同，未使用原参考鲜绿配色、完整月历网格、贴纸或 iPhone 硬件；保留日期索引机制。

## 实际执行的浏览器检查

通过本机 Chrome + Node Playwright 执行，共43项检查；证据为 `b-verification.json`（37项）与 `b-extra-verification.json`（6项），浏览器 pageerror 为0。

- 320/375/393/440px 首页无横向溢出；320px详情与200%字号详情无横向溢出，正文可纵向滚动。
- 初始发现顺序 chess / walk / fishing / coast；IP回退隐藏距离并说明开始时间排序；位置不可用可重试。
- 象棋后续日期为12月5日周六、8日周二、12日周六。新建多选周期日期5日、8日、11日准确。
- 加入、我的小队、离开会更新成员及集合；周期日期不进入单次活动记录。
- 报名增加占位并显示个人会合安排；活动记录可找回；取消释放名额；看海满员禁用报名且显示双会合地点，不推测预计时长。
- 投票不赞同、改投不清楚、赞同均更新计数；第5张赞同使提议通过，钓鱼公开计划与后续安排实际改成08:00。
- 入队10天可从详情进入分步编辑；预览同时展示原值与新值；提交修改提议后公开原值继续保留。
- 单次活动引导、分步输入、返回恢复、字段验证、预览、实际本地发布、刷新持久化；新建小队自动加入且1位成员，进入我的小队。
- 访客不显示张阿姨的已加入状态；操作时保留当前对象并选择身份，选完后可确认；重置恢复四项示例。

`design_lint.py check` 已运行，因无 Python Playwright 而明确跳过，未声称脚本体检通过；没有安装依赖，改用上述 Node Playwright 与实际截图检查。

## 可用入口和 selector

交付 `dir-2.html` 可直接以 file URL 双击打开，无CDN及外部网络依赖。构建源 `b-template.html` + `build-b.cjs`。独立存储 key：`meetpal-direction-b-20261205-v1`。

- 单屏容器：`[data-fid="0"]`；展示板四台分别 `0/1/2/3`。
- 卡片：`[data-open="chess"]`、`walk`、`fishing`、`coast`。
- 导航：`[data-route="discover"]`、`start`、`me`；个人入口 `teams`、`records`。
- 稳定底部操作：`.action-dock [data-action="join"]`、`[data-action="register"]`、`[data-action="cancel-confirm"]`。
- 离队：`[data-action="leave-confirm"]`，弹层确认 `[data-action="leave"]`。
- 投票：`[data-vote="yes"]` / `no` / `unknown`，与小队导航按钮分离。
- 创建：`[data-create="activity"]` / `team`；步骤 `[data-action="next"]` / `form-back` / `publish`；字段用 `[name="title"]`、`description`、`date`、`time`、`hours`、`place`、`identify`、`capacity`、`effort`、`cost`。
- 演示：`[data-action="settings"]`、`[data-identity="guest"]` / `zhang`、`[data-location="gps"]` / `ip` / `none`、`[data-action="toggle-size"]`、`reset-confirm`、`reset`。弹层有关闭、Escape与键盘焦点循环。

## 本轮限制

- 只实现每周多选周期；每日、每月、公历缺失日期和完整农历暂未展开。
- 编辑流程可提交待处理提议；本轮只有预置的时间提议具备完整表态示例，不覆盖所有字段提议组合、候选锁定、离队票资格、并发裁决与过期版本。
- 出游样例固定满员，展示双会合点与单份名单；未开放目的地报名选择的新建完整流程。
- 未实现真实登录、真实定位/IP服务、短信、分享、地图点选、到场核对/结束、纠错与治理；发布结果保存在当前浏览器，创建者没有额外小队权限。
- 仅验证本机Chrome模拟器；未验证真机iOS Safari、安卓/微信浏览器、屏幕阅读器、老人独立试用或完整PRD边界。
