---
meta:
  title: 调用居民、运营和外部服务接口
  navLabel: 接口文档
  contentType: Reference
  category: 技术设计
---

# 调用居民、运营和外部服务接口

本页列出老友来当前 HTTP 接口、共享对象、权限、状态条件和外部服务契约，供前后端开发与测试使用。所有路径均以 `/api/v1` 为前缀；页面路由不是 API 路由。

内容计划：通用协议、账号、居民资源、草稿、封面、语音、地图、运营、兼容命令和外部接口。范围以控制器和校验器当前实现为准；暂无自动生成的 OpenAPI 文件，改动接口时需同步本文与共享类型。

## 通用协议与错误

除封面和语音下载外，请求和响应使用 JSON。写请求必须带 `X-Meetpal-Request: 1`；请求含 `Origin` 时，该值必须属于服务器 `APP_ORIGINS`，否则返回 403。

权限缩写：`公开` 不要求会话，`居民` 要求有效居民会话，`管理员` 要求有效运营会话。表中成功状态遵循 NestJS 默认值：GET、PUT、PATCH、DELETE 为 200，POST 为 201；明确标注 200 的动作除外。

| 项目 | 规则 |
| --- | --- |
| 居民会话 | Cookie `meetpal_session`，7天；管理员 Cookie `meetpal_ops`，8小时 |
| Cookie 属性 | `HttpOnly`、`SameSite=Strict`、`Path=/api/v1`，生产启用 `Secure` |
| 资源编号 | 资源接口使用 UUID v4；提议表态允许读取到的历史种子提议编号 |
| 日期和时间 | `YYYY-MM-DD`、`HH:mm`；活动时间按北京时间解释，绝对时刻使用 ISO 8601 |
| 请求体上限 | JSON 解析器上限 `3mb`；单个接口仍有更小字段或图片限制 |
| 缓存 | 默认 `Cache-Control: no-store`；封面和语音下载例外 |
| 分页 | `page≥1`，`pageSize=1…100`，默认1页/20条；`scope=public/mine`，默认 `public` |

