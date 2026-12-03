# OpenRouter 迁移到 QuickRouter：先双跑同一条 Chat 请求

迁移时分别替换 Base URL、API Key 和模型 ID。OpenRouter 的 `provider` 控制同一模型的供应商路由，`models` 则是模型层的候选回退。先用两套配置各做一次相同任务，再对比响应与账务。现有 OpenRouter 配置保留作人工回切。

核验日期为 2026-11-30（北京时间）。命令的正向与拒绝路径有离线夹具，本页暂无本次线上双跑回执。[QuickRouter 迁移主答与检查表](https://quickrouter.ai/compare/openrouter-vs-quickrouter)

| 核对项 | OpenRouter | QuickRouter 迁移落点 |
|---|---|---|
| Base URL | `https://openrouter.ai/api/v1` | `https://api.quickrouter.ai/v1` |
| 授权和模型 | OpenRouter 签发的 Key、该平台型号 ID | QuickRouter 签发的 Key、该令牌分组可见的实际模型 ID |
| `provider.order`、`provider.allow_fallbacks` | 同模型供应商的顺序及额外回退控制，符合条件的私有端点仍可能参与 | 用有权限的令牌分组验收目标线路。保留原有业务意图及独立回切配置 |
| `models` | 请求级模型回退列表 | 最小脚本只发一个 `model`。需回退时在应用层明确候选模型、触发条件和实际结果 |
| 账单证据 | 保存生成 ID，按需要查 Generation API 或账务 | 保存响应 ID 和用量，用控制台请求日志及账单明细核对实际扣费 |

兼容字段从 `model` 和 `messages` 起步。迁出时把 `provider`、`models` 等专有字段拿掉，另行验证目标线路的工具、流式、缓存和回退。先跑通一条文本，再测试刻意构造的失败场景。 [OpenRouter Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection) · [Model Fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks) · [Generation API](https://openrouter.ai/docs/api/api-reference/generations/get-generation)

## 双配置切换

Node.js 20.3 及以上，无需外部依赖。默认打印目标路径，不联网。

~~~bash
node cookbook/openrouter-migration/switch.mjs openrouter
node cookbook/openrouter-migration/switch.mjs quickrouter
~~~

实测时从各平台目录选同一模型版本或记录差异，并在本机安全设置 `OPENROUTER_API_KEY`、`OPENROUTER_MODEL`、`QUICKROUTER_API_KEY`、`QUICKROUTER_MODEL`。显式加 `--live` 才会发送请求，每次运行只发一次且可能计费。脚本使用同一句固定测试文本、相同输出上限，无自动重试或自动换平台，也不输出 Key。验证后按配置名人工回切。

~~~bash
node cookbook/openrouter-migration/switch.mjs openrouter --live
node cookbook/openrouter-migration/switch.mjs quickrouter --live
~~~

## 同任务对账表

一次通过表示返回 `QR_COOKBOOK_OK`。下面是复跑记录模板，线上值由操作者填写。保留通过和失败尝试，重试作为独立请求核对。比较价格时对齐币种和计量范围，价格估算与账单实扣分列。

| 记录项 | OpenRouter | QuickRouter |
|---|---|---|
| 同一输入及最大输出 | 固定标记，64 Token | 固定标记，64 Token |
| 实际模型、线路或分组 | 待记录 | 待记录 |
| HTTP、终态、生成或请求 ID | 待记录 | 待记录 |
| 输入、输出、缓存读写 | 待记录 | 待记录 |
| 延时、重试及各次计费用量 | 待记录 | 待记录 |
| 估算金额、币种及账单实扣 | 待记录 | 待记录 |

[用量与缓存核账脚本](../usage-and-cache-accounting/) · [公开价格与分组](https://quickrouter.ai/pricing)
