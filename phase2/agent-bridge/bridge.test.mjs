import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { DEFAULT_SPEC } from "../../phase1/app/src/model.ts";
import { fields, offlineProvider, propose } from "./propose.mjs";
import { openAIProvider } from "./openai.mjs";
import { createBridge } from "./server.mjs";

const current = {...DEFAULT_SPEC, width: 35, switchCutout: 14.2};
const request = {prompt: "Đổi chữ trên nắp thành 2026", current};
const code = "a".repeat(32);
const patch = changes => ({kind: "proposal", patch: changes});
const values = Object.fromEntries(fields.map(k => [k, null]));
const edit = {kind: "proposal", needs: "none", values: {...values, label: "2026"}};

function output(data = edit) {
  return {status: "completed", output: [
    {type: "reasoning"},
    {type: "message", status: "completed", role: "assistant",
      content: [{type: "output_text", text: JSON.stringify(data)}]},
  ]};
}

async function start(t, provider, timeoutMs) {
  const server = createBridge({pairingCode: code, provider, timeoutMs});
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/v1/propose";
  return async ({body = JSON.stringify(request), headers = {}, suffix = "", method = "POST"} = {}) => {
    const response = await fetch(url + suffix, {method, body,
      headers: {"Content-Type": "application/json", Authorization: "Bearer " + code, ...headers}});
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    return {status: response.status, data: await response.json()};
  };
}

test("real local POST: structured Responses request; only label changes, pairing code stays local", async t => {
  let seen;
  const send = async (url, init) => {
    seen = {url, init, body: JSON.parse(init.body)};
    return Response.json(output());
  };
  const post = await start(t, openAIProvider("fake-key", send));
  assert.deepEqual(await post(), {status: 200, data: {kind: "proposal", spec: {...current, label: "2026"}}});
  assert.equal(seen.url, "https://api.openai.com/v1/responses");
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.redirect, "error");
  assert.equal(seen.init.headers.authorization, "Bearer fake-key");
  assert.ok(!seen.init.body.includes(code) && !seen.init.body.includes("fake-key"));
  assert.equal(seen.body.model, "gpt-5.4-mini");
  assert.deepEqual(JSON.parse(seen.body.input), request);
  assert.equal(seen.body.store, false);
  assert.deepEqual(seen.body.tools, []);
  const format = seen.body.text.format;
  assert.equal(format.type, "json_schema");
  assert.equal(format.strict, true);
  assert.equal(format.schema.additionalProperties, false);
  assert.equal(format.schema.properties.values.additionalProperties, false);
  assert.deepEqual(format.schema.properties.values.required, fields);
});

test("clarification is authored locally; never forwarded text or partial suggestions", async () => {
  const ai = openAIProvider("fake", async () =>
    Response.json(output({kind: "clarify", needs: "switchCutout", values})));
  assert.deepEqual(await propose({prompt: "Tạo clicker mới", current}, ai), {
    kind: "clarify", question: "Bạn đã đo cạnh lỗ vuông cho switch chưa? Hãy nhập kích thước theo mm.",
  });
  assert.deepEqual(current, {...DEFAULT_SPEC, width: 35, switchCutout: 14.2});
});

test("offline choice and injected relative edits are deterministic and do not mutate their input", async () => {
  assert.deepEqual(await propose(request, offlineProvider),
    {kind: "proposal", spec: {...current, label: "2026"}});
  assert.deepEqual(await propose({prompt: "Xóa chữ", current}, offlineProvider),
    {kind: "proposal", spec: {...current, label: ""}});
  assert.equal((await propose({prompt: "Đổi màu", current}, offlineProvider)).kind, "clarify");
  assert.deepEqual(await propose({prompt: "Tăng chiều rộng thêm 2 mm", current},
    () => patch({width: 37})), {kind: "proposal", spec: {...current, width: 37}});
  assert.deepEqual(await propose({prompt: "32x31x9 mm, lỗ 14,5 mm, thành 1,8 mm, chữ TEST", current},
    offlineProvider), {kind: "proposal",
    spec: {width: 32, depth: 31, height: 9, switchCutout: 14.5, wall: 1.8, label: "TEST"}});
  assert.deepEqual(current, {...DEFAULT_SPEC, width: 35, switchCutout: 14.2});
});

test("label-only edits reject any surprise geometry, mismatched labels and executable output", async () => {
  for (const change of [{width: 34}, {depth: 28}, {height: 9}, {switchCutout: 14}, {wall: 1.8}]) {
    await assert.rejects(propose(request, () => patch({...change, label: "2026"})));
  }
  for (const result of [patch({label: "OK"}), patch({label: ""}), patch({label: "2026", run: "print"}),
    patch(JSON.parse('{"__proto__":{"width":45}}')), {kind: "print"}, {kind: "proposal", spec: current},
    {kind: "clarify", question: "?", spec: current}, {kind: "clarify", question: "x".repeat(241)}]) {
    await assert.rejects(propose(request, () => result));
  }
  await assert.rejects(propose({prompt: "Đổi chữ thành 2, giữ nguyên lỗ switch 14,2", current},
    () => patch({label: "2", wall: 2.5})));
  assert.deepEqual(current, {...DEFAULT_SPEC, width: 35, switchCutout: 14.2});
});

