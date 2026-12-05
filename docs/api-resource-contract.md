# 资源接口契约

本文件约定 `/api/v1` 的资源接口；与当前客户端和 API 同步实现。已有 `/snapshot` 是客户端首屏聚合读取接口，`/commands` 暂留作旧客户端兼容入口，新客户端写入使用下列资源接口。

`POST /snapshot` 的 `geo.city` 保留用户所在/主动选择城市，`discoveryCity` 为列表所属城市。本地没有可展示邀约时，从 GPS 或 IP 参考坐标选取最近邀约地点所属的一个城市，`discoveryIds` 仅包含该城市列表；无法确定参考坐标时不猜测最近城市。GPS 本地默认时间排序、跨城默认距离排序，客户端可在两种排序间切换；IP/手动选城仅时间排序。时间排序为未来开始时间升序，然后已开始时间降序，最终以编号破除平局。已加入小队不进入发现列表，但继续保留在账号数据中。

## 编号

用户、小队、活动均采用服务器生成的 UUID v4，创建后永久不变。名称、账号、插画类型与编号独立；更名不改变地址。客户端详情地址为 `/teams/{teamId}`、`/activities/{activityId}`，记录与管理地址也引用同一个 activityId。编号不是授权凭据，每次写入仍校验会话、角色与资源权限。

旧种子名称编号迁移为源码中固定的 UUID；迁移同时更新外键、JSON 引用、通知地址、发布凭据和审计记录，保留密码、会话、成员加入时间及所有业务修改。重复迁移不产生新编号。旧名称详情地址不再作为有效资源地址。

## 读取

| 方法与地址                   | 结果及权限                                                |
| ---------------------------- | --------------------------------------------------------- |
| GET /users/me                | 当前居民的编号和称呼；需要登录                            |
| GET /users/{userId}          | 公开称呼与编号，不含账号、密码、成员关系                  |
| GET /teams                   | 公开小队；`scope=mine` 仅自己的小队（需登录）             |
| GET /teams/{teamId}          | 可见小队详情；成员关系只返回自己的                        |
| GET /activities              | 公开活动；`scope=mine` 返回自己的发起与参加记录（需登录） |
| GET /activities/{activityId} | 可见活动；完整报名表仅发起者可见                          |

列表接受 `page`（默认1）、`pageSize`（默认20，最大100），返回 `{ data, pagination: { page, pageSize, totalItems, totalPages } }`；默认按编号升序，`scope=mine` 的活动按时间距现在由近到远。附近排序和定位隐私仍由聚合接口处理，不把精确坐标放到 URL。单项读取返回 `{ data }`。不存在或无权查看的资源统一返回 404。

## 写入

日期和时间按 `Asia/Shanghai` 解释，格式分别为 `YYYY-MM-DD`、`HH:mm`。活动没有结束时间字段；可选 `durationHours` 单位为小时。

| 方法与地址                                       | 请求体                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------- |
| POST /teams                                      | CreateTeamInput；必需 Idempotency-Key                                       |
| POST /activities                                 | CreateActivityInput；必需 Idempotency-Key                                   |
| PUT /teams/{teamId}/membership                   | `{ joined: boolean }`                                                       |
| PATCH /teams/{teamId}                            | `{ version, ...需要修改的 TeamPlan 字段 }`；仍按一周资格及投票规则执行      |
| PUT /proposals/{proposalId}/vote                 | `{ choice: 'yes' \| 'no' \| 'unsure' }`                                     |
| PUT /activities/{activityId}/registration        | `{ meeting }`                                                               |
| DELETE /activities/{activityId}/registration     | 无请求体                                                                    |
| PATCH /activities/{activityId}/registration      | `{ attendance: 'unavailable' }`                                             |
| PUT /activities/{activityId}/attendance/{userId} | `{ present: boolean }`；仅发起者                                            |
| POST /activities/{activityId}/completion         | `{ held, checked }`；仅发起者                                               |
| POST /activities/{activityId}/cancellation       | `{ reason }`；仅发起者                                                      |
| POST /activities/{activityId}/schedule-changes   | `{ date, time, place, placeLocation, reason, duration, arrival }`；仅发起者 |
| POST /activities/{activityId}/feedback           | `{ reason }`；仅发起者或参与者                                              |

创建返回 201、`Location: /api/v1/{资源}/{编号}` 及 `{ data: { id } }`。其他写入返回 `{ result }`。所有输入在 HTTP 边界校验，客户端不得指定资源编号、发起者、成员表或投票结果。输入输出类型见 `packages/domain/src/api.ts`，运行时 schema 见 `apps/api/src/resource-validation.ts`。

同一次创建意图的 Idempotency-Key 为客户端生成一次并保存在草稿中的 UUID。数据库唯一键与事务锁保证并发重试只产生一个资源；事务完成后重放原编号；同一 key 配合不同有效载荷返回 422 `IDEMPOTENCY_KEY_REUSED`。等待锁超时可重试；凭据随资源长期保留、不按日过期。旧无请求摘要凭据重试返回 409，防止把不同请求静默视为成功。其他写操作保留现有业务重复调用检查，不承诺响应重放；客户端遇到超时应先刷新状态，不自动重发。

## 错误与兼容

错误统一为 `{ error: { code, message, details? }, message }`。顶层 message 暂供旧客户端使用；新客户端读取 error。400 输入格式错误、401 未登录、403 无权限、404 不存在或不可见、409 版本/业务冲突、422 幂等键载荷冲突、429 频率限制、503 暂时不可用。错误不回传密码、SQL、栈或内部路径。

现有小写枚举保持兼容，不为格式偏好强制改值。暂保留的聚合/兼容接口和后台接口仍采用相同认证、防跨站、边界校验与错误格式。

## 地图、草稿与联系电话

| 方法与地址                            | 请求或结果及权限                                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| POST /geo/location                    | `{coordinates?:{latitude,longitude},ip?:IPv4}`；优先 GPS，返回解析城市、行政区范围及坐标；无需登录，有频率限制 |
| GET /geo/districts?parent=100000      | 下级行政区 `{data:Region[]}`；需要居民登录                                                                     |
| POST /geo/search                      | `{keywords,scope:Region[],page?:number}`；返回 `{data:Venue[],nextPage:number \| null}`；需要居民登录          |
| GET /me/drafts/{slot}                 | `{data:Draft \| null,updatedAt:string \| null}`；仅本人，禁止缓存                                              |
| PUT /me/drafts/{slot}                 | `{data:Draft,updatedAt:string \| null}`；成功返回新版本时间；草稿允许未填完，版本冲突返回 409                  |
| DELETE /me/drafts/{slot}?id={draftId} | 仅删除本人槽位中编号匹配的草稿，返回 `{ok:true}`                                                               |
| GET /activities/{activityId}/contact  | `{phone:string \| null}`；已登录且已报名者在活动开始前一小时起可以读取，响应禁止缓存                           |

`Region` 含 `name/adcode/level`；按高德实际父子关系校验范围，最多四级。`Venue` 含 `id/name/address/city/adcode/latitude/longitude/coordinateSystem`，可含 `province/district/township`。创建资源、修改地点必须有与名称对应的 `placeLocation`，出游另有 `destinationLocation`（创建活动请求中位于 `trip.destinationLocation`）。

草稿槽位为 `activity`、`team` 或 `edit-{teamId}`。活动支持 `contactByPhone`；发起者未绑定手机号时不能开启。隐藏、结束、取消、未同意电话联系、未报名或已告知不能到场时，不提供联系电话。公开资源只返回选项状态，不含手机号。完整行为与验证边界见[地图与邀约表单](amap-and-invitations.md)。
