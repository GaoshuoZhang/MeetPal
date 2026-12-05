<p><img src="public/images/logo.svg" width="48" alt="老友来 Logo" /></p>

# 老友来移动客户端

基于 React 19、React Router 7 和 Vite 的移动 Web 应用。活动页采用日期索引卡片，提供普通字号和大字模式，连接真实 API 与数据库。

## 启动与手机访问

先按[根目录 README](../../README.md#快速开始)安装依赖并完成 `pnpm run setup`，再在仓库根目录运行 `pnpm dev`。客户端地址为 http://127.0.0.1:4311，需同时运行 API 和 MySQL。

开发服务监听 `0.0.0.0:4311`。手机连接同一局域网后，访问 `http://<电脑局域网IPv4>:4311/`；电脑地址可用 `ipconfig` 查看，Windows 需允许 Node.js 入站连接。客户端通过同源 `/api` 代理调用回环地址上的 API，手机无需直接连接 4310 端口。

> [!NOTE]
> 普通局域网 HTTP 不是安全上下文，手机浏览器通常不提供 GPS。此时使用 IP 城市定位；验证手机 GPS 需要受信任的 HTTPS 地址。

## 页面

以下 `:id` 均为资源 UUID，不是名称或英文别名。

| 地址                             | 功能                                                         |
| -------------------------------- | ------------------------------------------------------------ |
| `/`                              | 当地邀约或较近城市的推荐                                     |
| `/teams/:id`                     | 计划、后续日期、加入/离开及编辑资格                          |
| `/teams/:id/edit`                | 分步提议修改和前后对照                                       |
| `/activities/:id`                | 报名、取消报名、出游会合点选择                               |
| `/start`                         | 单次活动与长期小队入口                                       |
| `/start/team`、`/start/activity` | 独立引导、分步填写、高德选址、云端草稿和可点击更正的发布预览 |
| `/me/profile`                    | 修改昵称、选择头像、验证新手机号后改绑                       |
| `/me`                            | 登录/注册、个人入口及退出登录                                |
| `/me/teams`                      | 所有已加入小队及提议表态                                     |
| `/me/records`、`/me/records/:id` | 发起与参与的合并记录、本人快照及结果                         |
| `/manage/activities/:id`         | 发起人名单、改期/取消、点名和结束                            |
| `/me/notices`                    | 安排变更、反馈回执和运营回复                                 |

## 数据与定位

客户端优先申请 GPS，由后端通过高德转换坐标并解析地址；GPS 不可用时，先解析请求来源 IP，失败后再由浏览器取得出口 IPv4 查询。大陆 IP 通过高德解析，港澳台与海外 IP 使用补充服务。中国大陆名称按地址库归一化，香港、澳门、台湾分别显示对应名称，其他地区显示“海外”。IP 位置反映网络出口，可能受 VPN 或代理影响。

同城有邀约时，默认按“即将发生”排序；同城没有邀约时，选择离用户最近且有邀约的一个城市，GPS 默认按“离我最近”排序，IP 或手动选城仍按“即将发生”排序。只有 GPS 模式显示排序切换和精确距离。缺少任何可用坐标时不能判断最近城市，可通过顶部入口手动选城。推荐列表不会更改顶部的用户位置；跨城卡片显示城市，已加入的小队不出现在活动页，每页 20 张卡片。选城列表由公开活动和小队的地点汇总。

业务视图采用 API 返回的服务器时间，每 30 秒及返回窗口时刷新；报名、名额、点名与编辑权限由服务端再次判断。LocalStorage 仅保存按账号隔离的草稿、字号和手动选择的城市；会话使用 HttpOnly Cookie。

## 检查与预览

在仓库根目录执行：

```powershell
pnpm --filter @meetpal/mobile-web typecheck
pnpm --filter @meetpal/mobile-web test
pnpm --filter @meetpal/mobile-web build
pnpm --filter @meetpal/mobile-web preview

# 先运行完整开发环境；需安装 Chrome：
pnpm --filter @meetpal/mobile-web test:e2e
```

产物位于 `build/client`。预览监听 http://127.0.0.1:4313，提供 SPA 路径回退，并将 `/api` 转发至本机 4310。部署时应保留这两个行为，API 请求不能回退为 HTML。

局域网专项检查使用真实 API 和模拟定位响应，需将地址替换为当前电脑地址：

```powershell
$env:MEETPAL_LAN_URL = 'http://<电脑局域网IPv4>:4311'
pnpm --filter @meetpal/mobile-web exec node scripts/check-lan.mjs
```

浏览器回归通过演示快捷入口登录客户端，读取根目录 `.env` 登录管理后台，结果写入已忽略的 `artifacts/`。常规定位回归拦截外部服务。另有 `pnpm --filter @meetpal/mobile-web test:map-wizard:live`，需要后台已配置高德 Key：使用固定海口范围调用真实高德搜索，验证范围切换、普通/大字底部布局、核对更正、跨浏览器草稿恢复和发布。这是样例位置测试，不代表实体设备定位测试。

## 代码位置

- `app/routes`：页面，React Router 按路由分包。
- `app/components`：卡片、弹窗、表单和导航组件。
- `app/data/api.ts`：请求、超时与错误处理。
- `app/data/store.tsx`：服务端视图、后台刷新和本地偏好。
- `app/data/draft-storage.ts`：草稿读取的结构校验。
- `app/data/domain.ts`：资源接口写入；纯规则和日历位于 `packages/domain`。
- `scripts`：浏览器回归与静态预览服务。

页面使用 React View Transition；系统“减少动态效果”设置会关闭过渡动画。浏览器自动化覆盖触摸模拟与多种屏幕宽度，实体手机和微信内置浏览器仍需单独验收。

登录/注册采用手机号验证码分步流程，新用户验证后补充昵称；不提供居民密码登录或修改密码。演示快捷入口由后台系统配置控制，演示账号不能绑定手机号。短信配置见[接入说明](../../docs/sms-auth.md)。
