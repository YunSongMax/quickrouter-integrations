# API 用量与缓存对账：按请求去重，按计量口径拆账

OpenAI Chat 的 `prompt_tokens` 或 Responses 的 `input_tokens` 包含缓存计数，普通输入等于总输入减去缓存读取与已报告的缓存写入。Anthropic Messages 的 `input_tokens` 已排除缓存读写，普通输入直接取该值。缓存写入按 TTL 拆分时计费分项，TTL 合计只用来校验。

核验日期为 2026-11-30（北京时间）。脚本使用离线合成账单。按模型、线路、币种和有效日期抄录实际单价，网关兼容字段若采用不同计量口径，先向供应商核实再导入。[实时价格](https://quickrouter.ai/pricing) · [API 费用计算器](https://quickrouter.ai/tools/api-price-calculator) · [协议出处](../SOURCES.md#路由与结算)

## 运行

Node.js 20 或 Python 3.10 及以上，均只读本地数据，无需依赖。

~~~bash
node cookbook/usage-and-cache-accounting/reconcile.mjs \
  cookbook/usage-and-cache-accounting/fixture-usage.jsonl \
  cookbook/usage-and-cache-accounting/fixture-rates.json
python3 cookbook/usage-and-cache-accounting/reconcile.py \
  cookbook/usage-and-cache-accounting/fixture-usage.jsonl \
  cookbook/usage-and-cache-accounting/fixture-rates.json
~~~

| 夹具记录 | 普通输入 | 缓存读取 | 缓存写入 | 输出 | 示例估算 |
|---|---:|---:|---:|---:|---:|
| Chat | 400 | 600 | 0 | 100 | USD 0.00170 |
| Messages | 400 | 600 | 200（5m）+ 100（1h） | 100 | USD 0.00393 |
| Responses | 500 | 700 | 300（30m）+ 500（12h） | 100 | USD 0.00520 |

夹具合计 **3 个唯一请求、1 条重复记录、USD 0.01083**。这些价格只用于可重复自测。

## 数据格式与边界

- 每行 JSON 包含 `gateway`、供应方账务可对应的 `request_id`、`rate_card`、`protocol` 和一次请求的最终 `usage`。协议取 `openai_chat`、`openai_responses` 或 `anthropic_messages`。同一网关同一个请求 ID 重复仅计一次；用量、协议或单价表冲突时直接报错。记录成不同 ID 的已计费重试各算一次，账务证据不明的失败尝试单列待核。
- 按 [示例单价表](fixture-rates.json) 提供三字母币种和每百万 Token 的十进制字符串（最多八位小数）。对每个非零项目提供 `input`、`output`、`cache_read` 或对应写入单价。同一单价适用于整笔写入且只有汇总时填 `cache_write`。有 TTL 明细时用 `cache_write_5m`、`cache_write_1h`、`cache_write_30m`、`cache_write_12h` 的适用项。混合期限却缺少明细时先查供应方账务。
- 缺省缓存字段按 0 读入。预期有缓存却没收到字段时，先核验供应商是否省略该数据。SSE 使用最终累计用量。避免把各个流事件、输出推理子计数或 TTL 汇总再加一次。
- 公式为 `Σ（分项 Token × 每百万单价）/ 1,000,000`。脚本输出每次估算和按币种的总计；非 Token 项、税费、折扣和结算舍入用账单单独对齐。
