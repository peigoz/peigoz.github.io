---
title: 谈谈我对 Agent 的理解
date: 2026-12-05 17:49:19
tags:
 - AI
isShowComments: true
publish: true
top: 1
---

## 序言

近期一直在做 Agent 相关的研究和实践，这里结合自己的理解，聊聊 Agent 到底是怎么工作的。这篇主要讲调用相关的部分，下篇聊调用之外的 [Harness 工程](./谈谈我对Harness的理解.md)。

<img-auto-parallax src="https://blog.peigoz.cn/peigo/2026-12-16-22-57-13.png-to.webp" alt="agent-prompt-tools-context-memory-knowledge" />

## Agent 是什么？

在我看来，目前的 Agent 用一个公式就能表达：`Answer = Chat(Question)`，这里的 Question 包含了所有提供给模型的文本。

根据这个公式，Chat 函数即模型本身，出厂时就已经训练好了。如果不微调模型（也就是不改变 Chat 函数的行为），想让 Answer 符合预期，唯一能下手的地方就是 Question——整个 Agent 工程都是围绕它展开的。至于包在 Answer 之外的 `try-catch`，那是 Harness 工程，下篇单独展开。下面先谈怎么改造 Question。

## “Question” 工程

所谓 “Question” 工程，就是对 `Question = Prompt + Tools + Context(狭义上的历史信息) + Memory + Knowledge` 里各项的改造，归纳下来不外乎一个词 —— **渐进式加载**。它包含两层含义：

1. **延迟加载**：调用开始时只加载最核心的信息，其他能不加载的就先不加载，减少 Token 使用。
2. **动态搬运**：调用过程中动态加载模型所需的信息，也把模型不需要的动态剔除。

上面所有部分，本质都是同一件事：**让模型在正确的时间，看到正确的信息**。

```mermaid
flowchart TD
    F["Answer = Chat(Question)"] --> C["Chat：模型本身，出厂已训练好"]
    F --> Q["Question：所有提供给模型的文本"]
    Q --> S["Prompt · Tools · Context · Memory · Knowledge"]
    S --> L["渐进式加载：延迟加载 + 动态搬运"]
    L --> G["让模型在正确的时间，看到正确的信息"]
```

### Prompt

渐进式加载 Prompt，常见有两种做法：

1. 根据不同的场景动态组装 Prompt，可以自己手动实现，也可以用 `@langchain/core/prompts` 包里的 `PromptTemplate, PipelinePromptTemplate` 等 API。
2. Skill：是的，Skill 的本质便是动态加载 Prompt。按照官方说法叫渐进式披露，分为三层：

   1. Frontmatter（常驻，~100 token）：用来给模型判断 “这个 Skill 跟当前任务有没有关系”。
   2. 完整内容（按需加载）：包含最佳实践、工作流程、常见陷阱、代码示例等等，这是给模型的完整说明书。
   3. 引用资源（按需获取）：包含 `scripts/`（可执行脚本）和 `references/`（参考文档），模型根据任务需要按需获取。

   说到底，Skill 只是按需加载 Prompt 的一种实践。可以自己手动实现，也可以在支持 Middleware 的框架中（`langchain/langgraph`）用 `deepagents` 包的 `createSkillsMiddleware` 中间件。

```mermaid
flowchart LR
    A["Frontmatter（常驻，约 100 token）<br/>判断 Skill 是否与当前任务相关"] --> B["完整内容（按需加载）<br/>最佳实践、工作流程、常见陷阱、代码示例"]
    B --> C["引用资源（按需获取）<br/>scripts/ 可执行脚本、references/ 参考文档"]
```

小结：不论怎样实现，动态组装 Prompt 有一个原则，就是尽可能保持 prompt 前缀不变。越稳定的放在越前面。比如 System Prompt、长期记忆一般不会变，要放在短期记忆、会话记忆这种会经常改变的前面。

