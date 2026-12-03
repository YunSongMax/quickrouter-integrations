# Cookbook 协议与配置来源

核验日期为 2026-11-30（北京时间）。本页记录公开文档和 QuickRouter 排错入口。客户端能力、令牌权限和账单以实际运行时为准。Cookbook 的夹具独立验证请求、解析与计量逻辑，历史线上记录注明原验证日期。

## Coding Agent 配置

| 客户端 | 已核对的配置与边界 | 一手资料与 QuickRouter 排错 |
|---|---|---|
| Claude Code | `ANTHROPIC_BASE_URL` 填 `https://api.quickrouter.ai`。客户端附加 `/v1/messages`。`ANTHROPIC_AUTH_TOKEN` 对应 Bearer，`ANTHROPIC_API_KEY` 对应 `x-api-key`。在同一终端启动、用 `/status` 检查地址与鉴权来源，留意设置文件覆盖。 | [Claude Code 网关文档](https://code.claude.com/docs/en/llm-gateway-connect) · [401 排查](https://quickrouter.ai/errors/claude-code/api-error-401) · [QuickRouter Messages 用例](https://quickrouter.ai/use-cases/claude-code-api) |
| Cursor | 在具备 OpenAI Base URL 覆盖功能的版本中填写 `https://api.quickrouter.ai/v1`，并设置 QuickRouter Key、目标模型 ID。先验收所选 Chat 模型。Agent 的工具与流式单独复测，Tab 补全使用 Cursor 内置模型。 | [Cursor 自带 Key 文档](https://cursor.com/help/models-and-usage/api-keys) · [QuickRouter Base URL 配置](https://quickrouter.ai/tutorials/cursor-openai-base-url) · [提供商不可达排查](https://quickrouter.ai/errors/cursor/unable-to-reach-model-provider) |
| Codex CLI | 用户级 `config.toml` 中 `model_provider` 对应 `model_providers` 自定义键，`base_url` 带 `/v1`，`env_key` 引用变量名。现行 `wire_api` 只有 `responses`，模型和分组都需支持 `/v1/responses`。Chat 上游需另配协议转换。QuickRouter 的 2026-09-28 记录仅覆盖 macOS 26.3、CLI `0.158.0-alpha.2.1` 与 `gpt-6-sol` 原生 Responses 单轮文本。 | [OpenAI 配置参考](https://developers.openai.com/codex/config-reference) · [QuickRouter Codex 证据与原生配置](https://doc.quickrouter.ai/docs/tutorial-codex.html) · [config.toml 排错](https://quickrouter.ai/errors/codex/config-toml-error) |
| OpenCode | V2 使用 `providers`、`package`、`settings.baseURL`，`models` 的键用于选择，可用 `modelID` 指定发往网关的值。V1 使用 `provider`、`npm`、`options.baseURL`，`options.apiKey` 可引用环境变量。两种配置都先核对自己的版本、项目级覆盖和模型 ID。 | [OpenCode V2 Providers](https://opencode.ai/docs/providers/) · [OpenCode V1 Providers](https://opencode.ai/v1/docs/providers/) · [model_not_found 排查](https://quickrouter.ai/errors/opencode/model-not-found) |
| Cline | 选择 `OpenAI Compatible`，填 `https://api.quickrouter.ai/v1`、QuickRouter Key 和实际模型 ID。先验证聊天，工具与模型能力按实际项目另验。 | [Cline OpenAI Compatible](https://docs.cline.bot/provider-config/openai-compatible) · [QuickRouter Cline 配置及排错](https://doc.quickrouter.ai/docs/tutorial-cline.html) |

同日 QuickRouter 公共目录列出 `gpt-6-sol` 的 Chat Completions 和 Responses 端点，以及 `deepseek-v4.1-flash`、`claude-sonnet-4-6` 的 Chat Completions 和 Messages 端点。目录只显示模型入口，具体分组与令牌权限需单独核对。 [公开模型目录](https://quickrouter.ai/api/model-pricing?ids=gpt-6-sol,deepseek-v4.1-flash,claude-sonnet-4-6)

## 路由与结算

- OpenRouter `provider.order` 为当前模型指定供应商顺序，`allow_fallbacks` 控制额外候选供应商的回退，符合条件的私有端点仍可能参与。`models` 是模型层回退列表。迁移前记下两者承担的业务要求，目标侧独立配置 Key、模型、令牌分组与应用回退。 [Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection) · [Model Fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks) · [QuickRouter 迁移检查表](https://quickrouter.ai/compare/openrouter-vs-quickrouter)
- OpenRouter 可用生成 ID 查询请求用量和费用字段。比较两边时同时记录实际模型、供应商或分组、币种、失败尝试、重试和账单实扣。对外估价按当前目标分组和费用口径。 [OpenRouter Generation API](https://openrouter.ai/docs/api/api-reference/generations/get-generation) · [OpenRouter Cookbook](https://github.com/OpenRouterTeam/docs/blob/main/cookbook/administration/usage-accounting.mdx) · [QuickRouter 价格](https://quickrouter.ai/pricing) · [费用计算器](https://quickrouter.ai/tools/api-price-calculator)
- Anthropic Messages 中 `input_tokens`、`cache_read_input_tokens` 与 `cache_creation_input_tokens` 分属三类输入。缓存写入有期限细分时，用明细替代其合计一次，按该线路实际价格计费。 [Anthropic Prompt Caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- OpenAI Chat 的 `prompt_tokens` 包含 `prompt_tokens_details.cached_tokens`。Responses 的 `input_tokens` 包含 `input_tokens_details.cached_tokens`。支持缓存写入的 Responses 用量会报告 `cache_write_tokens`，按该口径再从普通输入扣除一次，TTL 明细加总至写入合计。Chat API 也可返回缓存写入字段，兼容线路用自己的计量规则复核。 [OpenAI Chat 参考](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/list/) · [OpenAI Prompt Caching](https://developers.openai.com/api/docs/guides/prompt-caching)

## Claude Messages 工具调用与流式

- 首个回复若以 `tool_use` 停止，保留完整的 assistant 内容块，下一条 user 消息开头放 `tool_result`，其 `tool_use_id` 对应原调用 ID。多工具结果同样先于该 user 消息中的文字。 [Anthropic Handle Tool Calls](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)
- SSE 按 `message_start`、内容块事件、`message_delta`、`message_stop` 复核，允许穿插 `ping`。聚合工具参数时等内容块结束再解析。`message_delta.usage` 为累计值，记录最后一次可用累计值。流中 `error` 或在 `message_stop` 前断开应标失败，即使 HTTP 响应为 200。`tool_use` 需要完成下一轮，不能用首轮流结束作为任务完成的证据。 [Anthropic Streaming Messages](https://platform.claude.com/docs/en/build-with-claude/streaming)
