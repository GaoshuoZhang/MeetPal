---
meta:
  title: 部署、备份与维护老友来
  navLabel: 部署和运维手册
  contentType: How-to
  category: 运维
---

# 部署、备份与维护老友来

本手册帮助部署人员启动三个应用、配置外部服务、备份数据和处理故障。以下为通用操作步骤；2026-12-06 的 gaoshuoHK 实际部署、域名、容器、备份与验证范围见[生产部署记录](../deploy/README.md)。

## 准备运行环境

仓库要求 Node.js 24 和 pnpm 12.3.4。本地开发使用 Docker Compose 启动 MySQL 8.4，前端和 API 在宿主机运行。生产使用 `deploy/compose.production.yaml` 的固定 Node 与 MySQL 镜像，API 在容器内运行，静态前端由现有 OpenResty 提供；没有自动发布流水线。

| 组件 | 目录或地址 | 用途 |
| --- | --- | --- |
| 居民客户端 | `apps/mobile-web`，开发端口 4311 | React Router 单页应用 |
| 运营后台 | `apps/operations`，开发端口 4312 | Ant Design 管理界面 |
| API | `apps/api`，`127.0.0.1:4310` | 鉴权、业务、地图和封面 |
| MySQL | `127.0.0.1:3307`，容器内 3306 | 数据库名和账号均为 `woolai` |
| 数据卷 | `woolai_mysql-data` | 持久化数据库，沿用项目更名前名称 |

先安装依赖，再初始化开发环境：

```powershell
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

`setup` 补齐根目录 `.env`，启动数据库、构建共享包、生成 Prisma Client、迁移并填充样例数据。它不清空现有业务数据；数据库没有管理员时才根据环境配置创建管理员，已有管理员不会被覆盖。生产升级不要重复执行 `setup`，使用后文的迁移步骤。

通过[客户端](http://127.0.0.1:4311)、[运营后台](http://127.0.0.1:4312)和[健康检查](http://127.0.0.1:4310/api/v1/health)验证服务。健康检查应返回 `{"status":"ok","database":"up"}`。

## 设置环境变量与服务凭据

API 从工作目录上两级读取 `.env`，因此应通过包脚本启动，或将进程工作目录设为 `apps/api`。不要在日志、工单或提交中粘贴真实密钥。

| 变量 | 配置方式和影响 |
| --- | --- |
| `MYSQL_PASSWORD` | 本地数据库业务账号密码；Compose 初始化和 API 默认连接都使用它 |
| `MYSQL_ROOT_PASSWORD` | 数据库初始化管理密码 |
| `DATABASE_URL` | 可选，覆盖 API 的默认连接；格式为 `mysql://用户名:编码后的密码@主机:端口/库名`，不改变 Compose 容器配置 |
| `ADMIN_USERNAME`、`ADMIN_PASSWORD` | `seed` 在没有管理员时创建初始管理员，密码至少 8 位；不用于修改已有管理员 |
| `SYSTEM_CONFIG_KEY` | 64 位十六进制字符串，用于解密数据库中的短信、地图及 AI 线路凭据；与数据库一同备份 |
| `NODE_ENV` | 生产进程设置为 `production`，会话 Cookie 才启用 Secure |
| `APP_ORIGINS` | 逗号分隔的客户端、后台 HTTPS 来源，不带尾部斜杠 |
| `TRUST_PROXY` | 只有本机可信代理覆盖转发头时设为 `loopback` |

修改已有 MySQL 容器的 `.env` 不会自动修改数据库账号密码。先在数据库中轮换密码，再同步应用配置并重启；单独修改 Compose 环境会造成连接失败。

在后台 **系统配置** 中完成这些设置：

1. 填写高德 Web 服务 Key，保存后测试地点搜索。
2. 填写阿里云号码认证服务凭据和签名，核对登录模板 `100001`、绑定模板 `100002`。
3. 启用短信后，用受控测试号码验证发送、登录和注册。自动化夹具不代表真实短信已开通。
4. 核对注册和演示账号入口开关。生产应关闭演示入口；已有数据库配置会覆盖环境默认值。

更换 `SYSTEM_CONFIG_KEY` 前必须制定凭据重加密方案；直接替换会使旧密文无法解密。修改 `.env` 中的管理员凭据不会改变已有账号，重新运行 `pnpm seed` 也不会重置其密码或撤销会话；当前没有独立的管理员改密工具。

### AI 线路

在运营后台的 **系统配置 → AI 线路配置** 设置三种能力。普通兼容线路的基础地址为 API 前缀，例如 `https://api.openai.com/v1`，程序分别拼接 `chat/completions`、`audio/transcriptions` 和 `audio/speech`。语音合成需要配置音色，服务供应商、模型名称及密钥由管理员根据实际线路填写。语音识别和语音合成是不同能力，合成模型不能填在识别线路使用。

