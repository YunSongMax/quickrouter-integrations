import { pathToFileURL } from "node:url";

const profiles = {
  openrouter: { base: "https://openrouter.ai/api/v1", prefix: "OPENROUTER" },
  quickrouter: { base: "https://api.quickrouter.ai/v1", prefix: "QUICKROUTER" },
};
const expected = "QR_COOKBOOK_OK";

export async function run(profile, { live = false, env = process.env, fetcher = fetch } = {}) {
  if (!Object.hasOwn(profiles, profile)) throw new Error("选择 openrouter 或 quickrouter");
  const { base, prefix } = profiles[profile];
  const model = env[prefix + "_MODEL"]?.trim();
  const endpoint = base + "/chat/completions";
  if (!live) return { mode: "dry-run", profile, endpoint, model: model || null };
  const key = env[prefix + "_API_KEY"];
  if (!model || !key || !/^[\x21-\x7e]+$/.test(key)) throw new Error(`请在本机设置有效的 ${prefix}_MODEL 和 ${prefix}_API_KEY`);

  const start = performance.now();
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: `Reply exactly: ${expected}` }],
      max_tokens: 64, stream: false }),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  const latency_ms = Math.round(performance.now() - start);
  const request_id = response.headers.get("x-request-id");
  if (!response.ok) return { profile, endpoint, requested_model: model, http_status: response.status,
    request_id, latency_ms, task_passed: false };
  const data = await response.json();
  const choice = data.choices?.[0];
  const usage = data.usage;
  return {
    profile, endpoint, requested_model: model, returned_model: data.model ?? null,
    http_status: response.status, request_id, completion_id: data.id ?? null,
    latency_ms, stop_reason: choice?.finish_reason ?? null,
    task_passed: choice?.message?.content?.trim() === expected,
    usage: usage ? {
      prompt_tokens: usage.prompt_tokens ?? null, completion_tokens: usage.completion_tokens ?? null,
      cached_tokens: usage.prompt_tokens_details?.cached_tokens ?? null,
      cache_write_tokens: usage.prompt_tokens_details?.cache_write_tokens ?? null,
    } : null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [profile, mode, ...rest] = process.argv.slice(2);
    if (rest.length || (mode && mode !== "--live")) throw new Error("用法：node switch.mjs openrouter|quickrouter [--live]");
    const result = await run(profile, { live: mode === "--live" });
    console.log(JSON.stringify(result, null, 2));
    if (result.task_passed === false) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
