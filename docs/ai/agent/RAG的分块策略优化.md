---
title: RAG 分块策略优化
date: 2026-12-26 18:46:57
tags:
 - AI
isShowComments: true
publish: true
---

## 为什么要分块

RAG 里有一个很容易被低估的环节：文档在送入 Embedding 模型之前，要把它切成小块。很多人随便调一个 `chunkSize = 512`，发现检索效果不稳定，又开始怀疑 Embedding 模型不行。

问题往往不在模型，而在**分块策略**。切得好不好，直接决定检索质量。

分块主要是在解决三个问题：

1. **Embedding 装不下完整文档**。上下文窗口有限，你不可能把一整份 50 页的文档塞进去。你需要找到最相关的那几段，只把它们塞进去。
2. **一个向量对应一个主题**。一块文本如果同时讲部署、监控、回滚和计费，Embedding 出来就是一个“大杂烩”向量，查询“怎么回滚”时它不够精准，查询“部署失败怎么排查”时它又不够聚焦。
3. **检索粒度要适合回答问题**。块太大，召回大量无关内容，浪费上下文；块太小，答案需要的条件、主语和前后文又被切丢了。

所以分块不是在切文本，而是在决定**系统最小能理解和返回的信息单元**。

一个合适的 Chunk 最好同时满足三点：语义基本完整、大小适合检索、带上足够的来源信息。这三个目标经常互相打架，后面所有策略都是在它们之间做取舍。

<img-auto-parallax src="https://blog.peigoz.cn/peigo/image-20261226-202603.png-to.webp" alt="image" />

## 固定大小分块

最直接的办法：按固定长度硬切，比如每 512 个 token 一块。

```txt
Chunk 1: [0, 512)
Chunk 2: [512, 1024)
Chunk 3: [1024, 1536)
```

它的优势很明显：实现简单、结果可预测、处理速度快，适合先跑通 RAG 链路，也适合日志、流水账、连续文本这类结构不明显的素材。

问题也一样明显：**固定长度只保证长度，不保证语义**。一句话可能从中间断开，表格头和表体可能被分到两块，代码的函数签名和函数体也可能天各一方。对于中文，token 切分还可能落在词语中间，读起来会更别扭。

另外，`512` 不是什么 magic number。它只是一个常见起点，实际要看 Embedding 模型的输入上限、文档结构、问题类型和生成阶段能塞多少上下文。

## 递归分块

递归分块是固定大小分块的自然升级：不直接一刀切，而是先找“最自然的边界”。

处理顺序通常是：

1. 先按段落切；
2. 段落还是太大，就按行切；
3. 行还是太大，就按句子切；
4. 最后才按词语或字符硬切；
5. 相邻的小块在不超过上限的情况下重新合并。

```mermaid
flowchart TD
    A["文本超过 chunkSize"] --> B{"能按段落切开？"}
    B -->|能| C["按段落切分"]
    B -->|不能| D{"能按行切开？"}
    D -->|能| E["按行切分"]
    D -->|不能| F{"能按句子切开？"}
    F -->|能| G["按句子切分"]
    F -->|不能| H["按词语或字符硬切"]
    C --> I["合并相邻小块<br/>直到接近 chunkSize"]
    E --> I
    G --> I
    H --> I
```

它的核心思想是：**尽量在自然边界停下，只有实在没办法才动刀**。

但递归分块仍然不是语义分块。它只知道“段落比句子更完整”，不知道这段是在讲部署还是在讲监控。如果一份文档本身没有段落结构，或者所有内容都挤在一个超长段落里，它最后还是会退化成硬切。

中文场景还要特别注意分隔符。很多 splitter 默认优先按空行、换行和空格切，中文没有空格，句子结尾的 `。`、`！`、`？` 反而更可靠。默认配置直接用，切出来的块经常会带着一种“随机断句”的美感。

## 设置 Overlap

Overlap 就是让相邻 Chunk 保留一部分重复内容。比如每块 512 token，重叠 64 token，那么第二块会重复第一块最后 64 token。

