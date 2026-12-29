# QuickRouter 中文工作流与客户端接入示例

提供可导入的中文 n8n 模板、原生客户端配置、合成输入、截图和真实结果。模板免费，API 按实际用量计费；首次验证保留合成样例。Key 只保存在自己的私密凭据中。

**Resources:** [QuickRouter API Gateway](https://quickrouter.ai) · [Live Model Catalog & Pricing](https://quickrouter.ai/models) · [QuickRouter Switch One-Click Setup (19 Clients)](https://doc.quickrouter.ai/docs/tutorial-quickstart-tool.html) · [Antigravity & Client Setup Docs](https://doc.quickrouter.ai/docs/tutorial-antigravity.html)

## Official & Community Ecosystem

| Integration | Install or source | Upstream status |
| --- | --- | --- |
| Vercel AI SDK | [`quickrouter-ai-sdk-provider` on npm](https://www.npmjs.com/package/quickrouter-ai-sdk-provider) · [Source](https://github.com/YunSongMax/quickrouter-ai-sdk-provider) | Community provider package published. [Vercel documentation PR #25791](https://github.com/vercel/ai/pull/25791) is open. |
| LangChain Python | [`langchain-quickrouter` on PyPI](https://pypi.org/project/langchain-quickrouter/) · [Source](https://github.com/YunSongMax/langchain-quickrouter) | `ChatQuickRouter` is listed in the [LangChain provider directory](https://docs.langchain.com/oss/python/integrations/providers/all_providers). |
| QuickRouter MCP Server | [`quickrouter-mcp-server` on npm](https://www.npmjs.com/package/quickrouter-mcp-server) · [Source](https://github.com/YunSongMax/quickrouter-mcp-server) | Local stdio server for model discovery, group pricing, text-token estimates and chat. |
| n8n Community Node | [`n8n-nodes-quickrouter` on npm](https://www.npmjs.com/package/n8n-nodes-quickrouter) · [Source](https://github.com/YunSongMax/n8n-nodes-quickrouter) | Community node for Chat Completions and model discovery. Published with npm provenance. |
| Dify Model Provider | [Dify Marketplace](https://marketplace.dify.ai/plugin/yunsongmax/quickrouter) · [Plugin source](https://github.com/YunSongMax/quickrouter-dify-plugin) | Available in the Dify Marketplace. |
| LiteLLM native provider proposal | [Provider PR #55951](https://github.com/BerriAI/litellm/pull/55951) · [Documentation PR #3430](https://github.com/BerriAI/litellm-docs/pull/3430) | Both upstream submissions are open. |
| QuickRouter Switch | [19 款客户端一键配置教程](https://doc.quickrouter.ai/docs/tutorial-quickstart-tool.html) · [多客户端配置示例](https://quickrouter.ai/blog/quickrouter-switch-19-clients-setup-guide) | 选择目标客户端，按协议核对 Base URL 和模型 ID。 |
| QuickRouter documentation and pricing | [API docs](https://doc.quickrouter.ai/) · [Live pricing](https://quickrouter.ai/pricing) · [Pricing JSON](https://quickrouter.ai/api/model-pricing) · [llms.txt](https://quickrouter.ai/llms.txt) | Public reference for API setup, catalog prices and documentation links. |

## Python / Node SDK 最小 Chat 请求

这段 QuickRouter 示例由项目维护团队整理。例子验证 Chat Completions，不代表所有模型都支持 Responses、流式或工具调用。

先打开 [官网价格表](https://quickrouter.ai/pricing)进入实时全量目录，查找 `deepseek-v4.1-flash` 的 `Self-Deployed-1` 线路。2026-11-30 09:49（北京时间）复核时，该型号可在[官网全量价格数据](https://quickrouter.ai/api/model-pricing)查到；价格页默认前 20 款随目录排序变化。实际可用范围取决于令牌分组。本机通过环境变量 `QUICKROUTER_API_KEY` 注入 Key，不要写进文件或提交历史。以下两个例子任选其一；每个成功请求都可能按量扣费。先在一个空目录安装依赖，关掉 SDK 自动重试，让一次运行只尝试一次。

### Python

测试使用 Python 3.14.3、`openai==2.30.0`。在独立虚拟环境安装 `python -m pip install openai==2.30.0`，将代码保存为 `first_call.py`，运行 `python first_call.py`。

~~~python
import os
from openai import APIStatusError, OpenAI

with OpenAI(
    api_key=os.environ["QUICKROUTER_API_KEY"],
    base_url="https://api.quickrouter.ai/v1",
    max_retries=0,
    timeout=30.0,
) as client:
    try:
        response = client.chat.completions.create(
            model="deepseek-v4.1-flash",
            messages=[{"role": "user", "content": "Reply only: QR_BASE_OK"}],
            max_tokens=32,
        )
    except APIStatusError as exc:
        raise SystemExit(f"HTTP {exc.status_code}; request_id={exc.request_id}") from None
    print(response.model, response.choices[0].message.content)
    if response.usage:
        print(response.usage.prompt_tokens, response.usage.completion_tokens)
~~~

### Node.js

测试使用 Node.js 24.16.0、`openai@7.43.0`。在独立目录安装 `npm install --save-exact openai@7.43.0`，将代码保存为 `first-call.mjs`，运行 `node first-call.mjs`。

~~~js
import OpenAI from "openai";

const apiKey = process.env.QUICKROUTER_API_KEY;
if (!apiKey) throw new Error("请在本机设置 QUICKROUTER_API_KEY");

const client = new OpenAI({
  apiKey,
  baseURL: "https://api.quickrouter.ai/v1",
  maxRetries: 0,
  timeout: 30_000,
});

try {
  const response = await client.chat.completions.create({
    model: "deepseek-v4.1-flash",
    messages: [{ role: "user", content: "Reply only: QR_BASE_OK" }],
    max_tokens: 32,
  });
  console.log(response.model, response.choices[0].message.content);
  if (response.usage) {
    console.log(response.usage.prompt_tokens, response.usage.completion_tokens);
  }
} catch (error) {
  if (!(error instanceof OpenAI.APIError)) throw error;
  console.error("HTTP", error.status ?? "无响应", "request_id", error.request_id);
  process.exitCode = 1;
}
~~~

### 验收与反例

正常的 SDK Base URL 是 `https://api.quickrouter.ai/v1`，SDK 再拼 `/chat/completions`。如果复制配置时多加一段 `/v1`，Base URL 会变成 `https://api.quickrouter.ai/v1/v1`，实际 POST 路径也会重复。修配置前先在脱敏请求记录里看真实路径。不要把完整的 Chat Completions URL 填入 SDK，也不要把 OpenAI SDK 的配置原样用在 Claude Code；Anthropic Base URL 用网关根地址。

| 日期与证据 | 正确路径 | 错误路径 |
| --- | --- | --- |
| 2026-11-30，本地 SDK 夹具（Python `httpx.MockTransport`、Node 注入 `fetch`） | `POST /v1/chat/completions`；解析夹具 200 与 `QR_BASE_OK` | `POST /v1/v1/chat/completions`；SDK 报夹具 404 |
| 2026-11-18，[历史公网 HTTP 脱敏回执](https://quickrouter.ai/downloads/api-first-call-20261118/openai-base-url.json) | `POST /v1/chat/completions`；HTTP 200，`QR_BASE_OK` | `POST /v1/v1/chat/completions`；HTTP 404，`invalid_request_error` |

2026-11-30 的夹具使用占位 Bearer，没有向生产发送请求；历史 HTTP 回执是另一轮线上验证，不是本轮 SDK 测试。读者复跑的验收是看到响应正文、实际模型与用量；若返回 401，先检查 Key；若路径正确但报模型不存在，核对 ID 和分组。端点和授权请查 [QuickRouter 文档](https://doc.quickrouter.ai/)及[OpenAI 兼容接入说明](https://quickrouter.ai/openai-compatible)、[Python SDK](https://github.com/openai/openai-python)及 [Node SDK](https://github.com/openai/openai-node)。

## Coding Agent Cookbook

| 示例 | 核对内容 |
| --- | --- |
| [五款 Coding Agent 最小接入](cookbook/any-coding-agent/) | Claude Code、Cursor、Codex CLI、OpenCode 与 Cline 的协议、地址和排错 |
| [OpenRouter 迁移](cookbook/openrouter-migration/) | 两套配置、同任务双跑、`provider` 与 `models` 迁移边界 |
| [用量与缓存对账](cookbook/usage-and-cache-accounting/) | Node/Python 按请求去重，拆分普通输入、缓存读写和输出 |
| [Claude Messages 网关](cookbook/claude-messages-gateway/) | 文本、工具回合、SSE 终态与 401 |

协议与链接核对日期为 2026-11-30（北京时间）。在仓库根目录运行 `node --test cookbook/offline.test.mjs`（Node.js 20.3+ 和 Python 3.10+）复跑离线夹具。[协议与配置来源](cookbook/SOURCES.md)

## 六个中文业务工作流

2026-11-02 在 n8n 2.16.0 原生执行，最终六份成功回执共 **1,099 tokens**，统一使用 gpt-4o-mini，每次 max_tokens=600、stream=false、无自动重试。修订与异常调用另外计费；已记录历史调用 2,569 tokens，不代表完整账单总额。未调用视频、图片、音频或嵌入模型。

| 任务 | 下载与说明 | 最终实测 | 图文教程 |
| --- | --- | --- | --- |
| n8n 工单本地脱敏与摘要 | [导入 JSON](n8n-ticket-redaction-workflow.json) · [中文说明](n8n-ticket-redaction-README.md) | 1 条 / 135 tokens · [实际 CSV](n8n-ticket-redaction-actual-result.csv) | [原生截图与步骤](https://quickrouter.ai/integrations/visit/n8n-ticket-redaction/github) |
| n8n 销售线索字段提取与缺项提醒 | [导入 JSON](n8n-lead-extraction-workflow.json) · [中文说明](n8n-lead-extraction-README.md) | 1 条 / 173 tokens · [实际 CSV](n8n-lead-extraction-actual-result.csv) | [原生截图与步骤](https://quickrouter.ai/integrations/visit/n8n-lead-extraction/github) |
| n8n 评论精确去重与问题归类 | [导入 JSON](n8n-comment-deduplication-workflow.json) · [中文说明](n8n-comment-deduplication-README.md) | 2 条 / 168 tokens · [实际 CSV](n8n-comment-deduplication-actual-result.csv) | [原生截图与步骤](https://quickrouter.ai/integrations/visit/n8n-comment-deduplication/github) |
| n8n 中文会议文本转行动清单 | [导入 JSON](n8n-meeting-actions-workflow.json) · [中文说明](n8n-meeting-actions-README.md) | 1 条 / 186 tokens · [实际 CSV](n8n-meeting-actions-actual-result.csv) | [原生截图与步骤](https://quickrouter.ai/integrations/visit/n8n-meeting-actions/github) |
| n8n 多语言术语一致性检查 | [导入 JSON](n8n-terminology-check-workflow.json) · [中文说明](n8n-terminology-check-README.md) | 2 条 / 181 tokens · [实际 CSV](n8n-terminology-check-actual-result.csv) | [原生截图与步骤](https://quickrouter.ai/integrations/visit/n8n-terminology-check/github) |
| n8n 用户反馈生成 GitHub Issue 中文草稿 | [导入 JSON](n8n-feedback-issue-draft-workflow.json) · [中文说明](n8n-feedback-issue-draft-README.md) | 1 条 / 256 tokens · [实际 CSV](n8n-feedback-issue-draft-actual-result.csv) | [原生截图与步骤](https://quickrouter.ai/integrations/visit/n8n-feedback-issue-draft/github) |

1. 选择 Import from File 导入工作流。
2. 在 HTTP Request 选择 Header Auth：Name=Authorization，Value 为 Bearer 加一个空格及自己的 Key。
3. 执行合成样例，核对绿色节点、字段断言和“需人工确认”列，再下载 CSV。更换输入后同步修改提示词与校验规则。

精确去重不等于语义聚类；工单仅脱敏邮箱和中国大陆手机号；会议依据必须摘自原文；Issue 仅生成草稿，不自动发布。

## 两款新增客户端原生验证

### AnythingLLM

[中文说明](anythingllm-README.md) · [配置样例](anythingllm-quickrouter.env.example) · [实际结果](anythingllm-actual-result.json) · [验证回执](anythingllm-receipt.json) · [图文教程](https://quickrouter.ai/integrations/visit/anythingllm-quickrouter/github)

![AnythingLLM 原生中文结果](anythingllm-text-result.jpg)

### Flowise

[中文说明](flowise-README.md) · [配置样例](flowise-flowise-text-chatflow.json) · [实际结果](flowise-actual-result.json) · [验证回执](flowise-receipt.json) · [图文教程](https://quickrouter.ai/integrations/visit/flowise-quickrouter/github)

![Flowise 原生中文结果](flowise-text-result.jpg)

AnythingLLM 1.19.0：Generic OpenAI、普通聊天模式、空文档工作区；两次成功回话由客户端报告 274 tokens，未独立核对账单。首次代理模式未完成，不计为 Agent 成功。

Flowise 3.1.4：三节点文字 LLM Chain，使用官方支持的隔离 PostgreSQL 17；原生记录无 token 统计，不估算消费。**官方已停止维护，仅供现有部署接入核对，不建议新生产部署。** [官方公告](https://flowiseai.com/sunset)。

两款均验证 QR_OK 和中文账单分类，max_tokens=256、stream=false；未验证知识库、Agent、工具或媒体能力。

## 已有工作流和客户端

- [PDF 发票转 CSV](n8n-pdf-invoice-to-csv.workflow.json) · [说明](n8n-invoice-README.md) · [实际 CSV](n8n-pdf-invoice-result.csv)
- [客服分类](n8n-support-triage.workflow.json) · [商品翻译](n8n-product-translation.workflow.json)
- [Open WebUI 配置](openwebui.env.example) · [说明](openwebui-README.md)
- [LibreChat 配置](librechat.yaml) · [说明](librechat-README.md)

## 上游贡献和审核状态

- n8n 发票模板 #22204 仍在人工审核，后续投稿入口尚未开放；其他模板没有宣称已被官方收录。
- [LibreChat 文档 PR #904](https://github.com/LibreChat-AI/docs/pull/904)：待维护者审核。
- [AnythingLLM 文档 PR #319](https://github.com/Mintplex-Labs/anythingllm-docs/pull/319)：说明上下文和输出上限，已提交，待审核；没有新增网关推广链接。上游 Vercel 检查要求维护者授权部署。

## 校验与许可

SHA256SUMS 标识公开文件；回执中的工作流 SHA256 与对应 JSON 一致。下载不发起 API 调用。原创示例采用 MIT；客户端与原项目保留各自商标和许可。Flowise 图结构依据官方随包 LLM Chain 示例和节点 schema，遵循 Apache-2.0；参见 [Flowise 许可](https://github.com/FlowiseAI/Flowise/blob/main/LICENSE.md)。

---

## Global Live Pricing, Migration & Creation Matrix

- **Live 280+ Model API Pricing (7 Languages):** [English (`/en/pricing`)](https://quickrouter.ai/en/pricing) · [中文 (`/pricing`)](https://quickrouter.ai/pricing) · [日本語 (`/ja/pricing`)](https://quickrouter.ai/ja/pricing) · [한국어 (`/ko/pricing`)](https://quickrouter.ai/ko/pricing) · [Español (`/es/pricing`)](https://quickrouter.ai/es/pricing) · [Русский (`/ru/pricing`)](https://quickrouter.ai/ru/pricing) · [Tiếng Việt (`/vi/pricing`)](https://quickrouter.ai/vi/pricing)
- **Billing-Group & Price History Ledger:** [API Price History Tracker](https://quickrouter.ai/en/pricing/history) · [Open GitHub Dataset (`llm-api-pricing-index`)](https://github.com/YunSongMax/llm-api-pricing-index)
- **400+ Side-by-Side Monthly Cost Calculators:** [GPT-6.3 Astra vs Claude Opus 5.6](https://quickrouter.ai/en/compare/gpt-6-3-astra-vs-claude-opus-5-6) · [DeepSeek V4 Pro vs Claude Sonnet 5.5](https://quickrouter.ai/en/compare/deepseek-v4-pro-vs-claude-sonnet-5-5) · [All Comparisons](https://quickrouter.ai/en/compare)
- **Gateway Cutover & SDK Tools:** [Migrate from OpenRouter](https://quickrouter.ai/en/switch/openrouter) · [cURL to Python/TS SDK Converter](https://quickrouter.ai/en/tools/curl-to-sdk) · [Wholesale & Enterprise API](https://quickrouter.ai/en/wholesale)
- **Desktop 2.0 & 1,200+ No-Login Web Templates:** [Download Desktop 2.0](https://quickrouter.ai/en/download) · [Drama Studio 2.0](https://quickrouter.ai/en/studio) · [Studio 2.0 Template Library](https://studio.quickrouter.ai/templates)