统一错误包含结构化错误和兼容消息字段：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "请检查填写的内容，再试一次。",
    "details": { "fields": ["title"] }
  },
  "message": "请检查填写的内容，再试一次。"
}
```

| HTTP状态 | `error.code` | 客户端处理 |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | 修正输入；Zod 错误会给出字段路径 |
| 401 | `UNAUTHENTICATED` | 登录后重试 |
| 403 | `FORBIDDEN` | 不可操作、账号/来源受限；不能用重复提交绕过 |
| 404 | `NOT_FOUND` | 资源不存在或当前身份不可见 |
| 409 | `CONFLICT` | 重新读取状态，处理版本、名额或重复操作冲突 |
| 422 | `IDEMPOTENCY_KEY_REUSED` 或 `UNPROCESSABLE_CONTENT` | 发布键已用于不同内容；新发布须换草稿编号 |
| 429 | `RATE_LIMITED` | 降低请求频率 |
| 503 | `SERVICE_UNAVAILABLE` | 依赖或数据库暂不可用，保留输入并允许重试 |

状态校验失败的具体消息由业务函数返回。未知服务器异常不会返回调用栈，统一为 503。不要通过文案判断错误类型。

## 共享请求与响应对象

接口表使用下列对象名称。可选字段以 `?` 标注；资源响应通常为 `{data: value}`，动作响应通常为 `{result: value}`，不能假设所有接口使用相同封装。

### 地点、周期与计划

发布和更正必须使用地点搜索结果。虽然类型中 `placeLocation` 是可选字段，业务服务仍要求它存在且 `name` 与 `place` 相同。

| 对象 | 字段与校验 |
| --- | --- |
| `Coordinates` | `latitude:number[-90,90]`、`longitude:number[-180,180]` |
| `Region` | `name` 1至80字符、`adcode` 6至12位数字、`level=province/city/district/street` |
| `Venue` | `id` 1至100、`name` 1至120、`address` 最多500、`city` 支持的城市名、`adcode`、经纬度、`coordinateSystem=gcj02/wgs84`；可选 `province/district/township` 最多80 |
| `Cycle` | `kind=daily/weekly/monthly`、`calendar=solar/lunar`、`days:number[]` 最多31项；周0至6，公历月1至31，农历月1至30；非每天至少1天 |
| `TeamPlan` | `title` 1至60，去首尾空白后按汉字计2、其他字符计1，合计至少4、`description` 最多500、`cover?`、`place` 1至120、`placeLocation?`、`time`、`cycle` |
| `cover` | 空字符串或 `/api/v1/covers/{uuid}`；新增引用须属于当前上传者，已使用的原封面可保留 |

### 活动创建对象

`CreateActivityInput` 不包含发起人编号，服务端从会话取值。

| 字段 | 类型与条件 |
| --- | --- |
| `title`、`description` | 必填，分别1至60、1至500字符；标题去首尾空白后按汉字计2、其他字符计1，合计至少4 |
| `cover` | 可选站内封面路径 |
| `recognitionAudio`、`costAudio` | 可选站内语音路径；新增引用须属于当前居民 |
| `accessibility` | 可选数组，最多 5 项：轮椅友好、拐杖友好、视障友好、听障友好、其它残障友好 |
| `date`、`time` | 有效日期与时间，必须晚于服务器当前时刻 |
| `place`、`placeLocation` | 集合点名称与地点对象；名称必须一致 |
| `recognition` | 最多120字符；为空时必须允许电话联系 |
| `contactByPhone` | 可选布尔值，默认关闭；开启要求发起人有手机号 |
| `capacity` | 整数0至99，0表示不限制，其他值不包括发起人 |
| `durationHours` | 可选正数，上限999小时 |
| `effort`、`cost` | 必填，分别1至120字符 |
| `trip` | 可选对象，存在表示出游 |
| `trip.destination`、`destinationLocation` | 目的地名称与地点对象，名称一致 |
| `trip.arrival` | `HH:mm`，不能早于出发时间，当前不表达跨日到达 |
| `trip.recognition` | 最多120字符；开启目的地会合时必须非空 |
| `trip.recognitionAudio` | 可选语音路径，响应保存为 `destinationRecognitionAudio` |
| `trip.allowDestination` | 必填布尔值，表示报名者可否选择目的地会合 |

### 资源响应

读取资源得到的是按身份裁剪的数据，不是数据库完整对象。

| 对象 | 结构 |
| --- | --- |
| 单项 | `{data: Team\|Activity\|PublicUser}` |
| 列表 | `{data: [...], pagination:{page,pageSize,totalItems,totalPages}}` |
| 新建 | `{data:{id}}`，同时返回 `Location` 头 |
| `PublicUser` | `{id,name}`，不含手机号 |
| `Team` | `TeamPlan` 加 `id/art/distance/version/creatorId?/hidden?/memberCount?/members`；`members` 只含本人入队时刻 |
| `Activity` | 创建字段加 `id/art/distance/hostId/status/version/changes/registrations/registrationCount?/hidden?/nearby?`；出游字段在响应中平铺，不再包在 `trip` 内 |
| 报名值 | `{meeting:"origin"\|"destination",attendance:"pending"\|"present"\|"absent"\|"unavailable"}` |
| `Proposal` | `id/teamId/author/before/after/candidates/total/threshold/votes/status/counts?`；`counts` 含 `yes/no/unsure`，`votes` 只含本人 |

## 健康、登录与个人资料

短信挑战和注册票据是不同凭据，不可交换使用。真实验证码由阿里云验证；演示登录仅在开关启用时可用。

| 方法与路径 | 权限 | 请求 | 成功响应/条件 |
| --- | --- | --- | --- |
| `GET /health` | 公开 | 无 | `{status:"ok",database:"up"}`；数据库不可用503 |
| `GET /settings/public` | 公开 | 无 | `{appName,registrationEnabled,demoLoginEnabled,demoAccounts:[{id,name}],aiInvitation:{enabled,transcription,speech}}` |
| `GET /auth/demo-accounts` | 公开 | 无 | 最多2个 `{id,name}`；关闭时空数组 |
| `POST /auth/demo-login` | 公开 | `{id:uuid}` | `{status:"authenticated",id}` 并设Cookie；入口关闭或编号不可用403 |
| `POST /auth/sms/challenges` | 公开 | `{phone}`，大陆11位手机号 | `{challengeId,retryAfter:60,expiresIn:300}` |
| `POST /auth/sms/verify` | 公开 | `{challengeId:uuid,code:6位数字字符串}` | 旧账号 `{status:"authenticated",id}` 并设Cookie；新账号 `{status:"nickname_required",registrationTicket}` |
| `POST /auth/register` | 公开 | `{registrationTicket:64位十六进制,name:1至30字符}` | `{status:"authenticated",id}` 并设Cookie；注册关闭403、号码冲突409 |
| `POST /auth/logout` | 不要求有效会话 | 无 | `{ok:true}`，删除居民会话并清Cookie |
| `GET /users/me` | 居民 | 无 | `{data:{id,name}}` |
| `GET /users/:id` | 公开 | UUID v4 | `{data:{id,name}}`；只返回未停用居民 |
| `GET /me/profile` | 居民 | 无 | `{id,name,phone,avatar,isDemo}` |
| `PATCH /me/profile` | 居民 | `{name,avatar}` | 更新后资料；头像为 `sun/leaf/tea/flower/sea/bird` |
| `POST /me/phone/challenges` | 居民 | `{phone}` | 换号挑战，响应同短信发送；演示账号403、已占用号码409 |
| `POST /me/phone` | 居民 | `{challengeId,code}` | `{ok:true}`；换号成功撤销旧会话并设置当前新会话 |

发送挑战每个手机号至少间隔60秒，滚动24小时最多10次；挑战有效5分钟，最多5次核验尝试。新账号注册票据有效10分钟且只消费一次。换号不改变居民 UUID。

普通请求限流按60秒窗口计算：管理员登录每IP60次、同IP同账号8次；演示登录每IP15次；短信发送每IP6次；短信核验每IP30次；注册每IP10次。IP限流在单进程内，手机号挑战限额在数据库内。

## 快照与发现列表

客户端使用快照一次读取发现结果和个人状态。快照不接受客户端身份编号，身份只能来自会话。

`POST /snapshot` 公开，空对象也可请求。请求字段均可选：

| 字段 | 含义 |
| --- | --- |
| `coordinates` | 已转换到 GCJ-02 的精确坐标 |
| `rawCoordinates` | 浏览器原始 WGS-84 坐标，用于匹配同坐标系地点 |
| `scope` | 行政区链 |
| `approximateCoordinates` | IP定位的近似参考坐标，只做跨城选择参考 |
| `city` | 手动选择的受支持城市 |
| `locatedCity` | 自动定位的受支持城市或“海外” |

成功返回 `Database` 对象，顶层字段包括 `schema=1/identity/now/location/largeText/teams/activities/proposals/notices/feedback/drafts/published/names`，以及可选 `profile/settings/geo/discoveryIds/discoveryCity/availableCities/discoveryFallback`。`attendeePhones` 为报名者编号到脱敏手机号的映射，仅包含当前居民发起的活动中的报名者；无号码不返回对应项，未登录或没有发起活动时为空对象。脱敏格式为 `130****0991`，不返回报名者完整手机号。其中 `drafts` 为空对象，云端草稿由独立接口读取；`geo.mode` 是 `precise/ip/manual/none`。

`discoveryIds` 保留发现排序，`geo.city` 是当前定位或手选城市，`discoveryCity` 是展示邀约所在城市。跨城回退不会覆盖 `geo.city`。返回全部可见资源不等于首页应全部显示。

## 小队接口

列表默认按编号稳定排序；首页排序来自快照发现列表，不来自 `/teams` 集合接口。

| 方法与路径 | 权限 | 请求 | 成功响应/业务条件 |
| --- | --- | --- | --- |
| `GET /teams` | 公开；`scope=mine`需居民 | 分页查询 | `PageResponse<Team>` |
| `GET /teams/:id` | 公开或成员 | UUID v4 | `{data:Team}`；暂停展示时仅成员可见 |
| `POST /teams` | 居民 | `TeamPlan`；头 `Idempotency-Key: UUID v4` | 201 `{data:{id}}`；创建者自动入队 |
| `PUT /teams/:id/membership` | 居民 | `{joined:boolean}` | `{result:null}`；true加入，false离开；最后成员离开删除小队 |
| `PATCH /teams/:id` | 居民成员 | 部分 `TeamPlan` 加必填 `version:正整数`，至少一个计划字段 | `{result:"updated"\|"proposed"}` |
| `PUT /proposals/:id/vote` | 居民成员 | `{choice:"yes"\|"no"\|"unsure"}` | `{result:null}`；未完成时可改票 |

小队不超过3人时更正直接生效；超过3人时要求提议者本次加入满7天，并进入成员表态。超过3人的小队已有待完成提议时不可再提交另一项；人数降到不超过3人后可直接更正，并使旧待完成提议失效。投票资格、固定门槛和失效处理见[详细设计的小队规则](detailed-design.md#小队修改与投票)。

## 活动接口

发起人管理操作不接受请求体中的发起人编号。非发起人只能修改本人报名及提交本人反馈。

| 方法与路径 | 权限 | 请求 | 成功响应/业务条件 |
| --- | --- | --- | --- |
| `GET /activities` | 公开；`scope=mine`需居民 | 分页查询 | `PageResponse<Activity>`；公开列表仅未隐藏且 `open` |
| `GET /activities/:id` | 公开或相关居民 | UUID v4 | `{data:Activity}`；结束/隐藏活动仅发起人和报名者可见 |
| `POST /activities` | 居民 | `CreateActivityInput`；头 `Idempotency-Key: UUID v4` | 201 `{data:{id}}` |
| `PUT /activities/:id/cover` | 发起人 | `{cover}` | `{result:null}`，版本递增；隐藏活动不允许此修改 |
| `GET /activities/:id/contact` | 居民 | 无 | `{phone:string\|null}`；没有查看资格返回null |
| `PUT /activities/:id/registration` | 居民，非发起人 | `{meeting:"origin"\|"destination"}` | `{result:null}`；开始前报名或换会合点 |
| `DELETE /activities/:id/registration` | 居民 | 无 | `{result:null}`；开始前取消本人报名 |
| `PATCH /activities/:id/registration` | 居民 | `{attendance:"unavailable"}` | `{result:null}`；开始后未到场报名者告知来不了 |
| `PUT /activities/:id/attendance/:userId` | 发起人 | `{present:boolean}` | `{result:null}`；活动开始后且未结束 |
| `POST /activities/:id/completion` | 发起人 | `{held:boolean,checked:boolean}` | 200 `{result:null}`；已开始；checked表示已核对名单 |
| `POST /activities/:id/cancellation` | 发起人 | `{reason:1至500字符}` | 200 `{result:null}`；开始前 |
| `POST /activities/:id/schedule-changes` | 发起人 | `{date,time,place,placeLocation?,reason,duration,arrival}` | 200 `{result:null}`；开始前调整未来安排 |
| `POST /activities/:id/feedback` | 发起人或报名者 | `{reason:1至1000字符}` | `{result:8位回执字符串}` |

改期的 `duration` 是最多8字符的小时数字字符串，留空表示不填预计时长；`arrival` 最多5字符，非出游可为空。更换地点必须带同名 `Venue`；保持原地点名称时允许省略并沿用原地点对象。

开启电话联系后，活动未隐藏且仍 `open`、本人已报名且不是 `unavailable`，从开始前1小时起可以读取发起人电话。结束、取消、未举办或发起人停用时不会返回号码。

## 草稿与封面接口

云端草稿按当前账号和槽位隔离，保存时必须带上次读取到的时间戳。图片上传与业务发布分两步完成。

草稿保存按居民账号限流，每分钟最多 60 次，超限返回 429。资源业务写入与兼容命令共用每居民每分钟 120 次的命令限额；这些计数目前位于单个 API 进程内。

| 方法与路径 | 权限 | 请求 | 响应与限制 |
| --- | --- | --- | --- |
| `GET /me/drafts/:slot` | 居民 | 槽位 `activity/team/edit-{uuid}` | `{data:Draft\|null,updatedAt:ISO时刻\|null}` |
| `PUT /me/drafts/:slot` | 居民 | `{data:Draft,updatedAt:ISO时刻\|null}` | `{updatedAt}`；版本不同409，已发布草稿409 |
| `DELETE /me/drafts/:slot?id=...` | 居民 | 查询 `id` 必须UUID，匹配草稿编号才删 | `{ok:true}` |
| `POST /covers` | 居民 | `{image:纯Base64字符串}`，不能带Data URL前缀 | `{cover:"/api/v1/covers/{uuid}"}` |
| `GET /covers/:id` | 公开 | UUID | JPEG字节；`Cache-Control: public, max-age=86400` |

`Draft` 必填字段为 `id/step/kind/title/description/place/time/date/cycle/recognition/capacity/duration/effort/cost/trip/destination/arrival/destinationRecognition/allowDestination`，可选 `cover/placeLocation/contactByPhone/destinationLocation/recognitionAudio/destinationRecognitionAudio/costAudio/accessibility/version`。其中 `capacity` 最多2字符、`step` 为0至20；保存允许标题、地点、时间不完整，发布另做完整校验。

封面上传每居民每分钟20次，原始字节不超过2 MiB，Base64最多2,800,000字符。仅接受单帧 JPEG、PNG、WebP，最多40,000,000像素，服务端归一化为最大1600×1200的JPEG。图片地址公开可读，不能用来存储私人文件。

## AI 语音邀约接口

所有接口遵循通用鉴权与同源请求要求。语音对话、地点搜索、语音识别和合成均要求居民登录；未登录时返回 401。客户端使用既有活动和小队创建接口及草稿 UUID 作为幂等键。

| 方法与路径 | 请求 | 响应 |
| --- | --- | --- |
| POST `/ai/invitation/turn` | `{ intent, text, question, city? }`，intent 为已收集字段；text 为当前居民表达 | `{ patch, clear? }`，结构化新增、修改及明确清除的字段 |
| POST `/ai/invitation/places` | `{ keywords, scope }` | `{ data: Venue[] }`，最多 5 个地图候选 |
| POST `/ai/transcription` | `{ audio, mime }`，Base64 录音，webm/mp4/ogg/wav，不超过 2 MiB | `{ text }` |
| POST `/ai/speech` | `{ text }`，最多 1200 字 | `{ audio, mime }`，MP3 Base64 |
| GET `/me/voice-draft` | 登录居民 | `{ data, updatedAt }` |
| PUT `/me/voice-draft` | `{ data, updatedAt }`，完整语音对话草稿和上次读取版本 | `{ updatedAt }`；版本冲突返回 409 |
| DELETE `/me/voice-draft?id=UUID&updatedAt=时间` | 登录居民、指定草稿 ID；`updatedAt` 可选，提供时检查云端版本 | `{ ok: true }`，仅删除匹配的草稿；版本不一致返回 409 |

意图字段见共享 `InvitationIntent`，包括邀约类型、活动名称、活动介绍、日期、时间、周期、地点关键词、报名人数、费用、体力、碰头方式及出游专属字段。地点由地图服务返回，居民确认具体候选后使用既有 `Venue`。AI 回合本身不写入活动或小队。必要字段由共享校验及后端业务规则判定，模型输出或线路失败时返回 503，客户端保留尚未处理的回答。

当前语音邀约不保存对话草稿，发布时使用新会话编号作为幂等键，并传 `X-Voice-Draft-Version: none`。旧客户端仍可传云端草稿的 `updatedAt`；服务端在发布事务中检查同编号的语音草稿版本。已有相同内容的幂等发布记录仍可重试；其他设备更新了同编号草稿时返回 409。

| 方法与路径 | 权限与用途 |
| --- | --- |
| GET `/ops/ai/settings` | 管理员，返回三条线路的配置、密钥配置状态及各自的 `version` |
| PATCH `/ops/ai/settings` | 管理员，完整更新 chat、transcription、speech；每条包含 enabled、baseUrl、model、voice、可选 apiKey，另传 `versions` 包含上次读取的三条线路版本。版本缺失或变更返回 409 |
| POST `/ops/ai/test` | 管理员，传入 `{ kind: "chat" | "transcription" | "speech", version }`，测试已保存且启用的指定版本线路；版本缺失或测试期间配置变更返回 409 |

线路密钥不出现在读取、公开配置或审计响应中。公开设置包含 `aiInvitation: { enabled, transcription, speech, transcriptionFormat? }`，这些是能力开关而非供应商在线状态。DeepSeek 和火山方舟 Agent Plan 识别线路额外返回 `transcriptionFormat: "wav"`，客户端转换为 WAV 后提交；其他兼容线路保持原格式。

## 地图接口

行政区和地点搜索需要居民登录。定位是公开接口，客户端不接触高德 Key。

| 方法与路径 | 权限 | 请求 | 响应 |
| --- | --- | --- | --- |
| `POST /geo/location` | 公开 | `{coordinates?:Coordinates,ip?:IPv4}`；坐标优先 | GPS返回 `{coordinates,rawCoordinates,locatedCity,scope}`；IP可返回 `{locatedCity,approximateCoordinates,scope}`；无法识别可仅 `{scope:[]}` |
| `GET /geo/districts?parent=100000` | 居民 | `parent` 6至12位行政区编码，默认中国 | `{data:Region[]}` |
| `POST /geo/search` | 居民 | `{keywords:1至80字符,scope:Region[],page?:1至20}` | `{data:Venue[],nextPage:number\|null}` |

每页从高德取10个地点，再按省、区县或街道校验，过滤后可以少于10个。`nextPage` 根据提供方原始页判断；不能因为当前页不足10个就自行停止翻页。空 `scope` 表示不限区域。

每分钟限额分别为定位每IP60次、行政区每IP180次、搜索每居民60次。高德不可用时返回503；非法行政区链返回400。

## 运营接口

运营接口使用独立管理员会话。暂停展示保留记录，暂停账号撤销会话；它们不是物理删除接口。

| 方法与路径 | 权限 | 请求 | 响应 |
| --- | --- | --- | --- |
| `POST /ops/auth/login` | 公开 | `{username,password}`；账号3至64字符，密码8至128字符 | `{id,name}` 并设管理员Cookie |
| `GET /ops/auth/session` | 管理员 | 无 | `{id,name}` |
| `POST /ops/auth/logout` | 不要求有效会话 | 无 | `{ok:true}` |
| `GET /ops/state` | 管理员 | 无 | 全业务状态、`users/feedback/audit/names`；审计最近200条 |
| `POST /ops/actions` | 管理员 | 下表动作联合类型 | `{ok:true}`，写审计 |
| `GET /ops/residents/:id` | 管理员 | 居民UUID | `{user,activities,teams}`，号码默认脱敏 |
| `GET /ops/residents/:id/phone` | 管理员 | 居民UUID | `{phone:string\|null}`，写 `ops.phoneView` 审计 |
| `PATCH /ops/residents/:id/phone` | 管理员 | `{phone,reason:2至200字符,expectedAuthVersion:非负整数}` | `{ok:true}`；每管理员每分钟15次 |
| `GET /ops/settings` | 管理员 | 无 | 配置字段和 `credentialsConfigured/amapConfigured`，不含凭据明文 |
| `PATCH /ops/settings` | 管理员 | 下表完整配置字段 | 更新后的管理员配置，写审计 |

`GET /ops/state` 返回完整业务状态，并以以下字段覆盖或扩展快照。这里的 `feedback` 是数据库行数组，居民快照中的 `feedback` 才是扁平的反馈对象。

| 类型/字段 | HTTP JSON 结构 |
| --- | --- |
| `users: Resident[]` | 每项含 `id:string`、`username:string`、`phoneMasked:string 或 null`、`isDemo:boolean`、`name:string`、`disabled:boolean`、`createdAt:ISO字符串`；用户名如含手机号也会脱敏 |
| `feedback: Ticket[]` | 每项含 `id/userId/activityId:string`、`data:Feedback`、`status:string`、`response:string 或 null`、`createdAt:ISO字符串` |
| `Feedback` | `id/userId/activityId/reason/at:string`，可选 `status:pending 或 resolved`、`response:string` |
| `audit: Audit[]` | 每项含 `id/actorId/action/targetId:string`、`detail:JSON对象`、`createdAt:ISO字符串`，按创建时间倒序，最多 200 条 |
| `names` | `Record<string,string>`，编号到显示名的映射，包含管理员 |

处理反馈时使用 `ticket.data.reason` 读取原反馈，使用行级 `ticket.status` 和 `ticket.response` 读取最新处理结果。HTTP 可能返回 `response:null`，前端不能假定总是字符串。

`POST /ops/actions` 支持三个动作：

| `action` | 其他字段 | 结果 |
| --- | --- | --- |
| `visibility` | `kind:team/activity,id,hidden:boolean,reason:1至500字符` | 暂停/恢复内容并通知相关成员或报名者 |
| `userStatus` | `id,disabled:boolean,reason:1至500字符` | 仅管理居民；停用时删除全部会话 |
| `resolveFeedback` | `id,response:1至1000字符` | 将待处理反馈设为resolved并通知提交者；已处理返回400 |

系统配置 PATCH 虽使用 PATCH 方法，仍要求下列非可选字段全部提交：

| 字段 | 校验及含义 |
| --- | --- |
| `appName` | 1至8字符 |
| `registrationEnabled/demoLoginEnabled/smsEnabled` | 三个必填布尔值 |
| `signName` | 1至50字符 |
| `loginTemplate/bindTemplate` | 当前固定为 `100001/100002` |
| `accessKeyId?`、`accessKeySecret?` | 最多128/256字符；更新时须同时非空，省略或留空保留旧值 |
| `amapKey?` | 最多128字符；非空更新，省略或留空保留旧值 |

`/ops/residents/:id` 的 `user` 含 `id/name/phoneMasked/isDemo/disabled/createdAt/authVersion`；活动含角色、状态和本人到场值；小队含加入时间、周期文本和下次日期。换号要求版本一致，拒绝演示账号或已占用号码；成功后更新用户名和手机号、递增版本、撤销全部会话并作废关联短信挑战。

## 兼容命令接口与内部调用

`POST /commands` 是现有客户端兼容入口，要求居民会话，每居民每分钟120次，返回 `{result}`。资源接口也映射到同一命令层，不能在两条路径实现不同的业务规则。

| `action` | `args` 按顺序 |
| --- | --- |
| `publish` | `[Draft]`，幂等键来自Draft.id |
| `joinTeam` | `[teamId,joined]` |
| `editTeam` | `[teamId,TeamPlan,version]` |
| `vote` | `[proposalId,yes/no/unsure]` |
| `updateActivityCover` | `[activityId,cover]` |
| `register` | `[activityId,origin/destination]` |
| `cancelRegistration`、`cannotAttend` | `[activityId]` |
| `markAttendance` | `[activityId,userId,present]` |
| `finishActivity` | `[activityId,held,checked]` |
| `cancelActivity` | `[activityId,reason]` |
| `reschedule` | `[activityId,date,time,place,reason,duration,arrival,placeLocation?]` |
| `feedback` | `[activityId,reason]` |
| `readNotices` | `[noticeIds]`，每次最多 100 个编号；只标记当前居民自己的通知，写入 `readAt` |

内部接口分为以下边界：

| 接口 | 输入/输出 | 约束 |
| --- | --- | --- |
| `ApplicationService.command` | 身份+动作 → `{result}` | 事务内重查账号、验证地点与封面、调用领域函数、持久化和审计 |
| `readState` / `writeState` | Prisma客户端 → Database；前后状态 → 数据库差异 | 只能由服务端使用，不接受浏览器状态直写 |
| `locked` | 事务函数 → 函数结果 | 锁定MutationLock编号1，等待10秒、超时15秒 |
| 共享领域函数 | `Database` 与动作参数 → 结果，原地修改状态 | 无HTTP或数据库依赖，抛 `DomainError` 或校验错误 |
| 移动端 `request` | 路径、请求体、选项 → JSON | 同源Cookie和请求头，错误映射到界面 |
| 后台 `api` | 相对 `/ops` 路径、请求体、方法 → JSON | 15秒请求超时，保留HTTP状态用于登录恢复 |

## 外部服务接口

短信、高德、地区识别与已启用的 AI 线路由 API 调用；出口地址查询由居民浏览器调用。第三方凭据不返回前端。

| 服务 | 调用与参数 | 输出和失败处理 |
| --- | --- | --- |
| 阿里云号码认证 | `SendSmsVerifyCode`：手机号、国家86、方案名、挑战ID、签名、模板；6位数字、有效300秒、间隔60秒、不返回验证码 | `code=OK` 且 `success=true` 才视为发送成功 |
| 阿里云核验 | `CheckSmsVerifyCode`：手机号、方案名、挑战ID、验证码 | 同时满足OK、success与 `verifyResult=PASS` 才通过；超时挑战失效，不重用 |
| 高德坐标转换 | `/v3/assistant/coordinate/convert`，`locations` 与 `coordsys=gps` | GCJ-02经纬度 |
| 高德逆地理编码 | `/v3/geocode/regeo`，`location`、`extensions=base` | 行政区与格式化地址，缓存1小时 |
| 高德IP | `/v3/ip`，明确传入公网IPv4 | 城市、矩形中心近似坐标，缓存10分钟；不会省略IP而定位服务器 |
| 高德行政区 | `/v3/config/district`，父编码、子级1 | 子区域列表，缓存24小时 |
| 高德地点搜索 | `/v3/place/text`，关键词、区域、每页10条、页码 | 地点与坐标，缓存60秒；街道范围另做逆地理编码核对 |
| AI 对话理解 | 配置地址下的 `chat/completions`，发送当前字段、问题和居民本轮回答 | 解析并校验 JSON 字段补丁 |
| AI 语音识别 | 配置地址下的 `audio/transcriptions`，发送录音及模型名 | 返回识别文字 |
| AI 语音合成 | 配置地址下的 `audio/speech`，发送播报文字、模型和音色 | 返回 MP3 音频 |
| 浏览器出口查询 | `GET https://api.ipify.org?format=json`，不带 Cookie 或 Referer | 返回 `{ip:string}`，只接受 IPv4，超时 4 秒；仅在本站来源定位不可用时尝试，再向 `/geo/location` 提交该地址 |
| 海外IP补充 | `https://ipwho.is/{ip}?lang=zh-CN` | 港澳台/海外地区分类及近似坐标；大陆IPv6不据此宣称精确城市，失败返回空scope |