DeepSeek 语音识别填写基础地址 `https://api.deepseek.com/v1` 和有效 API Key；模型名称可填 `deepseek-asr` 作为标记，实际请求使用 DeepSeek 的 `/v1/tools/asr` 接口，不传模型字段。客户端将录音转换为 16 kHz 单声道 WAV，保留原录音供播放。DeepSeek 按音频时长计费，请以供应商当时价格为准。此适配不包括 DeepSeek 语音合成。

火山方舟 Agent Plan 使用专属语音 API Key。语音识别地址填写 `wss://openspeech.bytedance.com/api/v3/plan/sauc/bigmodel_nostream`（也支持 `bigmodel_async`），模型名称填写资源 ID `volc.seedasr.sauc.duration`；语音合成地址填写 `https://openspeech.bytedance.com/api/v3/plan/tts/unidirectional`，模型名称填写 `seed-tts-2.0`，音色填写套餐支持的 speaker ID。识别线路采用 16 kHz 单声道 WAV，合成线路接收分块音频；这两种地址均为完整地址，不再拼接 OpenAI 路径。套餐额度及是否开通超额后付费以火山方舟账户设置为准。不要将语音模型地址误填为火山方舟文本模型 API 地址。

默认关闭所有线路，对话线路启用后才出现语音邀约入口。语音识别及合成未启用时尝试浏览器能力。AI 配置独立存放于 `systemSetting` 的 `ai-invitation` 项，密钥采用现有配置加密密钥保护，备份数据库及密钥即可恢复。更换含有密钥的已启用接口地址时需要重新填写该线路的 API Key。

先保存后使用后台测试按钮，再进行真实居民对话试用。对话测试检查结构化字段返回，识别测试提交短 WAV 采样，合成测试检查音频响应。测试服务端异常会显示可重试的错误；正式供应商的配额、模型兼容性、真实麦克风及手机播报需逐项实测。

本地端到端回归可运行 `pnpm --filter @meetpal/api exec tsx scripts/check-ai-invitation.ts`，需要启动本地 API 与两端客户端。脚本使用临时账号、本机模拟 AI 供应商和地图地点夹具，测试结束会恢复原 AI 配置及清理专用业务数据。

## 管理本地种子数据

种子包含 8 市共 160 位居民、272 场活动、32 个小队和 33 张写实主题封面。日期以运行时的北京时间为基准；默认重复执行只补缺失记录，不改期，也不覆盖已有记录。

按需要执行以下命令：

```powershell
pnpm --filter @meetpal/api seed --check
pnpm seed
pnpm --filter @meetpal/api seed --replace
```

`--check` 只校验数据结构、图片和关联。`--replace` 仅允许连接本机数据库；它先把用户、业务与媒体保存到根目录 `backups/before-hainan-seed-*.json`，再在事务中替换数据，保留管理员、系统设置和审计。旧居民会话会失效；此备份含账号和会话数据，应按数据库备份保管，不能提交到仓库。

种子替换备份是本地操作快照，没有配套的一键恢复脚本，也不包含完整系统配置；不能替代下文的完整数据库和密钥备份。演示数据使用真实地点与虚构人物、邀约，测试手机号不能用于短信登录。主题与图片来源见[种子数据说明](../apps/api/seed-assets/README.md)。

## 执行发布前检查

在独立的开发或验收数据库上运行检查。集成和端到端测试会创建数据、修改账号或设置，不要指向生产数据库。

```powershell
pnpm typecheck
pnpm build
pnpm --filter @meetpal/mobile-web test
pnpm --filter @meetpal/api test:maps
pnpm --filter @meetpal/api test:auth
```

启动数据库和三个开发服务后运行 HTTP 与浏览器回归。浏览器脚本要求本机安装 Chrome：

```powershell
pnpm --filter @meetpal/api test:integration
pnpm --filter @meetpal/api exec tsx scripts/check-covers-teams.ts
pnpm --filter @meetpal/mobile-web test:e2e
pnpm --filter @meetpal/operations test:e2e
```

`test:maps:live` 和 `test:map-wizard:live` 调用真实地图服务，可能消耗配额，且依赖有效凭据。浏览器截图是本地模拟证据；发布前还需在实体手机、微信浏览器和大字模式验收。

后台浏览器回归使用真实管理员登录、运营状态、居民资料和配置读取；暂停展示及反馈回复通过浏览器拦截模拟提交，不写入真实业务或配置。因此该脚本能验证页面闭环，不能代替这些写接口的数据库集成测试。

