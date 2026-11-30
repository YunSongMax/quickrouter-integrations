# Claude Messages 网关：先验证文本，再验证工具回合与 SSE

将 Claude Code 的 Anthropic Base URL 填为 `https://api.quickrouter.ai`。下面的直接 HTTP 请求发送到 `POST https://api.quickrouter.ai/v1/messages`，携带 Bearer 和 `anthropic-version: 2023-06-01`。先选择令牌分组可访问的 Messages 模型，逐项验收文本、工具回合和流式终态。 [Claude Code 用例](https://quickrouter.ai/use-cases/claude-code-api) · [401 排查主答](https://quickrouter.ai/errors/claude-code/api-error-401)

核验日期为 2026-11-30（北京时间）。公开文档及目录已核对，HTTP、工具回合和 SSE 验证使用离线夹具。

## 最小验证

Node.js 20.3 及以上。无参数扩展时只打印计划，添加 `--live` 才发送请求。先在本机安全设置 `QUICKROUTER_API_KEY` 和 `QUICKROUTER_CLAUDE_MODEL`，从 [报价与分组](https://quickrouter.ai/pricing) 查合适的模型，例如有权限的 `claude-sonnet-4-6` Messages 线路。实测可能计费，其中工具回合最多发两次。脚本不会执行外部工具，只返回固定的本地夹具标记。

~~~bash
node cookbook/claude-messages-gateway/probe.mjs text
node cookbook/claude-messages-gateway/probe.mjs text --live
node cookbook/claude-messages-gateway/probe.mjs tools --live
node cookbook/claude-messages-gateway/probe.mjs stream --live
~~~

| 检查 | 通过证据 |
|---|---|
| 单轮文本 | HTTP 成功，收到文本标记 `QR_COOKBOOK_OK` 与 `stop_reason=end_turn` |
| 工具回合 | 首轮 `stop_reason=tool_use`，请求包含工具 JSON Schema。原样保留 assistant 内容块，下一条 user 的第一个块发 `tool_result`，`tool_use_id` 绑定首轮 ID。第二轮收到标记和 `end_turn` |
| 文本 SSE | `content-type: text/event-stream`，有 `message_start`、完整内容块、给出停止原因的 `message_delta`、`message_stop` |
| 错误与中断 | 遇到 SSE `error` 或缺失 `message_stop` 即标失败，即使 HTTP 200。见到 `tool_use` 结束时仍需下一轮。聚合用量时保留最后的累计计数 |

初次排 401 时在启动 Claude Code 的同一环境检查 Key 是否已设置，核对 `/status`、实际 Base URL 和鉴权来源。Claude Code 的 `ANTHROPIC_AUTH_TOKEN` 对应 Bearer，`ANTHROPIC_API_KEY` 对应 `x-api-key`。若直发 Messages 成功、客户端仍失败，检查进程环境或设置覆盖。排错时只记录脱敏请求信息。

[Claude Code 网关官方说明](https://code.claude.com/docs/en/llm-gateway-connect) · [工具回合](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls) · [SSE 事件](https://platform.claude.com/docs/en/build-with-claude/streaming)
