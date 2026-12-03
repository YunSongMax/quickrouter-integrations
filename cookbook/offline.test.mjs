import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkSse, probe } from "./claude-messages-gateway/probe.mjs";
import { run } from "./openrouter-migration/switch.mjs";
import { reconcile } from "./usage-and-cache-accounting/reconcile.mjs";

const env = {
  QUICKROUTER_API_KEY: "fixture-qr", QUICKROUTER_MODEL: "fixture-chat", QUICKROUTER_CLAUDE_MODEL: "fixture-claude",
  OPENROUTER_API_KEY: "fixture-or", OPENROUTER_MODEL: "fixture/chat",
};
const root = fileURLToPath(new URL("..", import.meta.url));
const accounting = "cookbook/usage-and-cache-accounting";
const fixtureUsage = readFileSync(new URL("./usage-and-cache-accounting/fixture-usage.jsonl", import.meta.url), "utf8");
const fixtureRates = JSON.parse(readFileSync(new URL("./usage-and-cache-accounting/fixture-rates.json", import.meta.url), "utf8"));

test("both gateway plans are offline and live-mode fixtures retain separate models and auth", async () => {
  const seen = [];
  const fetcher = async (url, request) => {
    seen.push([url, request.method, request.headers.Authorization, JSON.parse(request.body)]);
    assert.equal(request.redirect, "error");
    return Response.json({ model: "fixture-returned", id: "fixture-completion", choices: [
      { finish_reason: "stop", message: { content: "QR_COOKBOOK_OK" } },
    ], usage: { prompt_tokens: 100, completion_tokens: 4, prompt_tokens_details: { cached_tokens: 30 } } },
    { headers: { "x-request-id": "fixture-request" } });
  };
  assert.equal((await run("openrouter", { env, fetcher })).mode, "dry-run");
  assert.equal((await run("quickrouter", { env, fetcher })).endpoint, "https://api.quickrouter.ai/v1/chat/completions");
  assert.equal(seen.length, 0);
  for (const profile of ["openrouter", "quickrouter"]) {
    const receipt = await run(profile, { live: true, env, fetcher });
    assert.equal(receipt.task_passed, true);
    assert.equal(receipt.returned_model, "fixture-returned");
    assert.equal(receipt.request_id, "fixture-request");
    assert.equal(receipt.usage.cached_tokens, 30);
    assert.doesNotMatch(JSON.stringify(receipt), /fixture-qr|fixture-or/);
  }
  assert.deepEqual(seen.map(([url, method, key, body]) => [url, method, key, body.model]), [
    ["https://openrouter.ai/api/v1/chat/completions", "POST", "Bearer fixture-or", "fixture/chat"],
    ["https://api.quickrouter.ai/v1/chat/completions", "POST", "Bearer fixture-qr", "fixture-chat"],
  ]);
  assert.deepEqual(seen[0][3].messages, seen[1][3].messages);
  for (const [, , , payload] of seen) assert.deepEqual(Object.keys(payload), ["model", "messages", "max_tokens", "stream"]);
});

test("migration reports a single HTTP failure and requires each gateway's own key", async () => {
  let requests = 0;
  const fetcher = async () => {
    requests++;
    return new Response("fixture", { status: 401 });
  };
  await assert.rejects(run("quickrouter", { live: true, env: { OPENROUTER_API_KEY: "fixture-or" }, fetcher }), /QUICKROUTER_API_KEY/);
  assert.equal((await run("openrouter", { live: true, env, fetcher })).http_status, 401);
  assert.equal(requests, 1);
});

function mockMessages(...replies) {
  const received = [];
  const fetcher = async (url, request) => {
    assert.equal(url, "https://api.quickrouter.ai/v1/messages");
    assert.equal(request.method, "POST");
    assert.equal(request.headers.Authorization, "Bearer fixture-qr");
    assert.equal(request.headers["anthropic-version"], "2023-06-01");
    received.push(JSON.parse(request.body));
    const reply = replies.shift();
    assert.ok(reply);
    return reply instanceof Response ? reply : Response.json(reply);
  };
  return { fetcher, received };
}

const textReply = { model: "fixture-claude", content: [{ type: "text", text: "QR_COOKBOOK_OK" }],
  stop_reason: "end_turn", usage: { input_tokens: 12, output_tokens: 4 } };

test("Messages text plan is offline and the fixture verifies /v1/messages and Bearer", async () => {
  const { fetcher, received } = mockMessages(textReply);
  assert.equal((await probe("text", { env, fetcher })).mode, "dry-run");
  assert.equal(received.length, 0);
  assert.equal((await probe("text", { live: true, env, fetcher })).task_passed, true);
  assert.equal(received[0].model, "fixture-claude");
  const denied = mockMessages(new Response("fixture", { status: 401 }));
  await assert.rejects(probe("text", { live: true, env, fetcher: denied.fetcher }), /HTTP 401/);
});

