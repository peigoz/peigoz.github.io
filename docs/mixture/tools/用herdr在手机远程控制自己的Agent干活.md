---
title: 用 herdr 在手机远程控制自己的 Agent 干活
date: 2026-12-04 16:54:28
tags:
  - Tool
isShowComments: true
publish: true
---

## 前言

我把 Claude Code、Codex 这类编码 Agent 当成"远程员工"在用：在电脑上派个活，让它自己跑，人该干嘛干嘛。但以前有个尴尬的断点——任务跑一半，Agent 弹出来问我一句"要不要执行这个命令""这里你选哪个方案"，人却已经离开电脑了。等回到工位才发现它在半小时前就卡住等我回答，整段时间全浪费在干等上。

[herdr](https://herdr.dev/) 解决了这个断点：让 Agent 跑在一个常驻的后台服务里，然后我用手机随时看一眼谁在等我、点进去回一句，再继续躺平。这篇就记录一下我的用法，顺带说清它的架构和几个坑。herdr 的"多 Agent 终端管家"基础能力我在[开发者工具推荐](/mixture/tools/开发者工具推荐.md)里提过，本篇只聚焦"手机端远程"这条链路。

## 先理清架构：core 才是主角

很多人（包括刚开始的我）以为 herdr 是个"终端窗口"，关掉就没了。其实不是。真正跑 Agent 的是一个常驻后台服务 `herdr-core`，桌面 App、终端 TUI、手机 App 全都只是接上它的"客户端"。窗口关了、App 更新了、甚至笔记本合盖，Agent 照样在 core 里活着。

```mermaid
graph TD
    C["herdr-core 常驻后台服务<br/>(真正跑着 Agent 终端)"]
    A["桌面 App / TUI"] --> C
    P["手机 App<br/>iPhone / iPad / Android"] --> C
    M["服务器 / VM / 云沙箱<br/>(SSH · Tailscale)"] -.同一套侧栏.-> C
```

想通这一点，"手机远程"就变得很自然：手机不是去远程操作我的笔记本，而是和笔记本一样，直接连到那台跑着 core 的机器上。所以哪怕笔记本睡着了，只要 Agent 实际跑在另一台常开的服务器/VPS 上，手机照样能连过去看、去回。官方对隐私的描述也契合这个模型——设备之间直连，不需要账号，终端内容不经过 Herdr 中转。

## 上手

### 装桌面端和 core

桌面 App 会自动把 `herdr-core` 装上（缺了才补），所以装 App 基本等于把整套备齐。macOS 三种方式任选：

```bash
# 直接下 DMG：https://releases.herdr.dev/app/Herdr.dmg
# 或脚本安装：
curl -fsSL https://releases.herdr.dev/app/install.sh | sh
# 或 Homebrew：
brew install --cask herdr-app
```

::: warning 装完记得暴露 PATH
install 脚本把 `herdr` / `hc` / `herdr-app` 这几个二进制装在 `~/.local/bin` 下，而这个目录默认多半不在你的 `PATH` 里，结果就是装完终端里敲 `hc` 提示 `command not found`。手动补一下：

```bash
# zsh 写进 ~/.zshrc，bash 写进 ~/.bashrc
export PATH="$HOME/.local/bin:$PATH"
```

改完重开终端，或 `source ~/.zshrc` 生效，再 `hc -V` 验证一下能认出来。用 Homebrew 装的可以忽略这条（brew 已经处理好了软链）。
:::

**装完命令行里会多一个 `hc`，它就是 core 的客户端，也是后面让 Agent 互相派活的入口。**

> 注意 TUI 版（`brew install herdr` / `curl -fsSL https://herdr.dev/install.sh | sh`）是另一套独立服务，它的 Agent 不会出现在桌面 App / 手机端里。要玩手机远程，统一走桌面 App + core 这条路，别和 TUI 混着用。

Mac 端软件截图：

![mac-herdrapp](https://blog.peigoz.cn/peigo/278afff0b7226564.png-to.webp)

### 装手机端

手机 App 就叫 **Herdr**，iOS/iPadOS 在 [App Store](https://apps.apple.com/app/id6828898364)、Android 在 [Google Play](https://play.google.com/store/apps/details?id=dev.herdr.app)（包名 `dev.herdr.app`）搜出来装上即可，没有命令行安装方式。

手机端软件截图：

<img src="https://blog.peigoz.cn/peigo/03748e6c81d6d71b.jpg-to.webp" alt="herdr-mobile"  height="852" />

### 电脑先开「远程控制」权限

这一步最容易漏：herdr 的手机/远程机器链路本质走的是 SSH，所以**目标电脑必须先把远程登录打开**，否则手机怎么都连不上。macOS 默认是关的：

1. 系统设置 → 通用 → 共享 → 打开**远程登录**（Remote Login）
2. 同面板里把允许访问的用户勾上（一般选自己即可）

Linux 机器则是确保 `sshd` 在跑（`systemctl status sshd`）。验证方式最朴素：在另一台设备上 `ssh 你的电脑` 能登进去，herdr 就能连进去。

Windows 则按照 设置 → 应用 → 可选功能 → 安装「OpenSSH 服务器」并启动服务

### 把电脑 / 服务器加进手机

`hc machine add` 本身不会帮你建 SSH 连接，它的前提是**这台机器你已经能通过 SSH 连上了**——先在 `~/.ssh/config` 里配好 Host（建议顺手把密钥认证也配了），并在命令行里手动验证一次：

```bash
# 前提：本机已能无密码登录目标机器
ssh work
# 正常登录进去就退出，说明 host 配置没问题

# 然后再加机器：名字想怎么叫都行，比如 work / home / vps
hc machine add work
```

同理在家用电脑上就 `hc machine add home`。名字纯粹是 herdr 侧栏里的显示名，跟 SSH host 里的名字保持一致最好记。

或在桌面 App 侧边栏 / Settings → Machines 里手动加，挑一个 SSH config 里的 host。也可以直接让 Agent 干这事："帮我把我那台服务器加进来"。

而**手机能不能访问到这台电脑，取决于两边在不在同一个网络**，要分两种情况：

1. **同一局域网（家里 Wi-Fi 同一网段）**：手机和电脑互通，添加机器时直接用电脑的局域网 IP（`ipconfig getifaddr en0` 查），同一网络内直连即可，最省事。
2. **不在同一网络（人在外面、公司连手机热点）**：家用宽带的内网 IP 公网不可达，不要去裸暴露端口。推荐用 **Tailscale** 组一个私有局域网——电脑和手机都装上 Tailscale 登录同一账号，然后用它的 Tailscale IP（`100.x.x.x` 段）添加机器即可。出门在外我用的一直是这条，稳定且不用动路由器。

打通之后，那台电脑/服务器上的 space 和 Agent 就会出现在侧栏它的名字下面，桌面端和手机端看到的是同一批。我现在的习惯是：常开的小主机跑 core，笔记本和手机都只是它的两个入口。

## 手机上能看到、能做什么

手机 App 核心是个收件箱（inbox），Agent 按四种状态排好：

1. **needs you**：卡住等你回答/授权的——这是我最关心的，弹通知我就点进去
2. **done**：跑完了等我验收的
3. **working**：还在埋头干、不用管的
4. **idle**：空闲的

看到谁在 needs you，点进去开的是**真实终端**（不是截图、不是只读视图），我能直接：

- 打字回复 Agent 的提问、确认要不要执行命令
- 粘贴一张截图过去（比如"你看这个页面布局对吗"）
- 用语音说——手机场景下口述比敲字快

回完一句退出来，Agent 就接着往下跑。整个过程 Agent 一直在我机器上活着，手机断了、App 杀了都不影响它。

## 让 Agent 之间互相派活

这是我觉得比"手机看一眼"更香的部分：core 提供了 `hc` 这组命令，一个 Agent 可以拉起另一个 Agent 当帮手、派活、等结果，人只在关键节点介入。常用的几条：

```bash
# 后台起一个 review 助手，跑完让它结果回传给 t1
hc run --bg codex "review my diff. Done: hc send t1"

# 继续追问某个终端里的 Agent
hc send t3 "这块再仔细看下边界情况"

# 等它停下来再说（别用 sleep 死等）
hc wait t3

# 直接读某个终端当前屏幕
hc read t7
```

`hc ls` 列出所有活着的终端，`hc run` 像开子 shell 一样跑命令并等结果，`hc interrupt` 给某个终端按停止键……等于给 Agent 配了一个"调度台"。配合手机端，最终形态就是：我躺在沙发上用手机看总览，需要时一句话把活儿转给某个 Agent 或它的 helper，结果自己回到对应终端等我下次过目。

## 状态是怎么标出来的：OSC 7501

侧栏/收件箱那些 working / blocked / done 不是玄学，靠的是 **OSC 7501** 终端转义序列：Agent 在状态变化时往终端打一串控制码，core 收到就更新状态。支持它的 Agent（新版 Claude Code / Codex 等）开箱就能在列表里看到状态；老版本可能要升级才上报。自己的脚本也能手动上报：

```bash
printf '\e]7501;state=blocked:app=my-agent\e\\'
```

## 踩坑提醒

几条我实际撞过、或者官方明确写了的坑，省得别人再踩：

1. **Agent 列表只显示上报了状态的**。某个终端没在列表里转状态，多半是它的版本不支持 OSC 7501，先升级 Agent。
2. **在 herdr 内嵌 tmux 里跑的 Agent 不能上报状态**——要让它出现在手机端总览，就直接在 herdr 的 pane 里跑，别套一层 tmux。
3. **TUI 和桌面 App 不共享 Agent**：分属两套服务，前面说过了，混用会让人以为"我手机怎么看不到那个任务"。
4. **机器重启 / core 停了，程序会断**。重新起来后 pane 会在原目录恢复成 shell，但不会自动把 Agent 进程拉回来续跑——长任务建议放常开的服务器上跑，而不是合盖就睡的笔记本。
5. **手机连不上，先按顺序排查三件事**：电脑开了远程登录（Remote Login）没有 → 网络和电脑通不通（同网段直接用局域网 IP，否则走 Tailscale） → 机器是不是真的加进了列表（`hc machine ls` 看一下）。三个环节缺一个，手机端就是一片空白。

## 总结

herdr 在我这套流程里的定位很清晰：`core` 让 Agent 脱离"窗口"常驻，OSC 7501 把状态标出来，`hc` 让 Agent 互相调度，手机 App 则把"看一眼 + 回一句"这一步从工位挪到了沙发上。它没有替换我任何现有工具——Claude Code、Codex 照常跑——只是补上了"人不在电脑前时，Agent 卡住没人接话"那块拼图。免费、Apache 2.0 开源、设备直连不经中转，对个人"随手远程盯着 Agent 干活"这个需求来说，已经够用了。
