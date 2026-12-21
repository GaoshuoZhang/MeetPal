---
meta:
  title: 修改模块时保持数据与业务规则一致
  navLabel: 详细设计
  contentType: Reference
  category: 技术设计
---

# 修改模块时保持数据与业务规则一致

本页给开发与测试人员定义模块职责、数据库结构、状态转换和并发规则。你可以据此判断一次修改应落在哪一层，并设计回归测试；HTTP 请求格式见[接口文档](api-reference.md)。

内容计划：模块设计、数据库与对象结构、核心算法、前端状态和验证边界。范围是当前仓库实现，旧 PRD 与代码冲突时不沿用旧规则；分片、对象存储和数据保留期限尚未确定。

## 模块与调用关系

控制器解析输入和会话，应用服务协调事务，领域函数决定业务结果。新增业务规则必须在服务端可调用的领域层或服务层检查，前端检查只用于交互反馈。

```mermaid
classDiagram
  class ResourcesController {
    +createTeam()
    +createActivity()
    +membership()
    +editTeam()
    +register()
    +vote()
  }
  class ApplicationService {
    +snapshot(identity, input, ip)
    +command(identity, input)
    +operations()
    +operate(actorId, input)
  }
  class DatabaseService {
    +client PrismaClient
    +ping()
    +onModuleDestroy()
  }
  ResourcesController --> ApplicationService
  ApplicationService --> DatabaseService
```

其他独立模块共享数据库，但不将第三方调用放入领域函数：

| 模块 | 核心职责 | 依赖与边界 |
| --- | --- | --- |
| `AccountController`、`PhoneAuth` | 登录、注册、资料和换号 | `SmsProvider`、会话、数据库；短信验证不写入领域快照 |
| `ResidentsController` | 运营查看居民、审计查号和换号 | 管理员会话、`authVersion` 并发保护 |
| `GeoController`、`Amap` | IP/GPS 定位、行政区、地点搜索 | 高德、海外 IP 补充服务；不修改业务状态 |
| `DraftsController` | 账号隔离草稿、版本校验 | 数据库行锁；不完整输入与发布输入分开校验 |
| `CoversController` | 图片解码、归一化、存储和下载 | sharp、`CoverImage`；业务关联由命令层检查 |
| `VoicesController` | 录音上传、格式检查与范围下载 | `VoiceClip`；新增引用由命令层检查归属 |
| `AiController`、`ai-provider` | AI 线路设置、语音识别与合成、对话字段提取、语音草稿 | 管理员鉴权、供应商线路、地图服务与发布规则 |
| `ai-settings`、`config-crypto` | AI 线路开关、模型及凭据 | 线路独立配置；密钥使用系统配置密钥加密 |
| `ActivityRolloverService` | 启动补处理与零点结束过期活动 | 全局变更锁；保留已有到场结果 |
| `repository` | 读取领域状态，持久化前后差异 | Prisma 事务、关系级联和全局变更锁 |
| `settings` | 公共配置、管理员配置、凭据加密 | 环境密钥和系统配置表 |
| `packages/domain` | 小队、提议、活动、日历、错误分类 | 无数据库和网络依赖，函数接收状态与参数 |
| 客户端 `apiRepository` | 拉取快照、序列控制、草稿与同步提示 | `request` 封装、浏览器存储 |
| 后台 `workbench` | 列表筛选、分页、关联详情与处理入口 | 按编号建立 Map；请求序号防止过期刷新覆盖 |
| 后台 `resource-detail` | 展示活动、小队字段及参与关系 | 按需加载；使用现有运营状态，不重复请求完整业务状态 |

## 数据库表与关联

Prisma 将业务实体分成固定列和 JSON 数据。下表列出所有模型；`?` 表示可空，`PK` 表示主键，`UQ` 表示唯一约束，长度是数据库字段上限而不是界面输入上限。