刚替换本地海南种子后，可执行 `pnpm --filter @meetpal/api exec tsx scripts/verify-hainan-seed.ts` 核对存储数量和媒体关联，再执行 `pnpm --filter @meetpal/mobile-web exec node scripts/check-hainan-seed.mjs` 检查每市数据、分页、封面及详情入口。前者要求种子数量未被其他写入测试改变。

## 部署应用和反向代理

先固定要发布的提交，再准备数据库备份、配置副本和上一版构建产物。仓库没有数据库自动降级脚本，迁移失败时不要直接覆盖旧数据库。

1. 在发布目录安装锁定依赖，设置生产环境变量。
2. 构建共享包，生成数据库客户端。
3. 在备份完成后应用迁移，记录迁移结果。
4. 构建两个前端及 API，启动或重启 API。
5. 切换静态目录，验证登录、列表、详情、封面和后台。

对应构建命令如下：

```powershell
pnpm install --frozen-lockfile
pnpm --filter @meetpal/domain build
pnpm --filter @meetpal/api generate
pnpm --filter @meetpal/api migrate
pnpm build
pnpm --filter @meetpal/api start
```

用进程管理器保持 API 常驻，并设置工作目录、生产环境和日志轮转。API 固定监听回环端口 4310，因此代理必须与 API 位于同一主机；直接套用独立代理容器无法访问这个回环地址。

### 首次初始化管理员

空数据库只执行迁移不会创建管理员。首次部署完成迁移后，在 `NODE_ENV=production` 且 `ADMIN_USERNAME`、`ADMIN_PASSWORD` 已配置的进程环境中执行：

```powershell
pnpm --filter @meetpal/api seed
```

目前 `seed` 同时初始化管理员和样例居民、活动、小队，没有独立的管理员初始化命令。首次开放站点前，登录后台确认演示入口关闭，并暂停展示不用于正式业务的样例邀约；如果要求数据库完全不含样例，应先实现并验证专用初始化工具，不能声称当前命令只创建管理员。版本升级不执行此步骤。

居民静态产物在 `apps/mobile-web/build/client`，后台在 `apps/operations/dist`。两个站点都将 `/api/` 转发至 API，其他路径回退到 `index.html`。以下是 Nginx 的站点内片段，需要放入已有 TLS 站点配置，替换静态目录：

```nginx
root /srv/meetpal/current/apps/mobile-web/build/client;
index index.html;
client_max_body_size 4m;
location /api/ {
    proxy_pass http://127.0.0.1:4310;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location / {
    try_files $uri $uri/ /index.html;
}
```

后台站点使用相同代理规则，静态根目录改为 `apps/operations/dist`。覆盖转发头，不信任外部传来的地址；API 自身限制 JSON 请求体为 `3mb`，放宽代理限制不会取消应用限制。不要缓存认证和 JSON API；封面响应的缓存策略由封面接口决定。

启用 HTTPS 后检查 Cookie 的 Secure 属性和浏览器 GPS 权限。手机通过局域网 HTTP 可以测试页面，但浏览器通常不会开放精确定位。开发服务器和 `preview` 只用于开发或验收，不作为生产常驻服务。

## 备份与恢复数据库

备份必须同时保存数据库、`SYSTEM_CONFIG_KEY` 和发布提交号。封面二进制也在 MySQL 中；只备份表结构或静态图片目录不能恢复用户封面。

单机 Compose 可用以下命令在容器中生成一致性逻辑备份，再复制到宿主机。先确认磁盘有足够空间，并将备份目录限制为运维人员可读：

```powershell
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -u woolai --single-transaction --no-tablespaces --hex-blob woolai > /tmp/meetpal-backup.sql'
docker compose cp mysql:/tmp/meetpal-backup.sql ./meetpal-backup.sql
```

将备份移入仓库外的受控存储，计算校验和，并安全清除容器临时副本。不要把数据库备份提交到 Git。建议每日备份并在每次迁移前另做备份，保留周期和异地存储策略由数据负责人批准；仓库尚未实现定时备份。

恢复演练必须先在隔离数据库进行：

1. 校验备份文件和对应密钥，停止目标环境写入。
2. 创建隔离数据库和账号，导入 SQL，再配置匹配的 `DATABASE_URL`。
3. 恢复对应版本的 `SYSTEM_CONFIG_KEY`，启动与备份兼容的 API。
4. 检查表数、关键记录、封面读取、管理员登录及配置解密。
5. 记录实际恢复耗时和数据截止时间，确认后再恢复业务写入。

逻辑备份恢复会覆盖目标记录，应由负责恢复的人明确核对目标。不要运行 `docker compose down -v` 清理环境：它会删除持久化数据卷。日常停机使用 `docker compose stop`。

### 在隔离库演练恢复

