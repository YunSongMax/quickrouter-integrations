import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function tokens(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Token 数须为非负安全整数");
  return BigInt(value);
}

function optional(value) {
  return tokens(value ?? 0);
}

function writes(total, ttl, fields) {
  if (ttl == null) return { cache_write: total };
  if (typeof ttl !== "object" || Array.isArray(ttl) || Object.keys(ttl).some(key => !Object.hasOwn(fields, key))) {
    throw new Error("未知缓存写入 TTL 字段");
  }
  const counts = Object.entries(fields).map(([field, rate]) => [rate, optional(ttl[field])]);
  if (counts.reduce((sum, [, value]) => sum + value, 0n) !== total) throw new Error("缓存写入 TTL 与合计不符");
  return Object.fromEntries(counts);
}

function buckets(protocol, usage) {
  if (protocol === "anthropic_messages") {
    return { input: tokens(usage.input_tokens), output: tokens(usage.output_tokens),
      cache_read: optional(usage.cache_read_input_tokens),
      ...writes(optional(usage.cache_creation_input_tokens), usage.cache_creation, {
        ephemeral_5m_input_tokens: "cache_write_5m", ephemeral_1h_input_tokens: "cache_write_1h",
      }) };
  }

  if (protocol !== "openai_chat" && protocol !== "openai_responses") throw new Error("未知用量协议");
  const chat = protocol === "openai_chat";
  const details = usage[chat ? "prompt_tokens_details" : "input_tokens_details"];
  if (details != null && (typeof details !== "object" || Array.isArray(details))) throw new Error("无效的输入用量详情");
  const total = tokens(usage[chat ? "prompt_tokens" : "input_tokens"]);
  const read = optional(details?.cached_tokens);
  const write = optional(details?.cache_write_tokens);
  if (read + write > total) throw new Error("缓存读写超过总输入");
  return { input: total - read - write, output: tokens(usage[chat ? "completion_tokens" : "output_tokens"]),
    cache_read: read, ...writes(write, details?.cache_write_tokens_details, {
      ttl_30m_tokens: "cache_write_30m", ttl_12h_tokens: "cache_write_12h",
    }) };
}

function rateUnits(value) {
  if (typeof value !== "string" || !/^\d+(\.\d{1,8})?$/.test(value)) throw new Error("缺少有效的每百万 Token 十进制单价");
  const [major, minor = ""] = value.split(".");
  return BigInt(major + minor.padEnd(8, "0"));
}

function amount(units) {
  const decimal = units.toString().padStart(15, "0");
  return decimal.slice(0, -14) + "." + decimal.slice(-14);
}

export function reconcile(input, rates) {
  const seen = new Map();
  const totals = new Map();
  const attempts = [];
  let duplicates = 0;
  for (const [index, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    try {
      const { gateway, request_id, rate_card, protocol, usage } = JSON.parse(line);
      if (![gateway, request_id, rate_card].every(value => typeof value === "string" && value.trim() === value && value)
        || !Object.hasOwn(rates, rate_card)) throw new Error("缺少请求身份或单价表");
      const rate = rates[rate_card];
      if (typeof rate.currency !== "string" || !/^[A-Z]{3}$/.test(rate.currency)) throw new Error("币种须为三字母代码");
      const counts = buckets(protocol, usage);
      const serialized = Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, Number(count)]));
      const id = JSON.stringify([gateway, request_id]);
      const fingerprint = JSON.stringify([rate_card, protocol, serialized]);
      if (seen.has(id)) {
        if (seen.get(id) !== fingerprint) throw new Error("相同请求 ID 的用量或单价表不一致");
        duplicates++;
        continue;
      }
      seen.set(id, fingerprint);
      const cost = Object.entries(counts).reduce((sum, [name, count]) =>
        count ? sum + count * rateUnits(rate.per_million?.[name]) : sum, 0n);
      totals.set(rate.currency, (totals.get(rate.currency) ?? 0n) + cost);
      attempts.push({ gateway, request_id, currency: rate.currency, tokens: serialized, estimated_cost: amount(cost) });
    } catch (error) {
      throw new Error(`第 ${index + 1} 行：${error.message}`, { cause: error });
    }
  }
  return { unique_attempts: attempts.length, duplicates, attempts,
    totals: Object.fromEntries([...totals].map(([currency, units]) => [currency, amount(units)])) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [usage, rates] = process.argv.slice(2);
    if (process.argv.length !== 4) throw new Error("用法：node reconcile.mjs usage.jsonl rates.json");
    console.log(JSON.stringify(reconcile(readFileSync(usage, "utf8"), JSON.parse(readFileSync(rates, "utf8"))), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
