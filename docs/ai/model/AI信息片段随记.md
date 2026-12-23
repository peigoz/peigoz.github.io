---
title: AI 信息片段随记（持续更新中...）
date: 2025-08-19 23:47:15
tags:
  - AI
isShowComments: true
publish: true
---

## 模型信息

- 国外主流通用模型：Gemini、Claude、ChatGPT、Grok
- 国内主流通用模型：DeepSeek、Qwen、GLM、Kimi、Hy4、MiniMax、Mimo、Seed、Step
- 意图检测模型：Jev、Laya、Kev、SetFit
- 文字提取模型：Gliner、OpenLID（语言识别）
- 向量模型：bge-m3、 qwen3-embedding:0.6b、nomic-embed-text（非中文）、gte-large-zh、bge-large-zh-v1.5、m3e-base、tao8k
- Rag 重排小模型： 基于 Electra 架构的模型 、Bge Reranker、Voyage、Cohere、Jina Reranker、
- 文档解析模型：OXR
- 语音识别：Azure、SenseVoiceSmall
- 语音合成：F5-TTS、火山引擎
- 图像类：Real-ESRGAN、LaMa
- 时序类：Chronos-Bolt（销量流量预测）
- 视频合成模型：Seedance、Kling、Magi-2、MiniMax、Wan 等
- 本地可以用 ollama，企业部署一般使用 vllm。
- 工作流： dify、coze、n8n 等智能体工作流平台
- AI 绘图领域：Stable Diffusion、 Black Forest Labs 团队的 FLUX 、智谱清言的 CogView 模型以及快手的可灵 AI
- 海外文件存储和 CDN：Bunny.net
- 模型社区：[hugginFace](https://huggingface.co/models?sort=trending)、[modelscope](https://www.modelscope.ai/models)
- 个人本地部署模型：Bonsai

## 中文向量模型

TOP@n 表示前 n 个结果中相关检索的正确性：  
![中文向量模型对比](https://blog.peigoz.cn/peigo/2025-08-19-23-49-01.png-to.webp)

## Agent 长期记忆

- vectorize-io/hindsight：[https://hindsight.vectorize.io](https://hindsight.vectorize.io/)
- claude-mem：[https://docs.claude-mem.ai/introduction](https://docs.claude-mem.ai/introduction)

## 常用 API 服务

- Azure：[https://portal.azure.com](https://portal.azure.com/#home) —— 微软云服务平台，常用来申请 Azure OpenAI 等模型 API 资源
- Bunny：[https://bunny.net](https://bunny.net/) —— 海外文件存储与 CDN 服务，适合放图片、静态资源

### 文档解析 API 服务

- MinerU：[https://mineru.net](https://mineru.net/) —— 把 PDF 等文件转成可检索的 Markdown 文本
- SoMark：[https://docs.somark.cn/documentation](https://docs.somark.cn/documentation) ——把 PDF 等文件转成可检索的 Markdown 文本，使用 OXR 模型
- DocLing：[https://docling.cn/docling](https://docling.cn/docling/) —— 把 PDF 等文件转成可检索的 Markdown 文本，支持直接模型语义分块作为 RAG 召回使用

### WebSeach API 服务

- Serper：[serper.dev](https://serper.dev/) —— Google 搜索 API，把搜索结果以结构化数据返回给程序
- Tavily：[tavily.com](https://tavily.com/) —— 面向 LLM / Agent 的搜索 API，返回适合喂给模型的网页摘要
- 博查：[open.bochaai.com](https://open.bochaai.com/) —— 国内搜索 API，为大模型和 RAG 应用提供中文网页检索结果

## 常用业务组件

- 图数据库：Neo4j
- 向量数据库：Milvus、PgVector、Sqllite（轻量）、Chroma（轻量）
- 关系型数据库：Mysql、PostgreSql(支持向量检索)
- 非关系型数据库： MongoDB
- 全文检索数据库：ElasticSearch
- 缓存中间件：Redis
- 对象存储： Minio、RustFS、云 OSS 服务
- 消息队列：RabbitMQ

## 相关框架

- Agent 全链路检测方案：LangSmith、LangFuse、OpenTelemetry.
![Agent 全链路检测方案](https://blog.peigoz.cn/peigo/2026-09-19-19-01-41.png-to.webp)
- Agent 长期记忆方案：Mem0、Claude-mem

## 知识库方案

AgentRAG（传统方式解决多跳） VS LLMWiKi（提前编译知识库解决多跳） VS GraphRAG(知识图谱) VS SAG2（关键词检索，多跳）

传统方式检索路径：

- 路径：问题重写 （可选）=> 关键词 BM25 + 向量化检索 => RRF 加权融合 + Rerank 重排
- 强专业领域： 可加上 HyDE 假设文档检索

### 指标评估

![RAG 指标评估](https://blog.peigoz.cn/peigo/2026-11-19-19-11-06.png-to.webp)