| 表 | 字段 | 约束与关系 |
| --- | --- | --- |
| `User` | `id varchar(64)`、`username varchar(64)`、`name varchar(64)`、`passwordHash varchar(256)?`、`phone varchar(20)?`、`avatar varchar(128)?`、`isDemo bool=false`、`authVersion int=0`、`role varchar(16)=resident`、`disabled bool=false`、`createdAt datetime=now` | PK `id`；UQ `username`、`phone`；会话、成员、报名、草稿反向关系 |
| `Session` | `token varchar(64)`、`userId varchar(64)`、`expiresAt datetime` | PK `token`；索引 `expiresAt`；`userId → User.id`，删除账号级联删除 |
| `Team` | `id varchar(64)`、`creatorId varchar(64)`、`data json`、`hidden bool=false`、`createdAt datetime=now` | PK `id`；成员与提议反向关系；`creatorId` 没有数据库外键 |
| `Membership` | `teamId varchar(64)`、`userId varchar(64)`、`joinedAt datetime` | 联合 PK `(teamId,userId)`；两个外键分别指向小队和账号，均级联删除 |
| `Activity` | `id varchar(64)`、`hostId varchar(64)`、`data json`、`hidden bool=false`、`createdAt datetime=now` | PK `id`；报名反向关系；`hostId` 没有数据库外键 |
| `Registration` | `activityId varchar(64)`、`userId varchar(64)`、`meeting varchar(16)`、`attendance varchar(16)` | 联合 PK `(activityId,userId)`；活动和账号外键均级联删除 |
| `Proposal` | `id varchar(64)`、`teamId varchar(64)`、`data json`、`createdAt datetime=now` | PK `id`；`teamId → Team.id`，级联删除 |
| `Notice` | `id varchar(64)`、`userId varchar(64)`、`data json`、`createdAt datetime=now` | PK `id`；索引 `userId`；没有账号外键 |
| `Feedback` | `id varchar(64)`、`userId varchar(64)`、`activityId varchar(64)`、`data json`、`status varchar(16)=pending`、`response text?`、`createdAt datetime=now` | PK `id`；账号与活动编号是逻辑关联 |
| `Publication` | `key varchar(150)`、`entityId varchar(64)`、`requestHash varchar(64)?` | PK `key`；幂等记录，没有资源外键 |
| `Audit` | `id varchar(64)=uuid`、`actorId varchar(64)`、`action varchar(64)`、`targetId varchar(64)`、`detail json`、`createdAt datetime=now` | PK `id`；操作者和目标为逻辑关联 |
| `MutationLock` | `id int` | PK `id`；业务使用编号 1 的行 |
| `SmsChallenge` | `id varchar(64)`、`phone varchar(20)`、`purpose varchar(16)`、`userId varchar(64)?`、`scheme varchar(64)`、`status varchar(16)`、`attempts int=0`、`ticketHash varchar(64)?`、`expiresAt datetime`、`createdAt datetime=now` | PK `id`；UQ `ticketHash`；索引 `(phone,createdAt)`、`expiresAt` |
| `SystemSetting` | `key varchar(64)`、`value json`、`updatedAt datetime` | PK `key`；系统设置使用 `system`，AI 线路使用 `ai-invitation` |
| `InvitationDraft` | `userId varchar(64)`、`slot varchar(80)`、`data json`、`updatedAt datetime` | 联合 PK `(userId,slot)`；账号外键级联删除 |
| `CoverImage` | `id varchar(36)`、`ownerId varchar(64)`、`data longblob`、`createdAt datetime=now` | PK `id`；索引 `ownerId`；没有账号或资源外键 |
| `VoiceClip` | `id varchar(36)`、`ownerId varchar(64)`、`mime varchar(40)`、`data longblob`、`createdAt datetime=now` | PK `id`；索引 `ownerId`；没有账号或资源外键 |

关系图只画数据库真实外键，避免将逻辑编号误认为级联关系：

```mermaid
erDiagram
  User ||--o{ Session : sessions
  User ||--o{ InvitationDraft : drafts
  User ||--o{ Membership : memberships
  Team ||--o{ Membership : memberships
  Team ||--o{ Proposal : proposals
  User ||--o{ Registration : registrations
  Activity ||--o{ Registration : registrations
```