::: tip Prompt Engineer
当然，Prompt 的质量同样重要，特别是在小参数模型上。怎么写好 Prompt 可以参考 [https://www.promptingguide.ai/zh](https://www.promptingguide.ai/zh)，也可以看吴恩达的 Prompt Engineer 视频课程。
:::

### Tools

渐进式加载 Tools，一个常见的 Tools System（如 Claude Code）一般会包含三层设计：

1. **系统常驻工具集**：如 Read、Edit、Write、Bash、Grep、Glob、Agent（创建子 Agent）、Skill（加载 Skill）、ToolSearch（加载 Tool）——这些几乎每次对话都要用，永远加载。
2. **系统动态加载工具集**：如 WebSearch、WebFetch、NotebookEdit、LSP、Cron、Task 管理、Plan Mode、Config——这些低频工具，只在特定场景才使用，增加 `shouldDefer` 标记，初始只加载工具名称和描述，完整调用参数和实现由模型根据需要动态加载。
3. **外部工具集**：MCP——MCP 本质就是外部工具的动态加载，它只是一个协议，我们可以根据协议自己实现，也可以直接使用 `@modelcontextprotocol/sdk` 和 `@langchain/mcp-adapters` 等相关包。

最新的 MCP 协议不仅能加载 tools，还能把 skill（tools 的使用文档）一起打包下发。

```mermaid
flowchart TB
    S["Tools System"] --> A["系统常驻工具集<br/>Read / Edit / Write / Bash / Grep / Glob / Agent / Skill / ToolSearch<br/>几乎每次对话都要用，永远加载"]
    S --> B["系统动态加载工具集<br/>WebSearch / WebFetch / LSP / Cron / Plan Mode 等<br/>shouldDefer，初始只加载名称和描述"]
    S --> C["外部工具集<br/>MCP 协议，按需动态接入"]
```

小结：工具并不是越多越好，太多的工具不仅会占用过多的上下文，还会干扰模型的注意力。工具超过 50 个就该考虑优化了。

### Context

随着会话的进行，Agent 的 History Context 会不断增大，所以 Context 这里更多是怎么处理上下文暴增的问题。总的来说，上下文的处理一般有以下策略：

- **Offloading（卸载）**：与 Compaction 不同的是，Compaction 把工具结果替换为 `[Old tool result cleared]`，而 Offloading 是把结果迁移到文件系统中，同时在上下文中留下一个引用（`Content Path: /tmp/call-result.ts`），后续模型需要时再读回来。对于多个工具调用的请求（例如查询多个城市的天气），也可以让模型输出成 js/python 脚本，整个过程上下文里只有"我写了一段脚本"和"脚本执行完了，结果在 /tmp/weather.json"，中间的过程由机器来执行，跟模型无关。
- **Compaction（紧凑化）**：不改对话结构，只缩小内容。比如把老旧的工具结果替换成一个占位符（`[Old tool result cleared]`），或者把所有图片块替换成 `[image]` 文本标记（文档类附件也同样处理）。消息还在，结构不变，只是每条消息变小了。
- **Truncated（截断）**：截断同样会破坏消息结构，但是相对 Summarization 来说操作要简单许多。一般有以下几种策略：

  1. 按照消息数量截断：只保留最新的或者头尾 30/70 十几条消息
  2. 按照 token 截断：保留最新 30% token 历史数据，这里要注意中英文 token 计算不一样的问题（可使用 `js-tiktoken` 解决）。
  3. 按照 TTL 截断：一般也分为软修剪（5 分钟前）和硬清除（10 分钟前）。软修剪保留头部和尾部各 1500 字符，中间替换成 `[soft pruned]` 标记。模型还能看到文件的开头和结尾，知道"这里有过一个工具结果"，但中间的大段内容不再占空间了。硬清除是整个工具结果替换成 `[tool result expired: read_file]`。只保留"发生过什么"的事实，内容全部清掉。

  截断不只发生在上下文溢出时，工具调用阶段也可以截断，防止工具返回一大串结果直接把上下文撑爆。例如 OpenClaw 的做法是双重约束：单个工具结果不超过上下文窗口的 50%，总上下文不超过 75%。
- **Summarization（摘要化）**：用 LLM 生成的一段摘要替换整段对话历史。消息结构被破坏了。信息损失更大，但 token 回收也更多。后续也可以通过 **Retrieve（检索）** Memory 来辅助模型了解上下文历史。具体的实现可以参考我另一篇文章：[关于 Agent 上下文压缩的一些事.md](./关于Agent上下文压缩的一些事.md)
- **Isolate（隔离）**：如果上下文压缩后还是会溢出怎么处理？——拆成多个。这本质上就是 Multi-Agent，很多人想到 Multi-Agent，第一反应是可以并行提效。但从 Context Engineering 的角度看，它还是一种上下文管理策略，不只是"多个 Agent 协作"，还可以把不同的任务在根本上隔离开，防止上下文溢出以及相互之间污染。对于多 Agent 场景，有两种上下文的隔离模式：

  1. By communicating（消息传递）：主 Agent 给子 Agent 发一条指令（"帮我分析这个文件的安全风险"），子 Agent 有自己完全独立的上下文，完成后只把结果返回给主 Agent。主 Agent 的上下文里只多了一条指令和一个结果，而不是子 Agent 的整个思考过程。
  2. By sharing context（Fork）：子 Agent 直接复制主 Agent 的完整上下文，在此基础上继续工作。好处是子 Agent 拥有完整的历史信息，不需要重新解释背景。坏处是上下文被复制了一份，token 开销翻倍。

Claude Code 两种都用——子 Agent 走 "by communicating" 模式（独立上下文），Auto-Compact 的摘要生成走 Fork 模式（需要看到完整对话历史才能做摘要）。

上面这几个策略里，Offloading 和 Isolate 属于无损压缩，Compaction、Truncated 和 Summarization 属于有损压缩。整体的使用原则是：优先无损的 Offloading，做不到无损就用 Compaction 把损失最小化，最后没办法了再上 Truncated/Summarization；必要时用 Isolate 隔离，全程配合 Retrieve 辅助模型发现未知信息（用户每次输入都检索一下是否有相关信息可以召回）。

```mermaid
flowchart LR
    A["上下文膨胀"] --> B["无损优先：Offloading / Isolate"]
    A --> C["有损兜底：Compaction / Truncated / Summarization"]
    B --> D["先无损，再有损；必要时 Isolate<br/>全程配合 Retrieve 召回未知信息"]
    C --> D
```

::: tip 工具截断
工具结果截断可以按照固定的 Head/Tail 60/40，移除中间溢出的 token，因为文件尾部的信息往往比中间更有价值。如日志文件的最新条目在尾部，代码文件的函数实现在尾部，命令输出的结论在尾部。只截头部会丢掉这些关键信息。
:::

### Memory

谈到 Memory，我们要先明确一个原则：“记忆只来源于用户对话，至于其他诸如：能从代码推导的（如技术栈）、能从文档推导的（项目 Readme、Claude 文档）我们一律不存，防止记得太多噪声把有用的信息给淹没。”

整个对话过程中，都可以让另一个模型在后台判断是否有需要存到 Memory 的消息，需要时再 Retrieve 回来。

至于 Memory 的分类，按时效性可以分为：

1. 长期记忆：一般只存储这四类：`user`（用户画像）、`feedback`（行为反馈）、`project`（项目动态）、`reference`（外部资源）。
2. 短期记忆：当前 session 内的记忆，每个会话单独一份，这类一般存在于聊天系统中。还有基于 TTL 过期策略（只存最近几小时的对话）或者基于队列数量的（只存最近几十条对话，先进先出，移除早期对话信息）。

按存储形式又可以分为：

1. 文件派：如 Claude Code 这类 Coding Agent。直接使用 `MEMORY.md` 按照 `~/.claude/projects/<项目路径>/memory/[类型.md]` 的形式存储，如 `~/.claude/projects/test-agent/memory/user_preferences.md` 存储用户偏好。这类一般只有长期记忆。
2. 数据库派：如 OpenClaw 这类个人 Agent 或者各类企业内部 Agent。常用 `Mem0 + Redis` 的方案实现整个长短期记忆的存储。

```mermaid
flowchart LR
    M["Memory"] --> T["按时效性"]
    M --> S["按存储形式"]
    T --> T1["长期记忆<br/>user / feedback / project / reference"]
    T --> T2["短期记忆<br/>当前 session、TTL 过期、队列 FIFO"]
    S --> S1["文件派<br/>MEMORY.md（如 Claude Code）"]
    S --> S2["数据库派<br/>Mem0 + Redis（如 OpenClaw）"]
```

最后，Memory 的使用也有一个原则 —— “记忆是线索，不是事实，用之前先验证，优先相信当前看到的，过期记忆要及时更新”。

::: tip 更复杂的 Memory
Memory 的存储只是基础，Memory 的管理才是最复杂的。因为 Memory 会带来新的问题，一般有以下几种：记忆污染（存了错的，后面全跟着错）、记忆爆炸（存太多，有用的被噪音淹没）、记忆过期（代码变了，记忆没跟着变）、记忆冲突（新旧矛盾，听谁的）、冷启动（新项目零记忆）。除了单个 Agent 记忆的管理，还有在 Agent Team 中多 Agent 记忆管理、多 Agent 之间记忆同步、用 LLM 管理记忆带来管理 LLM 自身的问题（管理 LLM 自身上下文和记忆的管理）、记忆投毒……

光是记忆管理，就演化出一门新的工程。这类目前有很多有名的仓库在不断探索，如 [claude-mem](https://docs.claude-mem.ai/introduction)、[Hindsight](https://hindsight.ai/oss/) 等。
:::

### Knowledge

Knowledge 和 Memory 一样，都来自模型之外；不同的是 Memory 来自用户输入，Knowledge 来自企业内部数据和外部信息。单说 Knowledge 可能有点陌生，换成 `Knowledge = RAG + WebSearch` 就耳熟能详了，具体分两块：

1. RAG —— 内部知识，根据需要给模型提供企业内部知识，包含行业内部知识文档、规章制度等等。这类内部知识库的实现方案有很多：传统 RAG、AgentRAG、GraphRAG、LLMWiki、SAG2...
2. WebSearch —— 外部知识，指训练数据之外或者训练截止日期之后最新发生的外部知识，按需联网查询。具体实现一般直接接一些成熟的 WebSearch API 服务。

以上这类问题的共同点：信息存在，但不在模型的训练数据里，也不在 Agent 的记忆里。Knowledge 的核心思路是在模型生成回答之前，先去"查资料"，把相关内容塞进上下文，让模型的回答有据可依而不是胡乱编造。

::: tip 渐进式加载 Memory 和 Knowledge
渐进式加载 Memory 和 Knowledge，说白了是在正确的时间让 Agent 拿到它自身以外的信息，涉及来源准确、有效管理、精准召回三件事，背后已经单独发展出一门更加复杂的工程。
:::

![knowledge-rag-agentrag-graphrag-llmwiki-20261224-183427](https://blog.peigoz.cn/peigo/knowledge-rag-agentrag-graphrag-llmwiki-20261224-183427.png-to.webp)

## 总结

上面所有这些部分，说到底都是在回答同一个问题：该往模型的 Question 里放什么——也就是业界常说的上下文问题。在模型能力不变的前提下，喂什么、什么时候喂、按什么顺序喂，全是 Agent 开发者的决策，直接影响最后的模型结果。如果我们要自己做一个 Agent，不妨先思考下面几个问题：

- 任务通常要跑多少轮？—— 5 轮以内，裸消息数组就够用；超过 50 轮，再考虑完整的上下文管理系统。
- 需要跨会话记忆吗？—— 是否上 Memory 系统，文件还是数据库存储。
- 需要拆多个 Agent 吗？—— 上下文真装不下了再上 Multi-Agent，此时还要考虑 Agent 之间是否需要通信。
- 需要对接外部工具吗？—— 默认提供本地最小工具集，按需上 Skill 和 MCP 系统。
- Agent 跑在哪？—— 本地 CLI 还是服务端。
- 用框架还是自研？—— 是否需要精细控制上下文。
- 最后才是考虑用什么模型。

最后的最后，附上概览图：

![agent-question-answer-chat-question](https://blog.peigoz.cn/peigo/2026-12-16-22-59-03.png-to.webp)

## 一点思考

性能优化领域有一句话特别有名——“能缓存的就优先缓存，不能缓存的就延迟加载”。其实和这里的 “Question” 工程有异曲同工之妙。说到底，所谓的 “Question” 工程无非也是针对 Agent 调用的一场性能优化罢了。