test("validate final geometry and units against the existing CAD implementation", async () => {
  for (const [prompt, changes] of [["Lỗ 27", {switchCutout: 27}], ["Rộng 18", {width: 18}],
    ["Rộng 19 cm", {width: 19}], ["Cao 1", {height: "1"}], ["Chữ 123456789", {label: "123456789"}],
    ["Rộng 35", {width: 40}], ["Lỗ 14", {switchCutout: null}]]) {
    await assert.rejects(propose({prompt, current}, () => patch(changes)));
  }
});

test("auth, forbidden fields and malformed input are blocked before any provider call", async t => {
  let calls = 0;
  const post = await start(t, () => { calls++; return patch({label: "2026"}); });
  assert.equal((await post({headers: {Authorization: "Bearer different"}})).status, 401);
  assert.equal((await post({headers: {Origin: "https://example.org"}})).status, 403);
  assert.equal((await post({headers: {"Content-Type": "text/plain"}})).status, 415);
  assert.equal((await post({suffix: "?model=fake"})).status, 404);
  assert.equal((await post({method: "PUT"})).status, 404);
  assert.equal((await post({body: "x".repeat(8193)})).status, 413);
  assert.equal((await post({body: "{"})).status, 400);
  for (const extra of [{apiKey: "x"}, {model: "x"}, {url: "x"}, {prompt: " "}, {prompt: "x".repeat(513)},
    {current: {...current, width: 0}}, {current: {...current, extra: "files"}}, {current: {}}]) {
    assert.equal((await post({body: JSON.stringify({...request, ...extra})})).status, 400);
  }
  assert.equal(calls, 0);
});

test("bad or incomplete remote responses are rejected, not logged, echoed or retried offline", async t => {
  let reply;
  const post = await start(t, openAIProvider("private-test-key", async () => reply));
  for (const malformed of [
    {status: "incomplete", output: output().output}, {...output(), error: "private-test-key"},
    {...output(), output: [...output().output, {type: "function_call"}]},
    {...output(), output: [{type: "message", role: "assistant", status: "completed",
      content: [{type: "refusal", refusal: "private-test-key"}]}]},
    output({...edit, run: true}), output({...edit, values: {label: "2026"}}),
    output({...edit, values: {...edit.values, width: 20}}),
    output({...edit, kind: "clarify", needs: "label"}),
    output({...edit, kind: "clarify", needs: "constructor", values}),
    output({...edit, values}), output({...edit, needs: "dimensions"}),
    output({...edit, values: {...edit.values, label: "x".repeat(66000)}}),
    new Response("private-test-key"), new Response("private-test-key", {status: 429}),
  ]) {
    reply = malformed instanceof Response ? malformed : Response.json(malformed);
    const {status, data} = await post();
    assert.equal(status, 502);
    assert.deepEqual(Object.keys(data), ["error"]);
    assert.ok(!data.error.includes("private-test-key"));
  }
});

test("local agent times out and prevents simultaneous requests", async t => {
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  const post = await start(t, (_, signal) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {once: true});
    entered();
  }), 250);
  const first = post();
  await ready;
  assert.equal((await post()).status, 429);
  assert.equal((await first).status, 504);
});

test("CLI fails closed when no key is configured; users cannot choose an upstream", () => {
  const run = spawnSync(process.execPath, ["server.mjs"],
    {cwd: import.meta.dirname, env: {OPENAI_API_KEY: ""}, encoding: "utf8", timeout: 4000});
  assert.equal(run.status, 1);
  assert.match(run.stderr, /OPENAI_API_KEY/);
  assert.throws(() => openAIProvider("fake", fetch, "unlisted"));
});

test("Bridge matches the full quoted name and does not treat its digits as dimensions", async () => {
  const quoted = {prompt: 'Đổi chữ thành "2026"', current};
  assert.deepEqual(await propose(quoted, offlineProvider), {kind: "proposal", spec: {...current, label: "2026"}});
  await assert.rejects(propose({prompt: 'Đổi chữ thành "MINH", giữ chữ MIN nếu cần', current},
    () => patch({label: "MIN"})), /Invalid proposal/);
  await assert.rejects(propose({prompt: 'Đổi chữ thành "20", giữ nguyên chiều rộng', current},
    () => patch({label: "20", width: 20})));
  let calls = 0;
  for (const bad of ['"MINH AN"', '“32x30x9”', '"A', '"AN" "MINH"']) {
    const reply = await propose({prompt: "rộng 36, đổi chữ thành " + bad, current},
      () => { calls++; return patch({width: 36, label: "MINH"}); });
    assert.equal(reply.kind, "clarify");
  }
  assert.equal(calls, 0);
});
