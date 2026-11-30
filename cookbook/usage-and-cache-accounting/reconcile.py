import json
import re
import sys
from pathlib import Path


def tokens(value):
    if type(value) is not int or not 0 <= value <= 2**53 - 1:
        raise ValueError("Token 数须为非负安全整数")
    return value


def optional(value):
    return 0 if value is None else tokens(value)


def writes(total, ttl, fields):
    if ttl is None:
        return {"cache_write": total}
    if not isinstance(ttl, dict) or set(ttl) - set(fields):
        raise ValueError("未知缓存写入 TTL 字段")
    counts = {rate: optional(ttl.get(field)) for field, rate in fields.items()}
    if sum(counts.values()) != total:
        raise ValueError("缓存写入 TTL 与合计不符")
    return counts


def buckets(protocol, usage):
    if protocol == "anthropic_messages":
        return {
            "input": tokens(usage.get("input_tokens")), "output": tokens(usage.get("output_tokens")),
            "cache_read": optional(usage.get("cache_read_input_tokens")),
            **writes(optional(usage.get("cache_creation_input_tokens")), usage.get("cache_creation"), {
                "ephemeral_5m_input_tokens": "cache_write_5m", "ephemeral_1h_input_tokens": "cache_write_1h",
            }),
        }

    if protocol not in ("openai_chat", "openai_responses"):
        raise ValueError("未知用量协议")
    chat = protocol == "openai_chat"
    details = usage.get("prompt_tokens_details" if chat else "input_tokens_details")
    if details is None:
        details = {}
    if not isinstance(details, dict):
        raise ValueError("无效的输入用量详情")
    total = tokens(usage.get("prompt_tokens" if chat else "input_tokens"))
    read = optional(details.get("cached_tokens"))
    write = optional(details.get("cache_write_tokens"))
    if read + write > total:
        raise ValueError("缓存读写超过总输入")
    return {
        "input": total - read - write, "output": tokens(usage.get("completion_tokens" if chat else "output_tokens")),
        "cache_read": read, **writes(write, details.get("cache_write_tokens_details"), {
            "ttl_30m_tokens": "cache_write_30m", "ttl_12h_tokens": "cache_write_12h",
        }),
    }


def rate_units(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,8})?", value):
        raise ValueError("缺少有效的每百万 Token 十进制单价")
    major, _, minor = value.partition(".")
    return int(major + minor.ljust(8, "0"))


def amount(units):
    decimal = f"{units:015d}"
    return decimal[:-14] + "." + decimal[-14:]


def reconcile(data, rates):
    seen = {}
    totals = {}
    attempts = []
    duplicates = 0
    for index, line in enumerate(data.splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            gateway, request_id, card = (row.get(key) for key in ("gateway", "request_id", "rate_card"))
            if not all(isinstance(value, str) and value and value.strip() == value
                       for value in (gateway, request_id, card)) or card not in rates:
                raise ValueError("缺少请求身份或单价表")
            rate = rates[card]
            currency = rate.get("currency")
            if not isinstance(currency, str) or not re.fullmatch(r"[A-Z]{3}", currency):
                raise ValueError("币种须为三字母代码")
            protocol = row.get("protocol")
            counts = buckets(protocol, row.get("usage"))
            identity = (gateway, request_id)
            fingerprint = (card, protocol, counts)
            if identity in seen:
                if seen[identity] != fingerprint:
                    raise ValueError("相同请求 ID 的用量或单价表不一致")
                duplicates += 1
                continue
            seen[identity] = fingerprint
            cost = sum(count * rate_units(rate.get("per_million", {}).get(name))
                       for name, count in counts.items() if count)
            totals[currency] = totals.get(currency, 0) + cost
            attempts.append({"gateway": gateway, "request_id": request_id, "currency": currency,
                             "tokens": counts, "estimated_cost": amount(cost)})
        except (ValueError, TypeError, AttributeError) as error:
            raise ValueError(f"第 {index} 行：{error}") from error
    return {"unique_attempts": len(attempts), "duplicates": duplicates, "attempts": attempts,
            "totals": {currency: amount(cost) for currency, cost in totals.items()}}


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            raise ValueError("用法：python3 reconcile.py usage.jsonl rates.json")
        usage = Path(sys.argv[1]).read_text(encoding="utf-8")
        rates = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        print(json.dumps(reconcile(usage, rates), ensure_ascii=False, indent=2))
    except (ValueError, OSError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