它解决的是边界信息丢失：某个关键定义横跨两块，没有重叠时两块都不完整，有一点重叠后，至少其中一块能把这句话拼全。

但 Overlap 不是越多越好：

- **索引膨胀**：重复内容也会被 Embedding，存储和写入成本跟着涨。
- **检索重复**：同一个信息可能被召回多次，挤占 top-k 名额。
- **噪声变多**：重叠太多之后，块与块之间区分度下降，检索结果看起来总是差不多。

实践中可以记住几个原则：

1. **Overlap 是实验变量，不是固定信仰**。10% 到 20% 是常见起点，不是通用答案。
2. **优先在自然边界处理重叠**。能在句子、段落边界切，就不要机械地重复最后 N 个 token。
3. **别用 Overlap 掩盖结构问题**。表格被切坏了、代码函数被拆散了，靠重叠很难救回来，应该先改切分策略。
4. **父子分块和 Overlap 不要叠着乱用**。如果已经用 Parent 补全上下文，Child 再大面积重叠，往往只会得到一堆重复召回。

## 父子分块

父子分块也叫 small-to-big：检索用小块，回答用大块。

- **Child**：切成比较小的检索单元，保证向量足够聚焦。
- **Parent**：保留完整章节或完整段落，用来给生成模型提供上下文。
- 每个 Child 保存 `parentChunkId`，命中 Child 后再把 Parent 取出来。

```mermaid
sequenceDiagram
    participant U as 用户
    participant A as RAG 服务
    participant R as Child 向量索引
    participant P as Parent 文档库
    participant L as 生成模型
    U->>A: 提出问题
    A->>R: 召回相关 Child
    R-->>A: Child + parentChunkId
    A->>P: 根据 parentChunkId 获取 Parent
    P-->>A: 完整章节上下文
    A->>L: Parent + 原始问题
    L-->>A: 回答
    A-->>U: 返回回答
```

它特别适合“答案很短，但依赖条件很多”的场景。比如用户问“这个开关默认开不开”，Child 里只有一句“默认关闭”，Parent 里才有产品版本、适用环境和前置条件。只把 Child 塞给模型，回答很容易丢条件。

落地时有几个细节：

- **Parent 别太大**。一般 Parent 是 Child 的 2-3 倍区间；一个 Parent 如果塞进半个文档，等于把问题换了个位置。
- **多个 Child 命中同一个 Parent 要去重**。否则同一个章节会被重复塞进 Prompt。
- **Child 和 Parent 的更新要保持一致**。文档改了，不能只更新一半，否则会出现 Child 是新内容、Parent 还是旧内容的缝合怪。
- **需要精确引用时保留 Child**。Parent 负责让模型看懂，Child 负责告诉模型答案具体来自哪一句。

Overlap 和父子分块看起来都像“补上下文”，但完全不同：**Overlap 重复文本，父子分块分离检索粒度和返回粒度**。

## 语义分块

语义分块的做法是：先计算相邻句子的 Embedding 相似度，相似度突然下降的地方，大概率是话题切换点，从这里切开。

听起来很聪明，但实际效果经常没有名字那么唬人。

首先，**语义相似度不等于语义边界**。相邻两句相似度高，可能只是都在重复同一个词；相似度低，也可能是一个定义接着一个例子，逻辑上明明应该在一起。列表、FAQ、代码片段尤其容易被误判。

其次，**阈值很依赖 Embedding 模型和语料**。换一个模型，原来的切点可能整体失效。再加上分块时要额外计算 Embedding，成本和工程复杂度都会上升。

所以我的态度是：可以试，但别默认上。普通散文先用递归分块跑基线；只有当文档很长、结构混乱、话题切换明显，而且评估证明递归分块确实漏召回时，再考虑语义分块。

## 上下文增强（块位置摘要）

有些 Chunk 单看内容并没有错，但离开原文就看不懂了。

比如原文是：

> 这个功能默认关闭，只有在开启实验模式后才会生效。

