# API 与后台实现 · 2026-12-05

这是本次实际接入的接口和运行边界。用户、小队、活动均采用不可变 UUID；客户端写入已改为资源接口，详情 URL 引用相同编号。完整的路径、分页、请求响应、错误与幂等约定见 [资源接口契约](api-resource-contract.md)。短信登录、多级员工权限和外部通知仍属后续规格。

## 登录与状态

| 方法与路径（前缀 `/api/v1`） | 用途 |
| --- | --- |
| GET `/health` | API / 数据库健康检查 |
| POST `/auth/register` | `{username,password,name}` 注册居民 |
| POST `/auth/login` | `{username,password}` 居民登录 |
| POST `/auth/logout` | 撤销当前居民会话 |
| POST `/snapshot` | `{coordinates?:{latitude,longitude},city?:string,locatedCity?:string}` 获取当前权限下的数据视图 |
| POST `/commands` | `{action,args}` 旧命令入口，兼容保留；新客户端使用资源接口 |
| POST `/ops/auth/login` | 管理员登录 |
| GET `/ops/auth/session` | 管理员会话 |
| POST `/ops/auth/logout` | 管理员退出 |
| GET `/ops/state` | 后台数据、名单、反馈和最近200条审计 |
| POST `/ops/actions` | 后台治理与地点维护 |

写入接口要求 `X-Meetpal-Request: 1`，带 Origin 时须命中 `APP_ORIGINS`。居民与管理员使用不同 Cookie；Cookie 为 HttpOnly / SameSite=Strict，生产环境增加 Secure。数据库只存会话令牌的 SHA-256 和带盐 scrypt 密码散列。登录有 IP 与账号速率限制；账号暂停会撤销会话。

公开数据没有成员身份清单、其他居民的报名信息或私有通知。本人可查看自己的报名；发起人可查看本场完整名单；管理员须使用独立会话。`snapshot` 不接受客户端身份或时钟。

## 业务命令

`joinTeam(id,join)`、`editTeam(id,plan,version)`、`vote(id,choice)`、`publish(draft)`、`register(id,meeting)`、`cancelRegistration(id)`、`cannotAttend(id)`、`markAttendance(id,user,present)`、`finishActivity(id,held,checked)`、`cancelActivity(id,reason)`、`reschedule(id,date,time,place,reason,duration,arrival)`、`feedback(id,reason)`。

参数形状和长度由 `apps/api/src/validation.ts` 验证，只允许白名单命令；服务端从会话获取操作者。日历、七天资格、表决门槛、名额和状态机共用 `packages/domain`。活动开始后的结束必须由发起人确认，不根据预计时长自动推断。

小队、活动、提议等分别存表；成员关系、报名、会话、通知、反馈、发布幂等键和审计独立保存。资料主体使用 JSON 字段承载版本化内容。写事务先锁定 MySQL `MutationLock` 行，跨 API 进程顺序执行规则判断、状态保存和审计。读取采用一致性快照。当前为小规模 MVP 的全局写锁；资源列表已有分页，但聚合视图与底层查询仍加载完整状态，扩容时需按小队/活动拆分锁和数据库查询。

同一发布草稿 ID 和有效载荷重试返回同一对象；复用 ID 却更换载荷返回 422；相同作者的相同待处理提议不重复创建。注册唯一键与事务防止并发抢最后一席。并发投票先达到门槛即冻结结果；有冲突的待处理提议失效。<=3人直接修改；4人一票；15人五票。提议保留提交时成员集合与人数，实际投票再次判断入队满七天。

## 后台

Ant Design 6.7.2，登录界面与工作台分包。包含工作台、活动、小队、提议、反馈、账号、地点和审计八个入口。暂停展示保留既有成员/参与者记录；反馈回复与站内消息在同一事务内保存。账号权限目前为居民 / 系统管理员；未实现区域员工、多级审批和 MFA。

管理员初始化读取根目录 `.env` 的 `ADMIN_USERNAME` 与 `ADMIN_PASSWORD`。重新运行 `pnpm seed` 可同步配置更改，撤销旧会话；不会重置居民密码或清除业务操作。居民种子密码随机生成，保存在忽略版本控制的 `.seed-accounts.json`。

## 地点与定位

`/snapshot` 额外接受 `approximateCoordinates?: {latitude,longitude}`，表示IP服务给出的粗略位置，与GPS的 `coordinates` 分开；仅用于同城无邀约时计算推荐顺序，不改变 `ip` 模式，不展示精确距离，不写入用户资料。返回 `availableCities`，由未隐藏的小队及状态为 `open` 的活动关联的集合点/目的地城市汇总，不从空地点目录或固定港澳台选项生成。新活动/小队出现后，下一次快照即可更新选城列表。

