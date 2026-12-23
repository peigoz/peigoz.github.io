---
title: 定时获取免费 SSL 证书并自动部署至七牛云与腾讯云
date: 2025-03-06 17:37:27
tags:
 - Info
isShowComments: true
publish: true
---

## 背景

笔者的博客基于 VitePress 搭建，通过 GitHub Actions 免费部署到 GitHub Pages，并绑定了自己的域名作为自定义域名。因为**没有自己的云主机**（以前有，后来没续费），博客采用 CDN 加速，强制跳转 HTTPS。图床选择了七牛云，图床域名自然也需要一张 SSL 证书。

以前用的是域名商赠送的一年期免费证书，最近过期时发现免费证书已经变成最长只给 3 个月了。每 3 个月手动换一次显然不现实，于是有了这套自动化流程：

- 用 `acme.sh` 通过腾讯云 DNS API 自动申请 / 续期证书（ECC、`ec-256`，当前 CA 为 ZeroSSL）。
- 续期后自动部署到三个地方：**七牛云 CDN**（图床）、**腾讯云 SSL 控制台**、**腾讯云 CDN 绑定的域名证书**。
- 用本地 `bash` + Node.js 脚本串起全流程，再用 `crontab` 每周定时执行，不依赖云主机。

## 步骤分析