切出来之后，“这个功能”到底是谁、在哪个版本生效，全丢了。检索时向量不知道它在讲什么，生成时模型也不敢确定答案。

上下文增强就是给 Chunk 补上这些信息，常用做法是两层增强加一步组合落库：

1. **优先用确定性元数据**：文档标题、章节路径、URL、版本、日期、页码。成本最低，应该默认做。

    ```js
    // 文档标题层级：## 功能开关 → ### 实验模式 → #### 默认值
    const chunk = {
      text: "这个功能默认关闭，只有在开启实验模式后才会生效。",
      metadata: {
        h2: "功能开关",
        h3: "实验模式",
        h4: "默认值",
        source: "deploy-guide.md",
      },
    }

    // 用标签隔开标题路径与原文，metadata 仍单独存一份供过滤和引用
    const headingPath = ["h2", "h3", "h4"]
      .map((level) => chunk.metadata[level])
      .filter(Boolean)
      .join(" > ")

    const contextualText = [
      `<metadata>${headingPath}</metadata>`,
      `<chunk>${chunk.text}</chunk>`,
    ].join("\n")
    ```

2. **局部上下文摘要**：让 LLM 根据整篇文档，为当前 Chunk 生成一句“这段内容在讲什么、属于哪个主题”的简短说明。这里注意摘要只负责定位，原始 Chunk 才是事实来源。LLM 生成上下文时也可能编，原文必须保留。

    ```txt
    <summary>
    出自《部署指南》「功能开关 / 实验模式」，说明 v2.4 里实验模式相关开关的默认值。
    </summary>
    ---
    <chunk>
    这个功能默认关闭，只有在开启实验模式后才会生效。
    </chunk>
    ```

3. **组合后建立索引**：把上下文和原始 Chunk 拼在一起做 Embedding，有条件的话也一起做 BM25 索引。

