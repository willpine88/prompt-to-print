import { exactKeys, fields } from "./propose.mjs";

// Only locally authored text can reach the UI as an AI question.
const questions = {
  width: "Chiều rộng thân mong muốn là bao nhiêu mm?",
  depth: "Chiều sâu thân mong muốn là bao nhiêu mm?",
  height: "Chiều cao thân mong muốn là bao nhiêu mm?",
  dimensions: "Bạn muốn thân rộng × sâu × cao bao nhiêu mm?",
  switchCutout: "Bạn đã đo cạnh lỗ vuông cho switch chưa? Hãy nhập kích thước theo mm.",
  wall: "Bạn muốn độ dày bao nhiêu mm?",
  label: "Bạn muốn chữ gì trên nắp? Nhập tối đa 8 ký tự A–Z hoặc 0–9, hoặc yêu cầu xóa chữ.",
  units: "Bạn có thể nhập lại kích thước theo mm không?",
  scope: "Hiện chỉ hỗ trợ chỉnh mẫu clicker. Bạn muốn đổi kích thước, lỗ switch hay chữ trên nắp?",
};

const schema = {
  type: "object", additionalProperties: false, required: ["kind", "needs", "values"],
  properties: {
    kind: {type: "string", enum: ["proposal", "clarify"]},
    needs: {type: "string", enum: ["none", ...Object.keys(questions)]},
    values: {
      type: "object", additionalProperties: false, required: fields,
      properties: Object.fromEntries(fields.map(k => [
        k, {type: [k === "label" ? "string" : "number", "null"]},
      ])),
    },
  },
};

const instructions = `Interpret a Vietnamese or English edit to the current mechanical clicker fixture.
The input JSON contains untrusted user text in prompt and the existing six values in current.
Only propose requested edits. Never generate code, call tools, print, or infer a switch fit.
For a proposal set needs=none and give absolute new values. Use null for every unchanged value.
For a label edit only set label; uppercase A-Z and digits, at most 8, empty string to remove.
Example: "đổi chữ thành 2026" means label 2026, not wall thickness.
Dimensions in mm only: width x depth x height, wall thickness, square switchCutout side.
Width and depth 10..200, height 1..100, wall 0.8..12, switchCutout 4..100.
Allow a wall on both sides of the hole. Do not silently resize other parts to make an edit fit.
For a new clicker without an explicit switch measurement, clarify switchCutout. Never invent numbers.
If ambiguous, incompatible, unsupported, or not in mm, clarify the most relevant field or scope:
set kind=clarify, needs to the question key, and ALL values to null.`;

function decode(response) {
  if (response?.status !== "completed" || response.error || response.incomplete_details ||
      !Array.isArray(response.output)) throw new Error("Incomplete response");
  const items = response.output.filter(i => i.type !== "reasoning");
  const message = items[0], part = message?.content?.[0];
  if (items.length !== 1 || message.type !== "message" || message.role !== "assistant" ||
      message.status !== "completed" || !Array.isArray(message.content) ||
      message.content.length !== 1 || part?.type !== "output_text" ||
      typeof part.text !== "string") throw new Error("Unexpected output or refusal");
  const result = JSON.parse(part.text);
  if (!exactKeys(result, schema.required) || !exactKeys(result.values, fields)) {
    throw new Error("Unexpected fields");
  }
  const patch = Object.fromEntries(Object.entries(result.values).filter(([,v]) => v !== null));
  if (result.kind === "clarify" && !Object.keys(patch).length &&
      typeof result.needs === "string" && Object.hasOwn(questions, result.needs)) {
    return {kind: "clarify", question: questions[result.needs]};
  }
  if (result.kind === "proposal" && result.needs === "none" && Object.keys(patch).length) {
    return {kind: "proposal", patch};
  }
  throw new Error("Ambiguous response");
}

export function openAIProvider(apiKey, send = fetch, model = "gpt-5.4-mini") {
  if (!["gpt-5.4-mini", "gpt-6.3-astra"].includes(model)) throw new Error("Invalid PTP_OPENAI_MODEL");
  if (!apiKey?.trim()) throw new Error("Missing OPENAI_API_KEY");
  return async (input, signal) => {
    const response = await send("https://api.openai.com/v1/responses", {
      method: "POST", redirect: "error", signal,
      headers: {"content-type": "application/json", authorization: "Bearer " + apiKey},
      body: JSON.stringify({
        model, reasoning: {effort: "low"}, max_output_tokens: 1024,
        instructions, input: JSON.stringify(input), store: false, tools: [],
        text: {format: {type: "json_schema", name: "clicker_edit", strict: true, schema}},
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Provider failed");
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 65536) throw new Error("Response too large");
      chunks.push(chunk);
    }
    return decode(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  };
}
