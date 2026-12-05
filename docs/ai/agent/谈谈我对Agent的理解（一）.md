---
title: 谈谈我对Agent的理解（一）
date: 2026-12-05 17:49:19
tags:
 - AI
isShowComments: true
publish: true
---

## 序言

这篇主要讲 Agent 调用相关的理解，下篇会讲一讲调用之外 Harness 相关的内容。

## 正文

近期在做 Agent 相关的研究和实践，结合自己对AI的理解，谈谈我对Agent的理解。在我看来目前的 Agent 用一个公式来表达就是： `Answer = Chat(Question)`，这里的 Question 包含了所有提供给模型的文本。
根据这个公式可以知道，Chat 函数即模型本身是厂家出厂即训练好的，如果我们不微调模型（即改变 Chat 函数行为）的情况下希望得到的 Answer 是我们所期望的，那么就只能从改变 Question 本身出发。而整个 Agent 工程，其实就是围绕着这个 Question 作为出发点而来的。而在包裹在 Answer 之外的 `try-catch`，便是 Harness 的工程，这个我们单独展开，下面我谈谈我对修改 Question 的理解。

## "Question" 工程

 Question 公式，就是 `Question = Prompt + Tools + Knowledge + Memory + Context`的修改，而整个 Question 修改，不外乎一个词 —— “动态加载”。这里的动态加载包含两层含义：
    1. 延迟加载：在调用的开始，能不加载的就先不加载，减少 Token 使用。
    2. 动态搬运：在调用的过程，动态加载模型所需的信息，也包含把模型不需要的动态剔除。
总而言之，我们需要**让模型在正确的时间，看到正确的信息**。

### Prompt

 动态加载 Prompt，这里有两个工程实现:

  1. 根据不同的场景动态组装 Prompt，这里可以自己手动实现，当然也可以用 `@langchain/core/prompts` 包里面的 `PromptTemplate, PipelinePromptTemplate` 等 API。
  2. Skill：是的，Skill的本质便是动态加载 Prompt。
