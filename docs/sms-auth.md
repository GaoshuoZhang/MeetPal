# 手机号登录与系统配置

居民账号以手机号登录，UUID 仍是用户的唯一编号。管理员继续使用 `.env` 中的账号密码。

## 配置与运行

1. 执行 `node scripts/setup-local.mjs`、`pnpm --filter @meetpal/api generate` 和 `pnpm --filter @meetpal/api migrate`；首次安装可直接执行 `pnpm run setup`。
2. 重启 API，登录运营后台，打开“系统配置”。
3. 填写具有 `dypns:SendSmsVerifyCode`、`dypns:CheckSmsVerifyCode` 权限的 RAM AccessKey ID 和 Secret。默认赠送签名为“恒创联众”，登录/注册模板为 `100001`，修改手机号模板为 `100002`。系统赠送签名必须搭配赠送模板。
4. 启用短信认证并保存。测试阶段先在阿里云号码认证控制台绑定测试手机号，确保服务已开通、余额或套餐可用。

密钥使用 AES-256-GCM 加密存入 `SystemSetting`。后台不回显 AccessKey，留空保留原值，同时填写两项才替换。审计日志只记配置变化，不记录密钥。根目录 `.env` 的 `SYSTEM_CONFIG_KEY` 由初始化脚本生成，不能随意更换；备份或迁移数据库时必须一并保留。它是本地加密密钥，不是短信凭据。

基础配置包括应用名称、允许新用户注册和演示快捷登录开关。生产环境默认关闭演示快捷登录；本地种子中的陈叔和林阿姨是两个专用演示账号。快捷入口仅允许服务端标记的演示用户，不能指定任意用户 UID 登录；演示账号不能改绑手机号。

## 客户端流程

- 新用户：手机号 → 发送验证码 → 验证码 → 昵称 → 注册并登录。
- 老用户：手机号 → 发送验证码 → 验证码 → 登录。
- 我的 → 编辑个人资料：修改昵称、选择内置头像、修改手机号。
- 改绑只验证新手机号，不改 UID；冲突号码不覆盖、不合并账号。成功后撤销所有旧会话，为当前设备创建新会话。

没有设置密码、修改密码或居民密码登录接口。历史用户的记录和 UID 保留；缺少手机号的历史账号不会被赋予虚构手机号，可从仍有效的已有会话绑定真实手机号。已退出且没有手机号的历史账号，由管理员核实身份后在“居民账号”详情中修改绑定手机号，不能凭旧密码进入。

## API 契约

所有写请求继续要求同源及 `X-Meetpal-Request: 1`。错误遵循现有结构化错误格式。

| 接口 | 输入 / 输出 |
| --- | --- |
| `POST /api/v1/auth/sms/challenges` | `{phone}` → `{challengeId,retryAfter:60,expiresIn:300}` |
| `POST /api/v1/auth/sms/verify` | `{challengeId,code}` → `{status:"authenticated",id}` + Cookie，或 `{status:"nickname_required",registrationTicket}` |
| `POST /api/v1/auth/register` | `{registrationTicket,name}` → `{status:"authenticated",id}` + Cookie |
| `GET /api/v1/auth/demo-accounts` | 已启用的两个演示账号 `{id,name}[]` |
| `POST /api/v1/auth/demo-login` | `{id}` → 会话，仅接受服务端允许的演示账号 |
| `GET /api/v1/me/profile` | 本人 `{id,name,phone,avatar,isDemo}` |
| `PATCH /api/v1/me/profile` | `{name,avatar}`，头像为 `sun/leaf/tea/flower/sea/bird` |
| `POST /api/v1/me/phone/challenges` | `{phone}`，需已登录且不是演示账号 |
| `POST /api/v1/me/phone` | `{challengeId,code}` → `{ok:true}` + 新 Cookie |
| `GET /api/v1/settings/public` | 仅公开应用名称、注册与演示开关、演示账号 |
| `GET /api/v1/ops/residents/:id` | 管理员查看居民详情、脱敏手机号、活动记录和加入的小队 |
| `GET /api/v1/ops/residents/:id/phone` | 管理员查看完整手机号，响应禁止缓存，记入操作日志 |
| `PATCH /api/v1/ops/residents/:id/phone` | `{phone,reason,expectedAuthVersion}`；管理员改绑，拒绝号码冲突、旧版本及演示账户，成功后撤销原会话和未完成验证 |
| `GET/PATCH /api/v1/ops/settings` | 管理员配置；凭据只写，读取返回 `credentialsConfigured` |

发送使用阿里云动态占位符 `##code##`，不生成或存储验证码，不返回验证码。只有 `Model.VerifyResult === "PASS"` 且调用成功才能继续。登录与改绑使用不同方案；改绑挑战绑定当前 UID。验证码有效期 5 分钟，注册票据有效期 10 分钟、仅存摘要并一次性使用。每个手机号发送间隔 60 秒，每 24 小时最多 10 次；每次挑战最多核验 5 次。发送按数据库事务保留配额，验证使用原子状态变更，防止并发重放。IP 频控目前为单进程内存计数，多实例部署需共享限流存储。

短信发送和验证请求不自动重试；网络超时后的挑战失效，需要重新获取，避免将未知结果当作成功。数据库挑战记录属于敏感业务数据，应按运营留存策略定期清理；清理范围至少保留最近 24 小时，以保持日发送配额有效。

## 验证边界

`pnpm --filter @meetpal/api test:auth` 使用真实开发数据库和模拟短信提供方，覆盖注册、登录、改绑、过期、错误验证码、重放、并发、演示限制和配置加密。

浏览器回归模拟发送/核验结果，真实执行注册、会话和业务写入，不发送收费短信。真实收发联调需后台配置有效凭据及授权号码，不能以模拟结果代替短信到达验证。

官方接口：[发送验证码](https://help.aliyun.com/zh/pnvs/developer-reference/api-dypnsapi-2017-05-25-sendsmsverifycode)、[核验验证码](https://help.aliyun.com/zh/pnvs/developer-reference/api-dypnsapi-2017-05-25-checksmsverifycode)。

演示账户为陈叔和林阿姨，客户端并排展示；张阿姨的用户编号与业务记录保留，不再提供演示登录。管理员改绑通过账号版本防止旧验证结果重新建立会话；日志仅记录脱敏的前后号码及处理原因。