### JSON 数据对象

`readState` 用关系表重建成员和报名字典，并以实体列覆盖编号、发起人和展示状态。因此不要把 JSON 中冗余值作为查询权限的唯一依据。

| 对象 | 字段与含义 |
| --- | --- |
| `TeamPlan` | `title`、`description`、可选 `cover`、`place`、可选 `placeLocation`、`time`、`cycle` |
| `Team` | 计划字段加 `id`、`art`、`distance`、`members: {userId: joinedAt}`、`version`；返回时可有 `creatorId`、`memberCount`、`hidden` |
| `Activity` | `id/title/description/cover/art/date/time/place/placeLocation/distance/hostId/recognition/contactByPhone/capacity/durationHours/effort/cost`；可选 `recognitionAudio/costAudio/accessibility`；出游含 `destination/destinationLocation/arrival/destinationRecognition/destinationRecognitionAudio/allowDestination`；另有 `registrations/status/changes/version` |
| `Proposal` | `id/teamId/author`、仅变更字段组成的 `before/after`、创建时其他成员 `candidates`、创建时人数 `total`、`threshold`、`votes`、`status`；返回时附 `counts` |
| `Notice` | `id/userId/title/body/href/at`、可选 `readAt`；`href` 是客户端路由，缺少 `readAt` 表示未读 |
| `Feedback` | `id/userId/activityId/reason/at`；状态与回复来自固定列 |
| `Draft` | 计划和活动字段、`id/kind/step`、字符串 `capacity/duration`、`trip`、可选 `version`；目的地字段平铺 |
| `SystemSetting.value` | 应用名、注册/演示/短信开关、签名和模板号；`credentials`、`mapCredential` 存加密值 |
| `VoiceInvitation` | 草稿编号、`intent`、已选地点、地点候选、最近回答及待处理回答 |
| `ai-invitation` 设置 | 对话、识别、合成线路分别保存开关、基础地址、模型、音色及加密凭据 |

`art` 是 `chess/walk/fishing/coast` 之一，用于没有上传照片时的示意图。`cover` 是站内 `/api/v1/covers/{uuid}`，空字符串表示恢复示意图。语音字段使用 `/api/v1/voices/{uuid}`；展示时优先播放录音，不把“语音说明”占位文本当作实际内容。

### 地点与周期值对象

地点坐标和周期是共享类型，API 与两个前端应使用同一份定义。

| 对象 | 结构与规则 |
| --- | --- |
| `Venue` | `id/name/address/city/adcode/latitude/longitude/coordinateSystem`，可选 `province/district/township`；坐标系是 `gcj02` 或 `wgs84` |
| `Region` | `name/adcode/level`，层级为 `province/city/district/street`，最多 4 层 |
| `Cycle` | `kind: daily/weekly/monthly`、`calendar: solar/lunar`、`days: number[]` |
| 每周 | `days` 为 0 至 6，0 表示周日，至少选一天 |
| 每月 | 公历 1 至 31，农历 1 至 30，至少选一天 |
| 每天 | 不依赖 `days` 内容；界面使用空数组 |

## 小队修改与投票

成员数由服务端真实成员表决定。客户端的 `memberCount` 仅用于展示和入口判断，不能替代事务内检查。

1. 当前成员不超过 3 人时，任何成员都可直接修改，无须等待入队满 7 天。
2. 当前成员超过 3 人时，提议者必须本次入队满 7×24 小时；旧版本请求返回冲突。
3. 只有存在实际字段差异才处理；相同的待完成提议重试返回 `proposed`。
4. 超过 3 人时，同一小队只能有一项待完成提议；其他更正请求返回冲突。
5. 提议固定创建时成员总数、候选人和门槛，门槛为 `Math.round((total - 1) / 3)`。
6. 投票者必须是创建时的其他成员、当前仍在队、且本次入队满 7 天；提议者不能给自己的提议投票。
7. `yes` 达标通过，`no` 达标拒绝，`unsure` 只计弃权；待完成期间可以更改投票。