test("Messages tool round preserves assistant blocks and matches tool_result to its ID", async () => {
  const blocks = [{ type: "text", text: "Checking fixture" },
    { type: "tool_use", id: "toolu_fixture", name: "read_fixture", input: {} }];
  const { fetcher, received } = mockMessages({ content: blocks, stop_reason: "tool_use" }, textReply);
  assert.equal((await probe("tools", { live: true, env, fetcher })).stop_reason, "end_turn");
  assert.equal(received.length, 2);
  assert.equal(received[0].tools[0].name, "read_fixture");
  assert.deepEqual(received[1].messages[1], { role: "assistant", content: blocks });
  assert.deepEqual(received[1].messages[2], { role: "user",
    content: [{ type: "tool_result", tool_use_id: "toolu_fixture", content: "QR_COOKBOOK_OK" }] });
  const changed = mockMessages({ content: [blocks[0], { ...blocks[1], name: "other_tool" }], stop_reason: "tool_use" });
  await assert.rejects(probe("tools", { live: true, env, fetcher: changed.fetcher }), /预期的 read_fixture/);
  assert.equal(changed.received.length, 1);
});

const frame = (type, payload = {}) => `event: ${type}\r\ndata: ${JSON.stringify({ type, ...payload })}\r\n\r\n`;
const stream = frame("message_start", { message: { usage: { input_tokens: 20, output_tokens: 1 } } })
  + frame("content_block_start", { index: 0, content_block: { type: "text", text: "" } })
  + frame("content_block_delta", { index: 0, delta: { type: "text_delta", text: "QR_COOKBOOK_OK" } })
  + frame("ping") + frame("content_block_stop", { index: 0 })
  + frame("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } });

test("Messages SSE requires the true terminal frame and retains the final cumulative usage", async () => {
  const { fetcher, received } = mockMessages(new Response(stream + frame("message_stop"), {
    headers: { "content-type": "text/event-stream; charset=utf-8" },
  }));
  assert.deepEqual(await probe("stream", { live: true, env, fetcher }), {
    mode: "stream", stop_reason: "end_turn", usage: { input_tokens: 20, output_tokens: 5 },
  });
  assert.equal(received[0].stream, true);
  assert.throws(() => checkSse(stream), /缺少完整 SSE 终态/);
  assert.throws(() => checkSse(stream + frame("message_stop").trimEnd()), /缺少完整 SSE 终态/);
  assert.throws(() => checkSse(stream + frame("error")), /返回 error/);
  assert.throws(() => checkSse(stream.replace(frame("content_block_stop", { index: 0 }), "") + frame("message_stop")), /缺少完整 SSE 终态/);
});

test("Node and Python reconcile the same three protocol receipts and ignore exactly one duplicate", () => {
  const args = [`${accounting}/fixture-usage.jsonl`, `${accounting}/fixture-rates.json`];
  const runCli = (exe, path) => JSON.parse(execFileSync(exe, [`${accounting}/${path}`, ...args], { cwd: root, encoding: "utf8" }));
  const js = runCli(process.execPath, "reconcile.mjs");
  const py = runCli("python3", "reconcile.py");
  assert.deepEqual(js, py);
  assert.equal(js.unique_attempts, 3);
  assert.equal(js.duplicates, 1);
  assert.deepEqual(js.attempts.map(row => [row.tokens.input, row.tokens.cache_read, row.estimated_cost]), [
    [400, 600, "0.00170000000000"], [400, 600, "0.00393000000000"], [500, 700, "0.00520000000000"],
  ]);
  assert.deepEqual(js.totals, { USD: "0.01083000000000" });
});

test("both accountants reject conflicting duplicates, impossible counts and mismatched TTL totals", () => {
  const [chat, , messages] = fixtureUsage.trim().split("\n").map(JSON.parse);
  const changed = { ...chat, usage: { ...chat.usage, completion_tokens: 101 } };
  const wrongInput = { ...chat, usage: { ...chat.usage, prompt_tokens: 599 } };
  const wrongTtl = { ...messages, usage: { ...messages.usage, cache_creation_input_tokens: 299 } };
  const cases = [
    [[chat, changed], /相同请求 ID/], [[wrongInput], /超过总输入/], [[wrongTtl], /TTL 与合计不符/],
  ];
  for (const [rows, message] of cases) {
    const input = rows.map(row => JSON.stringify(row)).join("\n");
    assert.throws(() => reconcile(input, fixtureRates), message);
    const py = spawnSync("python3", ["-c", "import json, reconcile, sys; reconcile.reconcile(sys.stdin.read(), json.load(open('fixture-rates.json')))"], {
      cwd: new URL("./usage-and-cache-accounting/", import.meta.url),
      input, encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
    });
    assert.equal(py.status, 1, py.error?.message);
    assert.match(py.stderr, message);
  }
});