以下示例只创建名为 `meetpal_restore` 的新库，不导入正在使用的 `woolai`。如果目标名已存在，停止并换一个新名称，不删除既有库。先复制备份并打开交互式 MySQL 会话，输入管理员密码：

```powershell
docker compose cp ./meetpal-backup.sql mysql:/tmp/meetpal-restore.sql
docker compose exec mysql mysql -u root -p
```

在 MySQL 会话中执行以下命令。将示例口令 `restore_password_here` 替换为新生成的强密码，不复用生产业务账号：

```sql
CREATE DATABASE meetpal_restore CHARACTER SET utf8mb4;
CREATE USER 'meetpal_restore'@'%' IDENTIFIED BY 'restore_password_here';
GRANT ALL ON meetpal_restore.* TO 'meetpal_restore'@'%';
USE meetpal_restore;
SOURCE /tmp/meetpal-restore.sql;
SELECT DATABASE();
SHOW TABLES;
SELECT COUNT(*) FROM User;
SELECT COUNT(*) FROM Team;
SELECT COUNT(*) FROM Activity;
SELECT COUNT(*) FROM CoverImage;
SELECT migration_name, finished_at FROM _prisma_migrations;
```

将结果与备份时记录的表数和关键记录数量对照。再在另一台验收主机或停止原 API 后，用仅指向 `meetpal_restore` 的配置启动对应版本，验证登录和封面；不要把恢复连接串写入正在运行的生产进程。该示例是人工恢复流程，仓库没有自动恢复脚本，正式使用前须在目标环境演练。

## 监控服务与处理故障

当前健康接口只检查 API 与数据库连通性。短信、高德、磁盘容量、证书有效期和备份成功率需在外部监控系统中分别检查。

| 现象 | 检查和处理 |
| --- | --- |
| 健康检查 503 | 查看 MySQL 健康状态、账号密码、端口和连接池；连接池当前为 5，获取连接超时为 3000 ms |
| 写请求 403 | 核对 `APP_ORIGINS` 与实际 Origin 完全一致，确认客户端发送 `X-Meetpal-Request: 1` |
| 登录成功后仍退出 | 检查 HTTPS、Cookie 路径 `/api/v1`、代理和账号暂停状态 |
| 地点无法加载 | 检查地图凭据、供应商配额和网络；清除浏览器临时地点缓存后复测 |
| 短信不可用 | 检查后台短信开关、签名、授权、余额及供应商请求结果；避免连续重发触发限流 |
| 封面上传失败 | 检查图片格式/尺寸、请求体大小和代理限制；上传接口不接受 SVG |
| 无法录音或上传语音 | 检查 HTTPS、麦克风权限、浏览器录音格式、2 MiB 限制与 VoiceClip 迁移 |
| 数据库凭据无法解密 | 恢复与备份配套的 `SYSTEM_CONFIG_KEY`，不要用新密钥强行覆盖旧配置 |
| 更新后页面空白或旧资源 404 | 核对静态产物是否完整、SPA 回退及浏览器缓存，恢复上一版完整产物 |
| 写请求变慢 | 检查长事务和数据库负载；当前业务写入通过全局 `MutationLock` 串行，不应直接增加进程数宣称解决吞吐 |

记录故障时间、请求路径、状态码和发布版本。避免记录 Cookie、短信验证码、密码、密钥或完整手机号码。后台审计用于业务追踪，不能替代基础设施日志与告警。

## 回滚与维护边界

无数据库变更的版本可切回上一版静态产物和 API，再跑健康及业务冒烟。涉及迁移时，先核对旧版是否兼容新结构；不兼容则停止写入，按恢复流程处理，并评估备份后新增数据的损失。

最后一名成员离队会硬删除小队及关联成员、提议和相关通知，前台没有撤销入口。若需要灾难恢复，只能从备份恢复到隔离环境后制定恢复方案，不能承诺页面可找回。已上传但未引用的封面目前没有自动清理任务，应监测增长并在实现引用核对后再安排清理。

上线验收需记录这些结果：健康检查、真实短信、真实地图、生产来源限制、居民与后台会话隔离、封面上传、备份恢复演练和实体手机使用。可用性、吞吐和恢复时间目前没有生产测量结论，目标见[项目计划书](project-plan.md)。

## 自动结束活动

API 按北京时间每日零点结束之前日期仍为 open 的活动。启动时补处理遗漏记录，多实例通过数据库全局锁串行；失败记录日志并在一分钟后重试。无需额外配置系统 cron。该任务保留已取消、未举办及到场结果，不发送结束通知。

录音说明使用 `VoiceClip` 数据表。部署包含语音说明的版本时，先执行 Prisma migration（`20261206010000_voice_clips`），再生成客户端及启动 API。备份数据库时应包含此表；它保存活动录音的二进制内容。
