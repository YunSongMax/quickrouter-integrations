import { pathToFileURL } from "node:url";

const endpoint = "https://api.quickrouter.ai/v1/messages";
const version = "2023-06-01";
const expected = "QR_COOKBOOK_OK";
const tools = [{
  name: "read_fixture", description: "Return the local test marker.",
  input_schema: { type: "object", properties: {}, additionalProperties: false },
}];

export function checkSse(raw) {
  let started = false;
  let stopped = false;
  let stop_reason = null;
  let usage = {};
  const active = new Set();
  const frames = raw.replace(/\r\n?/g, "\n").split(/\n\n+/);
  frames.pop();
  for (const frame of frames) {
    const lines = frame.split("\n");
    const data = lines.filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
    if (!data) continue;
    const event = JSON.parse(data);
    const named = lines.find(line => line.startsWith("event:"))?.slice(6).trim();
    if (named === "error" || event.type === "error") throw new Error("Messages SSE 返回 error");
    if (named && named !== event.type) throw new Error("SSE 事件名和负载不一致");
    if (event.type === "ping") continue;
    if (stopped) throw new Error("message_stop 后仍有负载");
    if (event.type === "message_start") {
      if (started) throw new Error("重复 message_start");
      started = true;
      usage = { ...event.message?.usage };
      continue;
    }
    if (!started) throw new Error("缺少 message_start");
    if (event.type === "content_block_start") {
      if (active.has(event.index)) throw new Error("内容块重复开启");
      active.add(event.index);
    }
    if (event.type === "content_block_delta" && !active.has(event.index)) throw new Error("增量没有活动内容块");
    if (event.type === "content_block_stop" && !active.delete(event.index)) throw new Error("内容块没有匹配的开始");
    if (event.type === "message_delta") {
      usage = { ...usage, ...event.usage };
      stop_reason = event.delta?.stop_reason ?? stop_reason;
    }
    if (event.type === "message_stop") stopped = true;
  }
  if (!stopped || active.size || !stop_reason) throw new Error("缺少完整 SSE 终态");
  return { stop_reason, usage };
}

export async function probe(mode, { live = false, env = process.env, fetcher = fetch } = {}) {
  if (!["text", "tools", "stream"].includes(mode)) throw new Error("选择 text、tools 或 stream");
  const model = env.QUICKROUTER_CLAUDE_MODEL?.trim();
  if (!live) return { mode: "dry-run", probe: mode, endpoint, model: model || null };
  const key = env.QUICKROUTER_API_KEY;
  if (!model || !key || !/^[\x21-\x7e]+$/.test(key)) throw new Error("请在本机设置有效的 QUICKROUTER_CLAUDE_MODEL 和 QUICKROUTER_API_KEY");

  async function post(fields) {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "anthropic-version": version, "Content-Type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 128, ...fields }),
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Messages HTTP ${response.status}`);
    return response;
  }

  const messages = [{ role: "user", content: `Reply exactly: ${expected}` }];
  if (mode === "stream") {
    const response = await post({ messages, stream: true });
    if (!response.headers.get("content-type")?.includes("text/event-stream")) throw new Error("响应不是 SSE");
    const checked = checkSse(await response.text());
    if (checked.stop_reason !== "end_turn") throw new Error("文本流未正常结束");
    return { mode, ...checked };
  }

  if (mode === "tools") {
    const user = { role: "user", content: "Call read_fixture once, then reply with its result only." };
    const first = await (await post({ messages: [user], tools,
      tool_choice: { type: "tool", name: "read_fixture" } })).json();
    const calls = first.content?.filter(block => block.type === "tool_use") ?? [];
    const [call] = calls;
    if (first.stop_reason !== "tool_use" || calls.length !== 1 || call.name !== "read_fixture" || !call.id
      || !call.input || Array.isArray(call.input) || typeof call.input !== "object" || Object.keys(call.input).length) {
      throw new Error("首轮未收到预期的 read_fixture 工具调用");
    }
    messages.splice(0, 1, user, { role: "assistant", content: first.content }, {
      role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content: expected }],
    });
  }

  const result = await (await post(mode === "tools" ? { messages, tools } : { messages })).json();
  const text = result.content?.filter(block => block.type === "text").map(block => block.text).join("");
  if (result.stop_reason !== "end_turn" || text?.trim() !== expected) throw new Error("未收到预期的终态和标记");
  return { mode, model: result.model, stop_reason: result.stop_reason, usage: result.usage, task_passed: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, option, ...rest] = process.argv.slice(2);
    if (rest.length || (option && option !== "--live")) throw new Error("用法：node probe.mjs text|tools|stream [--live]");
    console.log(JSON.stringify(await probe(mode, { live: option === "--live" }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
