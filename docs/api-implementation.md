# API 与后台实现 · 2026-12-05

这是本次实际接入的接口和运行边界。用户、小队、活动均采用不可变 UUID；客户端写入已改为资源接口，详情 URL 引用相同编号。完整的路径、分页、请求响应、错误与幂等约定见 [资源接口契约](api-resource-contract.md)。短信登录与系统配置见[短信认证说明](sms-auth.md)；多级员工权限和外部通知仍属后续规格。

## 登录与状态

| 方法与路径（前缀 `/api/v1`）                    | 用途                                                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| GET `/health`                                   | API / 数据库健康检查                                                                            |
| POST `/auth/register`                           | `{registrationTicket,name}` 完成已验证手机号的注册                                              |
| POST `/auth/sms/challenges`、`/auth/sms/verify` | 发送、核验手机号验证码，登录或返回注册票据                                                      |
| POST `/auth/logout`                             | 撤销当前居民会话                                                                                |
| POST `/snapshot`                                | `{coordinates?:{latitude,longitude},city?:string,locatedCity?:string}` 获取当前权限下的数据视图 |
| POST `/commands`                                | `{action,args}` 旧命令入口，兼容保留；新客户端使用资源接口                                      |
| POST `/ops/auth/login`                          | 管理员登录                                                                                      |
| GET `/ops/auth/session`                         | 管理员会话                                                                                      |
| POST `/ops/auth/logout`                         | 管理员退出                                                                                      |
| GET `/ops/state`                                | 后台数据、名单、反馈和最近200条审计                                                             |
| POST `/ops/actions`                             | 后台治理                                                                                        |

写入接口要求 `X-Meetpal-Request: 1`，带 Origin 时须命中 `APP_ORIGINS`。居民与管理员使用不同 Cookie；Cookie 为 HttpOnly / SameSite=Strict，生产环境增加 Secure。数据库只存会话令牌的 SHA-256 和带盐 scrypt 密码散列。登录有 IP 与账号速率限制；账号暂停会撤销会话。

公开数据没有成员身份清单、其他居民的报名信息或私有通知。本人可查看自己的报名；发起人可查看本场完整名单；管理员须使用独立会话。`snapshot` 不接受客户端身份或时钟。

## 业务命令

`joinTeam(id,join)`、`editTeam(id,plan,version)`、`vote(id,choice)`、`publish(draft)`、`register(id,meeting)`、`cancelRegistration(id)`、`cannotAttend(id)`、`markAttendance(id,user,present)`、`finishActivity(id,held,checked)`、`cancelActivity(id,reason)`、`reschedule(id,date,time,place,reason,duration,arrival,placeLocation)`、`feedback(id,reason)`。

参数形状和长度由 `apps/api/src/validation.ts` 验证，只允许白名单命令；服务端从会话获取操作者。日历、七天资格、表决门槛、名额和状态机共用 `packages/domain`。活动开始后的结束必须由发起人确认，不根据预计时长自动推断。

小队、活动、提议等分别存表；成员关系、报名、会话、通知、反馈、发布幂等键和审计独立保存。资料主体使用 JSON 字段承载版本化内容。写事务先锁定 MySQL `MutationLock` 行，跨 API 进程顺序执行规则判断、状态保存和审计。读取采用一致性快照。当前为小规模 MVP 的全局写锁；资源列表已有分页，但聚合视图与底层查询仍加载完整状态，扩容时需按小队/活动拆分锁和数据库查询。

同一发布草稿 ID 和有效载荷重试返回同一对象；复用 ID 却更换载荷返回 422；相同作者的相同待处理提议不重复创建。注册唯一键与事务防止并发抢最后一席。并发投票先达到门槛即冻结结果；有冲突的待处理提议失效。<=3人直接修改；4人一票；15人五票。提议保留提交时成员集合与人数，实际投票再次判断入队满七天。

## 后台

Ant Design 6.7.2，登录界面与工作台分包。包含工作台、活动、小队、提议、反馈、账号、审计和系统配置八个入口。暂停展示保留既有成员/参与者记录；反馈回复与站内消息在同一事务内保存。账号权限目前为居民 / 系统管理员；未实现区域员工、多级审批和 MFA。

管理员初始化读取根目录 `.env` 的 `ADMIN_USERNAME` 与 `ADMIN_PASSWORD`。重新运行 `pnpm seed` 可同步配置更改，撤销旧会话；不会清除居民业务操作。居民种子不再生成密码；登录页提供两个专用演示账号。

## 地点与定位

`/snapshot` 额外接受 `approximateCoordinates?: {latitude,longitude}`，表示IP服务给出的粗略位置，与GPS的 `coordinates` 分开；仅用于同城无邀约时计算推荐顺序，不改变 `ip` 模式，不展示精确距离，不写入用户资料。返回 `availableCities`，由未隐藏的小队及状态为 `open` 的活动关联的集合点/目的地城市汇总，不从空地点目录或固定港澳台选项生成。新活动/小队出现后，下一次快照即可更新选城列表。

已定位城市没有公开邀约时，选择最近的一个有邀约城市，`discoveryFallback: "nearest"`；没有任何可用坐标时不推断最近城市，由用户手动选城。GPS 同城默认按即将发生排序，跨城默认按离我最近排序，允许切换；IP 和手动选城始终按即将发生排序。客户端排除已加入的小队后每页显示 20 张卡片。推荐城市不会覆盖顶部用户定位；选城请求成功后才更新内存定位与持久化城市，失败保留上次成功位置。

创建和修改地点时使用高德 POI 搜索，保存地址与坐标快照。旧公共地点目录已经迁移并移除。客户端将 GPS 交给 `/geo/location` 做高德坐标转换及逆地理编码；拒绝 GPS 时优先解析本站观察到的访客公网地址，失败后查询浏览器出口 IP，大陆 IPv4 交给高德解析城市。港澳台/海外 IP 使用补充服务。地区仅展示大陆市名、香港、澳门、台湾或“海外”，无法识别时保持未知。

高德 Key 在后台“系统配置”加密保存，不回传浏览器。位置解析、行政区切换、乡镇筛选、云端草稿和电话权限详见[地图与邀约表单](amap-and-invitations.md)。GPS 与 IP 坐标不写入用户资料或日志，不用于授权。IP 结果反映出口位置，VPN/代理可能影响城市识别。

若部署在回环反向代理后，可设置 `TRUST_PROXY=loopback`；代理必须覆盖转发头并阻断直连。配置 `APP_ORIGINS` 为真实客户端与后台 origin，生产使用 HTTPS。

本地开发客户端监听所有接口的4311端口。未显式设置 `APP_ORIGINS` 且非生产时，允许列表加入本机网络接口的私有IPv4、HTTP、4311组合，方便手机经客户端代理调用API；不接受其他机器IP或任意Origin。生产来源规则保持显式配置。

## 验证

共享规则测试覆盖公历/农历边界、七天边界、3/4/15人表决、冲突、名额、参加状态和记录排序。API 集成检查使用真实 MySQL、真实 HTTP 会话和并发请求，并清理自己创建的验证对象。浏览器检查覆盖真实登录、日期卡、多页草稿、记录、后台各页、320/393/768px布局。结果以脚本输出和 `apps/mobile-web/artifacts/` 为准；实体手机与老人独立试用未包含在本次自动验证中。