已定位城市没有公开邀约时返回其他地区最近的最多30个邀约，`discoveryFallback: "nearest"`；没有任何可用坐标时按时间推荐，标记 `"time"`，客户端明确说明不能确定远近。同城有邀约时GPS按距离排列、IP按时间排列。选城请求成功后才更新内存定位与持久化城市；失败只在弹窗内显示，并保留上次成功位置。

创建时从后台公共地点目录选择地点，避免用任意文字推测距离。精确坐标只用于本次发现，不写入用户表或日志；范围为最近端点30公里，使用球面距离排序。出游按最近端点显示「附近出发」或「附近活动」。

客户端每次打开优先请求高精度 GPS。授权成功后，用浏览器刚取得的坐标直接调用 [BigDataCloud 城市解析](https://github.com/bigdatacloudapi/js-reverse-geocode-client)，再将 `coordinates` 和 `locatedCity` 一起交给 `/snapshot`。`locatedCity` 是经格式校验的展示与发现提示，不作为权限依据，也不写入用户资料；有坐标时仍为 `precise`，按距离排序。城市解析失败时保留精确坐标，已有公共地点目录可补充附近城市。

拒绝 GPS、GPS 超时或设备不支持时，浏览器直接通过 [IPWhois](https://ipwhois.io/documentation) 查询自身出口 IP 的城市；请求失败时使用 BigDataCloud 官方客户端支持的无坐标 IP 回退。只发送 `locatedCity`，绝不将 IP 推测的坐标当作 GPS。这样 `127.0.0.1` 开发访问也能自动获得城市，且不会将后端服务器的出口位置误作用户位置。有城市但无坐标时为 `ip`，不显示距离，按活动时间排序。两种 IP 服务均失败且后端也无法确定城市时，入口显示“定位失败”，可重试或手动选城；手动选择 `city` 仍标记为 `manual`。

第三方请求仅在自动定位或用户点击“定位附近”时发起，不随30秒数据刷新重复调用；浏览器请求不携带本站凭据，单次超时4秒，GPS 超时7秒。GPS 城市解析遵循 [BigDataCloud 客户端使用规则](https://www.bigdatacloud.com/docs/article/fair-use-policy-for-free-client-side-reverse-geocoding-api)：由取得用户授权的设备直接请求，使用当次坐标；自动测试拦截服务响应，不向真实服务发送模拟坐标。IP 结果反映网络出口城市，使用 VPN/代理时可能与物理位置不同。

未提供 `locatedCity` 的兼容调用仍可由后端按连接 IP 查询城市，默认不信任客户端转发头；不会用服务器出口 IP 替代回环地址。开发环境默认使用 IPWhois，生产可配置 `GEOIP_URL_TEMPLATE` 为获授权的 HTTPS 服务，返回 `{success?:boolean,city:string}`。后端缓存仅存散列 IP 与城市，超时2.5秒。

城市范围在 `@meetpal/domain` 统一维护，名称快照来自 Vant area-data（来源与MIT许可见 `packages/domain/THIRD_PARTY_NOTICES.md`）。客户端与后端首先识别定位服务的 `countryCode` / `country_code`：`CN` 对照大陆地址库，`HK/MO/TW` 分别显示“香港/澳门/台湾”，其他明确地区显示“海外”；大陆名称解析不出时保留未知状态，不误标海外。自定义IP服务应同时返回 `country_code` 和可选 `region`。手动选城、公共地点录入只接受支持的地址库名称，`locatedCity` 额外允许“海外”；这些展示值均不作为权限依据。

若部署在回环反向代理后，可设置 `TRUST_PROXY=loopback`；代理必须覆盖转发头并阻断直连。配置 `APP_ORIGINS` 为真实客户端与后台 origin，生产使用 HTTPS。商业 IP 服务凭据、短信、外部推送和公网部署不属于本次已验证内容。

本地开发客户端监听所有接口的4311端口。未显式设置 `APP_ORIGINS` 且非生产时，允许列表加入本机网络接口的私有IPv4、HTTP、4311组合，方便手机经客户端代理调用API；不接受其他机器IP或任意Origin。生产来源规则保持显式配置。

## 验证

共享规则测试覆盖公历/农历边界、七天边界、3/4/15人表决、冲突、名额、参加状态和记录排序。API 集成检查使用真实 MySQL、真实 HTTP 会话和并发请求，并清理自己创建的验证对象。浏览器检查覆盖真实登录、日期卡、多页草稿、记录、后台各页、320/393/768px布局。结果以脚本输出和 `apps/mobile-web/artifacts/` 为准；实体手机与老人独立试用未包含在本次自动验证中。