短信SDK连接超时3秒、读取超时5秒，不自动重试。高德单次请求超时5秒，同Key同路径按550毫秒排队；超过8秒待排队量返回服务繁忙；限流错误码10014、10020、10021等待1.1秒后重试一次。海外IP补充超时3.5秒。

出口查询失败时保留已有的未定位结果；若先前本站定位请求也失败，则返回该错误，由界面提示重试或手动选城，不使用服务器出口地址冒充居民位置。

第三方开通要求、域名与凭据配置见[部署和运维手册](operations.md)。上述参数描述代码当前用法，不能替代提供方对套餐、授权和配额的实际要求。

## 请求示例与重试约定

下面的浏览器调用示例用于已经登录的同源页面。`teamId` 和 `version` 来自刚读取的小队，函数返回 `updated` 或 `proposed`；示例不包含真实账号和凭据。

```typescript
async function correctTitle(teamId: string, version: number) {
  const response = await fetch(`/api/v1/teams/${teamId}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-Meetpal-Request": "1"
    },
    body: JSON.stringify({ title: "公园散步小队", version })
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error.message);
  return body.result;
}
```

新建资源前生成一个 UUID v4 作为草稿编号，并在重试时保留该编号。资源发布接口放入 `Idempotency-Key`，命令发布放入 `Draft.id`；有效载荷不变才可复用。响应丢失时可重试同一发布，不能立即生成新编号，否则会创建另一份邀约。

发布后重新拉取快照；拉取失败不代表发布失败。对报名、结束等状态动作也应先重新读取结果，再决定是否重试，避免让成功操作被网络错误文案掩盖。

活动按北京时间次日零点自动结束，居民界面不再调用手动结束接口；旧接口保留兼容。后台任务在启动时补处理过期活动，保持已取消、未举办及到场记录不变。

## 活动语音说明

登录居民上传录音后，再把返回路径写入活动或草稿。播放地址公开，不能用于私密文件。

- `POST /voices`：字段为 `audio`（纯 Base64）、`mime`（audio/webm、audio/mp4 或 audio/ogg）、`seconds`（大于 0，不超过 60）；返回 `{voice}`，字节上限 2 MiB，每居民每分钟 30 次
- `GET /voices/:id`：返回录音字节；支持 `bytes=start-end` 范围请求，成功为 206，越界为 416；缓存一天
- 活动及草稿增加可选 `recognitionAudio`、`costAudio`、`messageAudio`、`accessibility`；目的地输入的 `trip.recognitionAudio` 对应活动的 `destinationRecognitionAudio`。`messageAudio` 是发起人给大家的公开留言。发布时校验录音属于当前用户。
- 录音采用按住开始、松手完成，前端到 60 秒自动停止；麦克风要求浏览器支持且处于安全上下文（HTTPS 或 localhost）。
