---
title: LetAiCode 已正式改名为来塔API
description: LetAiCode 正式更名为来塔API。只是换了名字，账号、余额、API Key 和接口地址都不变。顺便介绍一下来塔API 是什么、怎么用。
date: 2026-12-29
category: 公告
tags: [LetAiCode, 来塔API, 改名公告]
pinned: true
recommended: true
---

LetAiCode 从今天起正式更名为**来塔API**。如果你是搜索 LetAiCode 找到这里的，没有走错，来塔API 就是原来的 LetAiCode。

> 老用户不需要做任何操作。账号照常登录，余额和 API Key 照常使用，已经配置好的工具也不用改。

## 改名前后有什么变化

| 项目 | 改名前 | 改名后 |
| --- | --- | --- |
| 名称 | LetAiCode | 来塔API |
| 账号与余额 | 不变 | 不变 |
| API Key | 不变 | 继续有效 |
| 接口地址 | 不变 | 已有配置不用改 |

变的只有名字。网站上、邮件里以后看到的都是“来塔API”。

## 来塔API 是什么

来塔API 是一个大模型 API 中转服务。一个账号、一套 API Key，就可以统一接入 Codex、Claude Code、Gemini 和生图模型，文本理解、复杂推理和图片生成都在同一个平台完成。

你不需要分别去各家注册和充值，也不用为每个模型单独维护一套配置。

## 可以用来做什么

- **写代码**：在 Claude Code、Codex 这类编程工具里直接使用。
- **接入自己的应用**：通过统一的 API，把大模型接进你的产品和自动化工作流。
- **日常使用**：智能问答、内容创作、资料分析和推理。
- **图片生成**：用图片模型生成图片。

## 怎么计费

按模型的实际用量计费，不同模型的单价不同，具体价格见[模型与定价](/model-pricing)。

- 每一笔消耗都有账单明细和用量记录可查。
- 可以给每个 API Key 单独设置额度上限，多人或多个项目共用账号时更好控制。
- 消耗满 200 元可以申请发票。

## 三步开始使用

1. [注册账号](/register)。
2. 在控制台创建一个 API Key。
3. 按[使用文档](/docs)配置你的工具。

各个模型的接口地址如下：

| 模型 | 接口地址 |
| --- | --- |
| Claude | `https://api.callyouai.com/claude` |
| Codex | `https://api.callyouai.com/codex` |
| Gemini | `https://api.callyouai.com/gemini` |

以 Claude Code 为例，设置两个环境变量就可以了：

```bash
# 把 Key 换成你在控制台创建的 API Key
export ANTHROPIC_BASE_URL="https://api.callyouai.com/claude"
export ANTHROPIC_AUTH_TOKEN="你的 API Key"
```

其他工具的配置方法见[使用文档](/docs)。

## 常见问题

### 我需要重新注册吗？

不需要。原来的账号、密码和余额都在，直接登录就行。

### 原来的 API Key 和配置要改吗？

不用改。API Key 继续有效，接口地址也没有变化。

### 遇到问题找谁？

可以在站内联系客服，我们会帮你处理接入和使用中的问题。
