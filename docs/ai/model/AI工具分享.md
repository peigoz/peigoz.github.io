---
title: AI 工具分享
date: 2026-12-04 21:53:39
tags:
 - AI
isShowComments: true
publish: true
---

## 前言

最近在研究 Claude Code 的实现，把自己平时写的一些工具分享一下：一个是 Super Agent 仓库，一个是平时自己用的几个 Skills。

<img-auto-parallax src="https://blog.peigoz.cn/peigo/ai-super-agent-loop-rag-text-to-image-20261219-191616.png-to.webp" alt="ai-super-agent-loop-rag-text-to-image" />

## Super Agent：手写的实践仓库

**[Super Agent](https://github.com/peigoz/super-agent)**：好记性不如烂笔头，手写（vb）一个也能加深对原理的理解，顺手还接入了飞书。主要实现了这些东西：

- **Agent Loop**：主循环流式输出 + 循环检测 + 失败重试，REPL 交互形态
- **工具系统**：内置文件读写、Bash、网络抓取、搜索等常驻工具，支持 `shouldDefer` 懒加载（低频工具仅注册摘要，由 `tool_search` 按需取回完整 schema）
- **上下文工程（三层防线）**：Token 估算 → 工具结果截断 / TTL 清理 → LLM 摘要压缩兜底；PromptBuilder 按"前缀稳定优先"动态组装 system prompt 以命中缓存
- **多 Agent**：`spawn_agent` 同步派生子 Agent，结果回注父上下文，支持深度 / 并发 / 超时限制
- **Skill 系统**：`.skills/<name>/SKILL.md` 渐进式三层加载（frontmatter → 全文 → 参考文件），内置 `code-review`、`web-builder` 示例
- **插件系统**：接口契约、API 隔离、命名空间（`pluginName__toolName`）、生命周期管理、错误隔离，内置 supabase 插件示例
- **Channel 接入**：飞书机器人（Hono webhook），Gateway 统一管理多渠道，每渠道独立会话
- **可观测性**：每轮对话落 JSONL trace（敏感字段自动脱敏），token 用量与费用追踪
- **记忆系统**：md 文件式长期记忆 + lint 健康检查 + `/dream` 自主整理
- **RAG**：docs 目录切块 → DashScope embedding → sqlite-vec 向量检索
- **权限与 Hook**：RBAC 三角色（owner/developer/guest）工具管控，pre/post hook 管道与审计日志
- **Cron 定时任务**：Agent 可自主创建定时任务，croner 执行并回注 Agent Loop
- **Vibe Coding 预览**：`start_preview` 在浏览器实时编译预览 Agent 生成的 TSX
- **会话持久化**：JSONL 存储，`--continue` 恢复上次会话

整体分层大概长这样：

```mermaid
graph TD
    UI["交互层：REPL / 飞书 Channel / Vibe Coding 预览"] --> Loop["Agent Loop：流式输出 + 循环检测 + 失败重试"]
    Loop --> Ctx["上下文工程：Token 估算 → 截断清理 → 摘要压缩"]
    Loop --> Ext["扩展层：工具懒加载 / Skill / 插件 / 多 Agent / 记忆 / RAG"]
    Loop --> Guard["守护层：权限 Hook / 可观测性 / Cron / 会话持久化"]
```

其中我觉得接入飞书还挺有意思的，在实际项目开发中可以直接在飞书给 Agent 派活。效果图：

<img src="https://blog.peigoz.cn/peigo/2026-12-04-22-45-42.webp" alt="superagent" style="width: 100%;height: auto;object-fit: contain;" />

输出的本地 Demo 也是能用的（用的 qwen-plus 写的，忽略样式）：

![calculator](https://blog.peigoz.cn/peigo/2026-12-04-23-01-28.webp)

## 一些平时用的 Skills

Skill 仓库：[https://github.com/peigoz/skills](https://github.com/peigoz/skills)

主要有这几个：

- **text-to-image**：文字转图片，用来生成文章插图。
- **blog-polish**：博客润色，顺带留下插图占位，配合 text-to-image 使用。
- **frontend-design**：A 畜官方的前端设计规范，写 UI 时候用。
- **sigma**：学习、复盘和总结新知识点时用。

`text-to-image` 生成的图片是这种手绘风格的：

![transformer](https://blog.peigoz.cn/peigo/2026-12-04-23-27-43.png-to.webp)

## 其他

两处资产都在 GitHub 上，觉得有用可以自取