1. 利用 `acme.sh` 自动申请免费 SSL 证书，域名通过腾讯云解析（其他厂商同理）。参考[腾讯云文档：acme.sh 自动解析并申请证书](https://cloud.tencent.com/document/product/302/105900)。
2. 申请成功后部署到七牛云做图床域名，同时部署到腾讯云做 CDN 域名加速。参考 [acme.sh deployhooks](https://github.com/acmesh-official/acme.sh/wiki/deployhooks) 与[七牛云域名 API](https://developer.qiniu.com/fusion/4246/the-domain-name#14)。
3. 将部署流程写成 `bash` + Node.js 脚本，用 Mac 的 `crontab` 定时调度。
4. 定时自动替换最新证书：腾讯云 CDN 需要显式调用 API 换绑 `CertId`，见「步骤 5」。

::: tip 目录约定
下文用 `$DOMAIN`（示例为 `peigoz.cn`）表示主域名，本地脚本统一放在 `~/Bash/`。ECC 证书的目录名带 `_ecc` 后缀，例如 `~/.acme.sh/peigoz.cn_ecc/`。

| 本地文件 | 作用 |
| -------- | ---- |
| `ssl_cert_manager.sh` | 统一管理入口：申请、续期、部署、定时任务、日志 |
| `upload_qiniu_ssl.sh` | 调 `acme.sh` 的 qiniu 钩子部署到七牛云 CDN |
| `upload_tencent_ssl_simple.js` | 调腾讯云 `UploadCertificate` 上传证书 |
| `upload_tencent_cdn_ssl.sh` | 兼容 crontab 的入口壳，实际执行 `exec node upload_tencent_cdn_ssl.js "$@"` |
| `upload_tencent_cdn_ssl.js` | Node.js 实现：查重后换绑腾讯云 CDN 域名证书 |
| `test_tencent_cdn_ssl.js` | Node 内置 `node:test` 回归检查 |
| `README_SSL.md` | 本地运维备忘 |
:::

## 步骤实现

### 1. 安装 acme.sh

```sh
curl https://get.acme.sh | sh -s email=your@example.com
~/.acme.sh/acme.sh --set-default-ca --server zerossl
```

邮箱用于 CA 账号注册；`acme.sh` 会自行写入一条 cron，后面我们会统一改成自己的定时任务。

### 2. 申请证书（DNS API + ECC）

```sh
export Tencent_SecretId="<你的腾讯云 SecretId>"
export Tencent_SecretKey="<你的腾讯云 SecretKey>"

~/.acme.sh/acme.sh --issue \
  --dns dns_tencent \
  -d "$DOMAIN" \
  -d "*.$DOMAIN" \
  --keylength ec-256 \
  --deploy-hook qiniu,tencent_ssl \
  --force \
  --log ~/.acme.sh/acme.sh.log
```

几点说明：

- `--dns dns_tencent` 会自动增删 `_acme-challenge` 的 TXT 记录，因此域名 DNS 必须托管在腾讯云，凭证需要有 DNS 解析权限。
- `--keylength ec-256` 生成 ECC 证书，落在 `~/.acme.sh/${DOMAIN}_ecc/`；后续所有命令都要带 `--ecc`。
- `--deploy-hook` 在首次申请时写入配置，可用 `grep Le_DeployHook ~/.acme.sh/${DOMAIN}_ecc/${DOMAIN}.conf` 查看。当前实际生效的是 `qiniu,`，腾讯云侧由下面的独立脚本完成，避免 hook 失败影响续期主流程。

证书文件：

```sh
~/.acme.sh/peigoz.cn_ecc/fullchain.cer   # 证书链
~/.acme.sh/peigoz.cn_ecc/peigoz.cn.key   # 私钥
```

### 3. 部署到七牛云 CDN：`upload_qiniu_ssl.sh`

部署脚本是 `~/Bash/upload_qiniu_ssl.sh`。核心逻辑：补齐环境变量 → 校验证书目录 → 调用 `acme.sh` 的 qiniu 钩子。

```sh
#!/bin/bash
set -e

# 推荐由外部注入；此处仅展示读取逻辑
export QINIU_AK="${QINIU_AK:?请先设置七牛云 Access Key}"
export QINIU_SK="${QINIU_SK:?请先设置七牛云 Secret Key}"
export QINIU_CDN_DOMAIN="${QINIU_CDN_DOMAIN:-blog.peigoz.cn}"  # 完整域名

ACME_HOME="$HOME/.acme.sh"
CERT_DIR="$ACME_HOME/${DOMAIN}_ecc"

[ -d "$CERT_DIR" ] || { echo "证书目录不存在: $CERT_DIR"; exit 1; }

"$ACME_HOME/acme.sh" --deploy \
  -d "$DOMAIN" \
  --ecc \
  --deploy-hook qiniu \
  --log "$ACME_HOME/ssl_manager.log" \
  --force
```

::: warning 域名写法
`QINIU_CDN_DOMAIN` 传的是**完整域名**（`blog.peigoz.cn`），不带前导点。多域名时用逗号分隔；如果域名尚未在七牛云 CDN 控制台添加，需要先手动添加并完成 CNAME。
:::

### 4. 部署到腾讯云 SSL 控制台

`~/Bash/upload_tencent_ssl_simple.js` 用腾讯云 API 签名 v3（TC3-HMAC-SHA256）调用 `UploadCertificate`，把 `fullchain.cer` 和私钥上传到 SSL 证书库。

关键参数：

```js
const host    = "ssl.tencentcloudapi.com"
const service = "ssl"
const action  = "UploadCertificate"
const version = "2019-12-05"

const payload = JSON.stringify({
  CertificatePublicKey: certContent,   // fullchain.cer
  CertificatePrivateKey: keyContent,   // *.key
  Alias: `peigoz-cn-${timestamp}`,
  ProjectId: 0,
  Repeatable: false,
  CertificateType: "SVR",
})
```

签名流程（Node.js 内置 `crypto` 即可完成，无需额外依赖）：

```js
const kDate     = hmacSha256(date, "TC3" + SECRET_KEY)
const kService  = hmacSha256(service, kDate)
const kSigning  = hmacSha256("tc3_request", kService)
const signature = hmacSha256(stringToSign, kSigning, "hex")

const authorization =
  `TC3-HMAC-SHA256 Credential=${SECRET_ID}/${date}/${service}/tc3_request, ` +
  `SignedHeaders=content-type;host, Signature=${signature}`
```

`SECRET_ID` / `SECRET_KEY` 从 `TENCENTCLOUD_SECRET_ID` / `TENCENTCLOUD_SECRET_KEY` 环境变量读取。上传成功后可在[腾讯云 SSL 控制台](https://console.cloud.tencent.com/ssl)看到新证书。

注意 `Repeatable: false` 且别名带时间戳：**每次执行都会新增一张证书**，所以下一步必须先查重，否则证书库会越堆越多。

### 5. 自动替换腾讯云 CDN 域名证书

七牛云的钩子只管七牛云，腾讯云 CDN 上绑定的仍然是旧的 `CertId`。这一步由 `~/Bash/upload_tencent_cdn_ssl.js` 完成，纯 Node.js 实现（只用内置 `crypto` 和 `fetch`），仅在读取证书有效期时调用系统 `openssl`。`upload_tencent_cdn_ssl.sh` 保留为兼容现有 crontab 的入口壳，内容只有一行 `exec node .../upload_tencent_cdn_ssl.js "$@"`。

整体流程：

1. 用 `openssl x509 -noout -enddate` 读取新证书到期时间，作为「同一张证书」的判定依据。
2. `DescribeDomainsConfig`（`cdn.tencentcloudapi.com`，`2018-06-06`）查出 CDN 域名配置，只处理 `Https.Switch == "on"` 的域名，并记下当前 `Https.CertInfo.CertId`。
3. 分页调用 `DescribeCertificates`（`ssl.tencentcloudapi.com`，`2019-12-05`），找域名匹配且 `CertEndTime` 与新证书有效期相差不到 1 小时的证书，命中就**复用它的 CertId**，不再上传。
4. 若复用 ID 已经等于 CDN 当前绑定的 ID，直接跳过——这是幂等的关键。
5. 否则调 `UpdateDomainsCertificate` 换绑；失败时回退到 `UpdateDomainConfig`，在保留原 `Https` 配置的前提下直接写入证书内容。

核心调用（Node.js 示意，密钥与域名均来自环境变量）：

```js
const hmac = (key, message) => crypto.createHmac("sha256", key).update(message).digest()
const sha256Hex = (message) => crypto.createHash("sha256").update(message).digest("hex")

async function tc3Call(service, host, action, version, params) {
  const timestamp = Math.floor(Date.now() / 1000)
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10)
  const payload = JSON.stringify(params)
  const canonicalRequest = ["POST", "/", "", canonicalHeaders, "content-type;host", sha256Hex(payload)].join("\n")
  const credentialScope = `${date}/${service}/tc3_request`
  const stringToSign = ["TC3-HMAC-SHA256", timestamp, credentialScope, sha256Hex(canonicalRequest)].join("\n")
  const kDate = hmac(Buffer.from("TC3" + SECRET_KEY), date)
  const kSigning = hmac(hmac(kDate, service), "tc3_request")
  const signature = hmac(kSigning, stringToSign).toString("hex")
  // fetch POST https://<host>，带上 Authorization / X-TC-Action / X-TC-Version 等请求头
}

await tc3Call("cdn", "cdn.tencentcloudapi.com", "DescribeDomainsConfig", "2018-06-06", {
  Filters: [{ Name: "domain", Value: CDN_DOMAINS }], Limit: 100, Offset: 0,
})

await tc3Call("ssl", "ssl.tencentcloudapi.com", "DescribeCertificates", "2019-12-05", { Limit, Offset })

await tc3Call("cdn", "cdn.tencentcloudapi.com", "UpdateDomainsCertificate", "2018-06-06", {
  OldCertificateId: currentCertId, NewCertificateId: certId,
})

// 兜底：保留原 Https 配置，只替换 CertInfo
await tc3Call("cdn", "cdn.tencentcloudapi.com", "UpdateDomainConfig", "2018-06-06", {
  Domain, Https: { ...https, CertInfo: certInfo },
})
```

证书有效期解析也用 Node 完成：`openssl x509 -noout -enddate` 的输出交给 `new Date(...)` 解析；腾讯云返回的北京时间 `2026-11-07 07:59:59` 则补上 `+08:00` 后转 UTC 秒再比较。

`CDN_DOMAINS` 默认为 `peigoz.cn`，多个域名空格分隔，可用环境变量覆盖。CDN 脚本不再内置密钥兜底值，单独运行时要先注入凭证（定时任务和管理脚本会自动注入）：

```sh
export TENCENTCLOUD_SECRET_ID="<SecretId>"
export TENCENTCLOUD_SECRET_KEY="<SecretKey>"
export CDN_DOMAINS="peigoz.cn other.example.com"
node ~/Bash/upload_tencent_cdn_ssl.js     # 或经入口壳 bash ~/Bash/upload_tencent_cdn_ssl.sh
```

CDN 配置下发需要时间，脚本提示成功后还要等数十秒才真正生效。逻辑改动可用 Node 内置测试框架回归：

```sh
node --test ~/Bash/test_tencent_cdn_ssl.js
```

### 6. 统一管理脚本：`ssl_cert_manager.sh`

```sh
~/Bash/ssl_cert_manager.sh status       # 证书列表、有效期、剩余天数
~/Bash/ssl_cert_manager.sh renew        # 强制续期（会触发部署钩子）
~/Bash/ssl_cert_manager.sh deploy       # 手动依次部署到三个平台
~/Bash/ssl_cert_manager.sh setup-cron   # 写入定时任务
~/Bash/ssl_cert_manager.sh logs         # 查看最近 50 条日志
```

`deploy` 的顺序是：

```text
upload_qiniu_ssl.sh                         → 七牛云 CDN
upload_tencent_ssl_simple.js                → 腾讯云 SSL
upload_tencent_cdn_ssl.sh → ..._ssl.js      → 腾讯云 CDN
```

每一步失败都有回退（例如七牛云脚本失败时改用 `acme.sh --deploy --deploy-hook qiniu`），最终汇总结果写进 `~/.acme.sh/ssl_manager.log`。

### 7. 定时任务：用 crontab，不用 LaunchAgent

定时任务用 `crontab`，粒度更细、和 `acme.sh` 自带的 cron 机制一致，也方便看到每次执行的日志。

任务配置为**每周日 15:30**：

实际写入 `crontab` 的是下面这一整行（为便于阅读，示例中的路径用了 `~`，真实任务里是绝对路径）：

```sh
30 15 * * 0 /bin/bash -c 'export PATH=$PATH:/usr/local/bin && export Tencent_SecretId="<SecretId>" && export Tencent_SecretKey="<SecretKey>" && export QINIU_AK="<AK>" && export QINIU_SK="<SK>" && export QINIU_CDN_DOMAIN="blog.peigoz.cn" && export TENCENTCLOUD_SECRET_ID="<SecretId>" && export TENCENTCLOUD_SECRET_KEY="<SecretKey>" && /Users/peigoz/.acme.sh/acme.sh --cron --home /Users/peigoz/.acme.sh >> /Users/peigoz/.acme.sh/cron.log 2>&1 && if [ -f "/Users/peigoz/Bash/upload_qiniu_ssl.sh" ]; then /Users/peigoz/Bash/upload_qiniu_ssl.sh >> /Users/peigoz/.acme.sh/cron.log 2>&1 || true; fi && if [ -f "/Users/peigoz/Bash/upload_tencent_ssl_simple.js" ]; then node /Users/peigoz/Bash/upload_tencent_ssl_simple.js >> /Users/peigoz/.acme.sh/cron.log 2>&1 || true; fi && if [ -f "/Users/peigoz/Bash/upload_tencent_cdn_ssl.sh" ]; then bash /Users/peigoz/Bash/upload_tencent_cdn_ssl.sh >> /Users/peigoz/.acme.sh/cron.log 2>&1 || true; fi'
```

三个部署脚本之间用 `|| true` 隔离：某一个平台失败不会阻断其他平台，也不会影响下一次 `acme.sh --cron`。`acme.sh` 自己会在证书到期前 30 天执行续期；没到时间时后续三个脚本会因为「证书 ID 没变」而快速跳过。

管理脚本也提供了自动写入的命令：

```sh
~/Bash/ssl_cert_manager.sh setup-cron
crontab -l | grep acme.sh     # 确认已写入
```

## 验证与排障

```sh
# 证书状态和剩余天数
~/Bash/ssl_cert_manager.sh status

# 证书是否真的续期了
openssl x509 -in ~/.acme.sh/peigoz.cn_ecc/fullchain.cer -noout -dates

# 部署钩子是否已写入 acme.sh 配置
grep Le_DeployHook ~/.acme.sh/peigoz.cn_ecc/peigoz.cn.conf

# 日志
tail -f ~/.acme.sh/cron.log
tail -f ~/.acme.sh/ssl_manager.log
```

常见问题：

| 现象 | 排查方向 |
| ---- | -------- |
| 续期失败 | 腾讯云 DNS 凭证是否有效、域名 DNS 是否托管在腾讯云、TXT 记录是否有权限增删 |
| 七牛云部署失败 | 域名是否已添加到七牛云 CDN、CNAME 是否生效、`QINIU_CDN_DOMAIN` 是否写成完整域名 |
| 腾讯云 SSL 上传失败 | 凭证是否有 `ssl:UploadCertificate` 权限、签名时间是否与服务器偏差过大 |
| CDN 证书没变 | 检查 `Https.Switch` 是否为 `on`、CDN 配置下发是否还在进行中 |
| crontab 没执行 | `crontab -l` 是否有任务、脚本路径是否用了绝对路径、看 `~/.acme.sh/cron.log` |