Anthropic 的 [Contextual Retrieval](https://www.anthropic.com/research/contextual-retrieval) 就是这步组合落库的典型做法：给每个 Chunk 前置一段约 50 到 100 token 的局部上下文，再分别用于 Embedding 和 BM25。他们在自己的测试集上，把 top-20 检索失败率从 5.7% 降到了 3.7%；叠加 Contextual BM25 后降到了 2.9%。这是特定数据集上的结果，不是通用承诺，但足够说明“块离开文档后缺上下文”是一个真实问题。

LLM 摘要生成落地有两个细节：

- **Prompt 指令**：上下文摘要不是“文档级摘要”，而是“块级定位锚点”。需要强调“将该块置于整个文档上下文中以改进搜索检索”，而非“请总结这段文字” / “提供背景信息”这种模糊指令。
- **传入原文对照**：必须传入 WHOLE_DOCUMENT（利用 Prompt Caching 降本），让 LLM 基于全文精准定位。而不是只给 Chunk 让 LLM 猜上下文。
- **限制生成字符**：限制在 50-100 token，只保留定位性信息（章节、实体、时间、因果关系）。避免长篇大论。

```txt
<document>{{WHOLE_DOCUMENT}}</document>
这是我们希望置于整个文档上下文中的块：
<chunk>{{CHUNK_CONTENT}}</chunk>
请提供一个简短的上下文（50-100 token）之间，以便将该块置于整个文档中，从而改进块的搜索检索。仅回答简短的上下文，不要回答其他任何内容。
```

::: tip 图片检索增强
为图片生成上下文摘要，思路和文本 Chunk 一样：图片离开原文也会丢上下文，单看一张曲线图，不知道它出自哪份报告、哪个小节，坐标轴和峰值在说什么。

让多模态模型结合整篇文档为每张图生成一段简短说明（标题路径 + 图在讲什么 + 关键结论），把摘要和图片一起建索引；检索时用摘要召回，命中后把「摘要 + 原图」一起交给生成模型。边界规则也一致：摘要只负责定位，原图才是事实来源，别拿摘要替代图片；图片量大时先用图注、alt、标题路径这类确定性元数据兜底，再按需调模型并缓存结果。
:::

## 结构感知切分

如果文档本身有结构，就别假装它是一串裸文本。

Markdown 可以按标题层级切成 Section，再在 Section 内部递归分块；HTML 可以利用标签和 DOM 结构；PDF 则要先尽量保留页面、标题和表格位置。核心原则是：**优先尊重作者写下来的边界**。

不同内容的处理方式也不一样：

| 内容类型 | 优先边界 | 注意事项 |
| --- | --- | --- |
| 普通散文 | 段落、句子 | 避免把条件句和结论拆开 |
| Markdown / HTML | 标题、Section、段落 | 把标题路径写进 metadata |
| 表格 | 行组 | 表头要重复，不能只有表体 |
| 代码 | 函数、类、模块 | 尽量保留签名、注释和依赖关系 |
| PDF | 页面、章节、表格 | 先解决提取乱码和阅读顺序问题 |

表格尤其容易被普通 splitter 切坏。更好的做法是把表格识别出来，按行分组；如果一张表太长，就拆成多个块，但每个块都带上表头，否则“2026 年营收”这一列脱离表头之后毫无意义。

代码也不适合直接套普通文本分块。函数签名、函数体和注释拆到不同 Chunk 里，检索到的内容往往既不能读也不能改。这种情况应该按 AST 或者至少按函数、类边界切分。

结构感知不是“用了 Markdown splitter 就结束了”。很多 splitter 只是按标题字符递归切分，并不真正理解表格、代码块和跨段落引用。复杂的文档仍然需要单独处理。

## LangChain 的 splitter

LangChain 的文本切分器主要在 `@langchain/textsplitters` 包里，常见的有这么几类：

| Splitter | 用途 | 适合场景 |
| --- | --- | --- |
| `RecursiveCharacterTextSplitter` | 按分隔符递归切分，默认按字符计数 | 通用文本的默认起点 |
| `TokenTextSplitter` | 按 token 窗口切分 | 需要严格控制模型输入长度 |
| `MarkdownTextSplitter` | 利用 Markdown 结构切分 | 标题层级清晰的文档 |
| `RecursiveCharacterTextSplitter.fromLanguage()` | 使用语言相关的分隔符 | 代码文本，但不等同于 AST |

示例：

```ts
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters"

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 800,
  chunkOverlap: 120,
  separators: [
    // 内置 markdown 分隔符不包含 H1，手动加下
    "\n# ",
    ...RecursiveCharacterTextSplitter.getSeparatorsForLanguage('markdown'), 
  ],
})

const chunks = await splitter.createDocuments(
  [markdown],
  [{ source: "deploy-guide.md", section: "部署" }]
)
```

::: warning
`RecursiveCharacterTextSplitter` 默认按**字符数**计算，不是 token。
`LangChain splitter` 大部分情况能把基线做好，但业务里的表格、代码、章节关系和元数据，还是得自己处理。
:::

## 其他

### LLM-Based 分块

让 LLM 决定在哪里切，或者直接生成结构化 Chunk。灵活度最高，理论上也最懂上下文，但成本、延迟和不确定性都很高：同一份文档跑两次，切点可能不一样；文档更新后还要重新调模型；模型也可能给出看起来合理、实际上切错边界的结果。

它适合小批量、高价值、结构特别复杂的文档，不适合当所有 RAG 系统的默认方案。真要用，也要把输出约束住，并缓存结果。

### AST-based chunking

代码场景可以基于 AST 按函数、类、模块切分，比按行硬切靠谱得多。但在 coding agent 里，越来越多的产品干脆不检索代码，直接用 `grep`、`glob` 和选择性读文件。

原因不是向量检索一定不行，而是代码本身有明确结构，调用链、import、类型定义都可以用确定性工具导航；代码又频繁变化，重建索引的成本很高。**能用确定性工具精确定位时，没必要先做一层语义搜索。**

AST 也不是银弹。动态语言、生成代码、跨文件引用和宏模板都会增加难度，通常还要配合调用图、符号表一起用。

### Late chunking

传统做法是先分块再分别 Embedding，每块都看不到全文。[Late chunking](https://arxiv.org/abs/2409.04701) 反过来：先用长上下文 Embedding 模型编码整篇文档，再对每个 Chunk 对应的 token 向量做 pooling，得到带有全文上下文的块向量。

它解决了“分块之后才看上下文”的问题，但要求模型支持长输入，并且能拿到 token 级向量；不是所有 Embedding 服务都暴露这种能力。属于值得关注、但部署门槛更高的方案。

## 索引生命周期

分块方案定了，还要考虑更新：

- 用稳定 ID 标识 Chunk，避免每次重建索引时全量换一遍。
- 用内容 hash 判断哪些块需要重新 Embedding。
- 文档删除时，Child 和 Parent 要一起清理。
- 页眉、页脚、重复导航等噪声最好在分块前清掉。

很多 RAG 系统刚上线时效果不错，文档迭代几次后开始返回旧内容，问题通常不在检索算法，而在索引更新没做完整。

## 怎么选

先看一个反直觉的基准。PremAI 汇总的 [FloTorch 2026 测试](https://www.premai.io/blog/rag-chunking-strategies-the-2026-benchmark-guide/) 覆盖 50 篇学术论文、约 90 万 token，固定使用同一套 Embedding 和生成模型，并给每种策略相近的上下文预算，比较的是端到端回答准确率：

| 策略 | 端到端准确率 |
| --- | --- |
| 递归分块 512 token | 69% |
| 固定大小 512 token | 67% |
| 语义分块 | 54% |

这组数字只覆盖单一策略；父子分块、结构感知、上下文增强属于组合方案，收益要靠自己的端到端评估来定。

语义分块垫底的原因很实际：切出来的块平均只有 43 token，每个 chunk 包含的上下文太少，模型没法做出准确回答。

**默认从递归分块开始**，别因为语义分块听起来更高级就优先选它。递归分块赢在边界合理、成本低、结果稳定；语义分块只有在话题边界明显、块大小有下限、并且端到端评估证明有效时才值得上。

实际项目里，我的默认组合基本是：**通用文本先跑递归分块基线**；有明确结构时按结构切 Section，再在 Section 内递归分块；建好数据集做评估，上下文完整度不够再上父子分块。语义分块、LLM 分块这些方案，等基线评估证明不够用了再上。

```mermaid
flowchart TD
    A["通用文本：递归分块跑基线"] --> B{"有明确结构？"}
    B -->|有| C["按结构切 Section<br/>再在 Section 内递归分块"]
    B -->|没有| D["建好数据集做评估"]
    C --> D
    D --> E{"上下文完整度不够？"}
    E -->|是| F["叠加父子分块"]
    E -->|否| G["保持基线"]
    D --> H{"基线评估不够用？"}
    H -->|是| I["再试语义分块 / LLM 分块"]
```

![image-20261226-203531](https://blog.peigoz.cn/peigo/image-20261226-203531.png-to.webp)

## 小结

分块没有银弹，它本质上是三个目标之间的权衡：**检索要精准、上下文要完整、工程成本要可控**。真正决定方案好坏的，不是分块算法有多复杂，而是它有没有让你的检索器稳定找到回答所需的那段信息。

::: info 参考资料

- [LangChain：Chunk documents for retrieval](https://docs.langchain.com/oss/javascript/langchain/chunking)
- [LangChain：RecursiveCharacterTextSplitter](https://docs.langchain.com/oss/javascript/integrations/splitters/recursive_text_splitter)
- [Anthropic：Contextual retrieval in AI systems](https://www.anthropic.com/research/contextual-retrieval)
- [cAST: AST-Based Chunking for Code RAG - arXiv](https://arxiv.org/html/2506.15655v1)
- [RAG Chunking Strategies: The 2026 Benchmark Guide - PremAI](https://blog.premai.io/rag-chunking-strategies-the-2026-benchmark-guide/)
:::
