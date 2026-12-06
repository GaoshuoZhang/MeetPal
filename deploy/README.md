# gaoshuoHK 部署记录

2026-12-06 当前客户端为 `9dd1191`（[首页加载修复](releases/2026-12-06-home-loading.md)），API 为 `b469303`（[API 发布记录](releases/2026-12-06-b469303.md)）。后台未改版。下文保留首次部署 `5531b2b` 的环境与初始化记录；数据库和凭据不在 Git 中。

- 客户端：https://meetpal.gaoshuo.site
- 后台：https://sumeetpal.gaoshuo.site
- 应用发布目录：`/srv/meetpal/releases/5531b2b-20261206`。
- API：`meetpal-api`，Node 24.22.1，UID 1000，只读文件系统，主机网络，仅监听 `127.0.0.1:4310`。
- 数据库：`meetpal-mysql`，MySQL 8.4.13，仅映射 `127.0.0.1:3307`；独立卷 `meetpal_prod_mysql`。不复用服务器已有业务数据库。
- 两个容器均使用固定镜像摘要、`unless-stopped` 重启策略、健康检查及日志轮转。

## 配置与静态文件

用户提供的 `d.env` 已加入忽略规则。服务器完整配置保存在 `/srv/meetpal/shared/.env`，仅 root 可读；API 的 `shared/api.env` 只包含业务数据库密码和系统配置加密密钥，不传入数据库 root 密码或初始管理员密码。

运行环境为 `NODE_ENV=production`、`TRUST_PROXY=loopback`，`APP_ORIGINS` 限定为上述两个 HTTPS 域名。管理员使用 `d.env` 中配置的账号密码登录，不在文档中重复明文凭据。

依照部署要求，高德和短信服务暂未配置。短信与演示登录入口关闭；管理员可到**系统配置**填写供应商凭据。居民短信登录在配置并开启短信后才可使用。

现有 OpenResty 使用主机网络，`/opt/www` 挂载为 `/www`。新增站点配置为 `/opt/www/conf.d/meetpal.conf`，静态目录为：

```text
/opt/www/sites/meetpal.gaoshuo.site/releases/5531b2b-20261206
/opt/www/sites/sumeetpal.gaoshuo.site/releases/5531b2b-20261206
```

各站点的 `current` 相对链接指向发布目录。静态目录只包含构建产物，没有源码、环境文件或数据库备份。索引不缓存，指纹资源缓存一年，缺失资源返回 404，深层路由回退到 SPA。

TLS 复用服务器已有 `*.gaoshuo.site` 证书，路径为 `/www/sites/gsai.gaoshuo.site/ssl/`；部署时证书有效期至 2027-01-26。证书维护依赖原有站点的证书管理，不能删除该目录。

## 日常操作

在服务器上执行，环境文件通过文件路径加载，不把密码写到命令行：

```bash
cd /srv/meetpal
docker compose --env-file shared/.env --env-file deploy/release.env \
  -f deploy/compose.production.yaml ps
curl --fail http://127.0.0.1:4310/api/v1/health
docker logs --tail 100 meetpal-api
bash deploy/backup.sh
```

`deploy/release.env` 保存 `MEETPAL_RELEASE` 的绝对路径。后续升级应创建新的发布目录：安装锁定的 Linux 依赖、构建共享包和 API、备份数据库、执行迁移，再更新该路径并重建 API 容器。前端在本地构建，上传到新的静态发布目录，核对散列后切换 `current`。不要用 Windows 的 `node_modules` 启动 Linux API，也不要对已有生产数据执行种子 `--replace`。

`compose.production.yaml` 和 `meetpal.nginx.conf` 是当前配置来源。修改站点后先执行 `docker exec OpenResty nginx -t`，通过后再 reload。部署前已有其他站点的重复 server_name 警告，本次未修改这些站点。

## 数据与备份

首次部署在空库执行 9 个迁移，然后普通 `seed` 导入 160 位居民、272 场活动、32 个小队、304 份关联封面记录（复用 33 张主题图片），以及 1 位管理员。没有上传本地居民后来创建的账号或本地后台供应商密钥。

备份目录 `/srv/meetpal/backups` 仅 root 可读。首次备份包含迁移前空库、OpenResty 配置、导入后的 SQL 与环境配置。已把导入后 SQL 恢复到独立临时库，核对用户 161、活动 272、小队 32、封面 304、迁移 9 后删除临时库，线上库未被覆盖。

`backup.sh` 创建包含数据库、配置与发布指针的备份；尚未添加定时或异地备份。SQL 及环境配置含敏感数据，不可公开或提交。

## 验证与回滚边界

已通过公开域名验证 HTTPS、HTTP 跳转、健康接口、八市数据、每页 10 张卡片、封面、大字与详情导航、管理员登录及安全 Cookie、三个后台列表、退出、未授权接口拦截及异常 Origin 拒绝。地图和短信按要求未做供应商验证；浏览器检查不代表实体手机验证。

升级回滚时，把 `MEETPAL_RELEASE` 和两个静态 `current` 改回上一版目录，再重新创建 API 容器。回退代码前必须检查数据库迁移兼容性；不要直接恢复备份覆盖新增业务数据。此次是首次部署，没有更早的 MeetPal 应用版本；若需下线，停 `meetpal-api` 并移出本次新增站点配置，校验后 reload，保留数据库、发布目录和备份。