计划生效时版本递增并通知当前成员。通过后的修改可能使其他提议的旧值不再匹配，此类提议记为 `stale`；人数降至 3 人及以下后直接修改也会使旧待完成提议失效。

```mermaid
stateDiagram-v2
  [*] --> pending: 超过3人并提交有效修改
  pending --> approved: 赞成达到门槛
  pending --> rejected: 反对达到门槛
  pending --> stale: 计划已变化或小队直接修改
  approved --> [*]
  rejected --> [*]
  stale --> [*]
```

最后一名成员离开时，领域状态移除小队、提议和对应小队详情/编辑通知；仓储删除小队行并通过外键删除成员和提议。幂等发布记录和审计是独立操作记录，图片也没有级联删除；当前没有覆盖所有关联数据的自动回收机制。

## 活动状态、报名与联系人

数据库只存 `open/ended/cancelled/not-held`。`open` 根据北京时间派生 `upcoming`、`started` 或跨日后的 `ended`。预计时长不决定结束时间；API 的 ActivityRolloverService 在零点及启动时通过全局事务锁持久化过期活动的 `ended` 状态，递增版本，保留到场记录。

| 动作 | 前提 | 结果 |
| --- | --- | --- |
| 报名/更换会合点 | 尚未开始、非发起人；目的地会合须开启 | 保存本人 `meeting`，到场状态为 `pending` |
| 名额限制 | `capacity=0` 不限；其他为 1 至 99 | 新报名超过名额返回冲突，已有报名可更换会合点 |
| 取消报名 | 尚未开始 | 删除本人报名 |
| 今天来不了 | 已开始、已报名、尚未标记到场 | `attendance=unavailable` |
| 发起人点名 | 已开始且未结束 | 到场设 `present`，撤销到场设 `pending` |
| 自动结束 | 北京时间活动日期已过 | `ended`，保持报名与到场状态不变 |
| 确认未举办 | 已开始、发起人操作 | `not-held` |
| 取消活动 | 尚未开始、发起人填写原因 | `cancelled`，通知报名者 |
| 调整安排 | 尚未开始、发起人填写未来时间和原因 | 更新日期/集合点/时长/到达时间，版本递增并通知 |
| 记录反馈 | 发起人或存在报名记录 | 新增待处理反馈并发送回执 |

联系人接口要求活动允许展示电话、没有暂停展示、仍为 `open`，请求者有报名且未标记 `unavailable`。从开始前 1 小时起可查看；活动关闭后不可查看。手机号从发起人账号即时读取，不写入公共活动 JSON。

## 日期、发现与距离算法

系统以北京时间解释活动日期和时间，组合时间戳时显式使用 `+08:00`。`nextDates` 从当前北京时间日期开始扫描，最多检查 800 天，默认返回 4 次；短月不存在的日期直接跳过，农历按 `Intl.DateTimeFormat` 的中国历日号匹配。

`compareStartTimes` 将未来开始时间放在前面并升序排列，将过去开始时间放在后面并倒序排列。首页在同一城市内按该顺序展示；精确定位且跨城回退时先按距离排序，随后按开始时间和资源编号稳定排序。

直线距离使用半径 6,371,000 米的球面公式，结果四舍五入到米。高德地点使用转换后的 GCJ-02 坐标，WGS-84 地点使用原始坐标；出游取集合点和目的地的较小距离，并用 `nearby` 标明对应位置。这不是导航路线距离。

## 草稿、图片与前端状态

手动表单草稿以账号分区写入浏览器 `localStorage`，显式保存才写入云端，槽位为 `activity`、`team` 或 `edit-{teamId}`。语音对话及系统回复音频缓存仅保留在当前页面内存，离开后不保存，也不修改旧版 `voice` 草稿。活动核对时可上传公开留言录音，发布时服务端校验录音所有者。云端草稿通过 `updatedAt` 检查并发修改，并在发布后清理同编号的记录。

