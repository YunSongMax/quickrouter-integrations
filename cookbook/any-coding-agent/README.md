# Claude Code、Cursor、Codex CLI、OpenCode 和 Cline 接入 QuickRouter

OpenAI 兼容客户端通常填写 `https://api.quickrouter.ai/v1`。Claude Code 的 Anthropic Base URL 填 `https://api.quickrouter.ai`，客户端会追加 `/v1/messages`。Codex CLI 使用 Responses，即使同一个模型已跑通 Chat Completions，也要单独核对模型和令牌分组能否调用 `/v1/responses`。

**核验日期 2026-11-30（北京时间）。** 对照了五个客户端的公开配置文档、QuickRouter 公开模型目录与排错页。仓库测试使用离线夹具。各客户端的实际模型、线路、Agent 工具与流式能力需在自己的环境验收。本文由 QuickRouter 维护团队编写。

| 客户端与配置入口 | 最小配置 | 首条验证与排错 |
|---|---|---|
| Claude Code · 启动终端 | `ANTHROPIC_BASE_URL=https://api.quickrouter.ai`，`ANTHROPIC_AUTH_TOKEN` 取 QuickRouter Key，使用支持 Messages 的 Claude 模型 | 用 `/status` 查看鉴权来源，再验一次 `POST /v1/messages`。[Claude Code 401](https://quickrouter.ai/errors/claude-code/api-error-401) |
| Cursor · Settings → Models | 在当前版本提供 **Override OpenAI Base URL** 时填 `https://api.quickrouter.ai/v1`，OpenAI API Key 填 QuickRouter Key，选目标模型 ID | 先验所选 Chat 模型。Agent 的工具调用和流式另外验收，Tab 补全由 Cursor 提供。[无法连接模型提供商](https://quickrouter.ai/errors/cursor/unable-to-reach-model-provider) |
| Codex CLI · 用户级 `config.toml` | 自定义 `model_provider`，`base_url=https://api.quickrouter.ai/v1`，`wire_api="responses"`，`env_key="QUICKROUTER_API_KEY"` | 先在同一终端运行单轮文本任务，核对 `POST /v1/responses`。[config.toml 排错](https://quickrouter.ai/errors/codex/config-toml-error) |
| OpenCode · `opencode.json` 或 `opencode.jsonc` | V2 用 `providers`、`package`、`settings.baseURL=https://api.quickrouter.ai/v1`；V1 用 `provider`、`npm`、`options.baseURL` | 用同一 Key 查 `/v1/models`，核对配置键与实际发送模型 ID，并复测请求。[model_not_found 排查](https://quickrouter.ai/errors/opencode/model-not-found) |
| Cline · VS Code 扩展设置 | 选择 **OpenAI Compatible**，Base URL 填 `https://api.quickrouter.ai/v1`，填写 QuickRouter Key 和实际模型 ID | 先验证连接和聊天，再验工具。若配置了不同的 Plan/Act 模型，分别检查。[Cline 配置与排错](https://doc.quickrouter.ai/docs/tutorial-cline.html) |

## 可复制配置

### Claude Code

在已安全设置 `QUICKROUTER_API_KEY` 的同一终端启动。示例使用 Bearer。先用 `/status` 核对最终地址和凭据来源，留意用户或项目设置覆盖。

~~~bash
ANTHROPIC_BASE_URL=https://api.quickrouter.ai \
ANTHROPIC_AUTH_TOKEN="$QUICKROUTER_API_KEY" \
claude
~~~

### Codex CLI

先备份用户配置，把以下字段合并至 `~/.codex/config.toml`。公开目录列出 `gpt-6-sol` 的 Responses 端点，调用仍需相应令牌分组。QuickRouter 2026-09-28 的历史原生 CLI 记录覆盖单轮文本，当前使用时单独复验工具、长会话和 SSE。

~~~toml
model = "gpt-6-sol"
model_provider = "quickrouter"

[model_providers.quickrouter]
name = "QuickRouter"
base_url = "https://api.quickrouter.ai/v1"
env_key = "QUICKROUTER_API_KEY"
wire_api = "responses"
~~~

### OpenCode V2

用自己令牌可访问的 Chat 模型替换示例 ID。这里 `coder` 是 OpenCode 选择名，`modelID` 是发送给网关的 ID。

~~~json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "quickrouter/coder",
  "providers": {
    "quickrouter": {
      "env": ["QUICKROUTER_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "https://api.quickrouter.ai/v1" },
      "models": { "coder": { "modelID": "deepseek-v4.1-flash" } }
    }
  }
}
~~~

V1 的同等配置使用 `provider.quickrouter.npm="@ai-sdk/openai-compatible"`、`options.baseURL`、`options.apiKey="{env:QUICKROUTER_API_KEY}"`，并用实际 ID 作为 `models` 的键。用 `opencode --version` 核对版本，检查项目配置是否覆盖用户配置。

## 验收顺序

1. 在 [模型目录和分组报价](https://quickrouter.ai/pricing) 确认 ID 与协议，再核对令牌访问范围。保存脱敏请求路径、状态和返回模型。
2. 先从单轮文本开始。按项目需求分别验收流式终态、工具结果回传和 Agent 写文件等能力。初次试验使用空目录或测试仓库。
3. `401` 检查 Key、加载位置和鉴权头。路径出现 `/v1/v1` 时回到客户端 Base URL；`model_not_found` 核对模型 ID、配置覆盖与令牌分组。

[协议与配置来源](../SOURCES.md) · [Claude Messages 夹具与验证](../claude-messages-gateway/) · [迁移与对账](../openrouter-migration/)