语音对话保留已确认的字段和待处理回答。AI 返回字段补丁后，客户端合并当前意图，并根据缺项继续追问。地点从地图候选中选择，摘要经过居民确认后转为 `Draft`。客户端运行现有表单校验，再调用活动或小队创建接口；服务端继续校验业务规则和幂等键。

手动表单单独记录本地草稿所基于的云端版本；账号草稿更新时可核对并保留本机原稿。语音对话要求登录，每次进入创建新的会话编号，发布使用该编号作为幂等键；旧版语音草稿接口和服务端版本检查仍保留以兼容已有客户端。

图片选择组件接受不超过20 MiB的照片，先缩放转JPEG再上传；API独立限制收到的图片为单帧JPEG、PNG或WebP。API收到的解码字节不超过2 MiB，像素不超过40,000,000；输出在1600×1200内等比缩小，不放大，转JPEG并去除原始元信息。详情页采用4:3显示框，不要求原始照片恰好为该比例。

客户端请求序号阻止较旧的快照覆盖新结果，并合并后台刷新。可见页面每 5 秒刷新，并在窗口重新获得焦点或回到前台时同步；这是轮询，不是实时推送。定位失败保留上次可用位置，手动选城和大字偏好保存在浏览器。

活动记录从当前快照按参加或发起筛选后，每页显示 8 条；切换分类回到第一页，记录减少时将页码限制在有效范围内。这是客户端分页，快照仍包含完整记录。首页先按发现范围和排序规则计算完整列表，再以每页 10 张卡片分页。城市、身份或排序变化时回到第一页；数据减少时把页码限制在有效范围内。

活动页和我的页支持下拉刷新。成功请求不足 500 ms 时，加载图标额外停留随机 500 至 1500 ms；成功提示显示 400 ms，再平滑收起提示区域。失败提示与成功提示分开，页面切换后不继续写入旧提示状态。

录音由浏览器 MediaRecorder 生成，最长 60 秒，短于 300 ms 时不上传。服务端校验格式头、声明类型与 2 MiB 字节上限；这些检查不等于完整解码或内容审核。核对页与详情使用统一播放器，显示播放状态和进度。

后台在工作台建立活动、小队、居民索引，搜索输入使用延迟值更新列表，避免每次关联展示都扫描完整集合。居民详情、资源详情与系统配置使用独立懒加载模块；录音控件设为 `preload="none"`，只有播放时才请求内容。分页、筛选和索引仍基于完整运营快照，没有数据库分页或服务端搜索。

## 变更时的测试边界

修改共享领域规则时，至少覆盖权限、状态和并发相关回归；视觉改动另做浏览器布局与键盘验证。

| 改动类型 | 验证重点 |
| --- | --- |
| 小队/投票 | 3人与4人分界、入队7天边界、旧版本、重复提议、改票、离队与最后成员删除 |
| 活动/报名 | 最后名额并发、不限人数、开始时间边界、发起人权限、到场及结束状态 |
| 登录/手机号 | 挑战单次消费、错误次数、过期、停用、注册关闭、换号冲突与会话撤销 |
| 草稿/发布 | 跨账号隔离、版本冲突、同键重试、不同内容复用键、发布后草稿清除 |
| AI 语音邀约 | 线路配置与密钥隔离、追问与修改、地点确认、离开不保存、录音自动发送、明确发布确认 |
| 地图/封面 | 服务错误、缓存失效、坐标系、他人封面引用、非法格式和像素上限 |
| 页面 | 320像素窄屏、大字模式、焦点恢复、实际入口导航、滚动与点击反馈 |

浏览器模拟和测试夹具不能证明真实短信、高德配额、实体手机兼容性或生产负载能力。发布前应按[部署和运维手册](operations.md)分别确认这些条件。

## 页面操作层级

常用信息和操作优先直接放在一级页面或当前工作区，不为单个操作增加中间页面或更多操作菜单。居民端“我的”页面保留简洁入口，在小队页查看提议并表态；运营后台在列表中直接提供常用处理操作。需要完整信息、较长表单或明确确认的操作可以保留详情和确认流程；已有深链接继续可用。新增页面和操作应按同一原则设计。
