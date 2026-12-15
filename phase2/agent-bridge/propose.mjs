// No project state here. The desktop must still validate, show the diff and ask
// for confirmation against the same revision that supplied 'current'.
import { parsePrompt, quotedLabel, validateSpec } from "../../phase1/app/src/model.ts";

export const fields = ["width", "depth", "height", "wall", "switchCutout", "label"];

export function exactKeys(obj, keys) {
  return !!obj && typeof obj === "object" && !Array.isArray(obj)
    && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}

export function validRequest(data) {
  return exactKeys(data, ["prompt", "current"]) && typeof data.prompt === "string"
    && data.prompt.length <= 512 && !!data.prompt.trim()
    && exactKeys(data.current, fields)
    && fields.every(k => k === "label" ? typeof data.current[k] === "string" : Number.isFinite(data.current[k]))
    && !validateSpec(data.current).length;
}

// Explicit offline choice for local harnesses only. The AI endpoint never
// retries unsuccessful AI requests with a different interpretation.
export function offlineProvider({prompt, current}) {
  try {
    const next = parsePrompt(prompt, current);
    return {kind: "proposal", patch: Object.fromEntries(
      fields.filter(k => next[k] !== current[k]).map(k => [k, next[k]])
    )};
  } catch {
    return {kind: "clarify", question: "Bạn muốn đổi chữ hay kích thước nào (mm)?"};
  }
}

function reject() {
  throw new Error("Invalid proposal");
}

// A numeric label (including “đổi chữ thành 2026”) is not a new wall or
// switch size. Reject a whole mixed proposal instead of applying part of it.
function permitsDimension(key, prompt, next, previous) {
  const text = prompt.toLowerCase()
    .replace(/["“'‘][^"”'’]*["”'’]/gu, " ")
    .replace(/(?:chữ|nhãn|tên|label|text)(?:\s+trên\s+nắp)?\s*(?:là|thành|sang|to|:|=)?\s*[a-z0-9]+/gu, " ");
  if (/\d\s*(?:cm|inches|inch|in|m|")(?=$|[\s,;.!])/u.test(text)) return false;
  const numbers = [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map(m => Number(m[0].replace(",", ".")));
  const relative = /tăng|giảm|thêm|bớt|hơn|increase|decrease|add|reduce|[+-]/u.test(text);
  if (!numbers.some(n => n === next ||
      (relative && Math.abs(Math.abs(next - previous) - n) < 1e-8))) return false;
  const triple = /\d\s*[x×*]\s*\d+(?:[.,]\d+)?\s*[x×*]\s*\d/u.test(text);
  switch (key) {
    case "width": return triple || /rộng|ngang|width|wider/u.test(text);
    case "depth": return triple || /sâu|dài|depth|deeper|length/u.test(text);
    case "height": return triple || /cao|height|tall/u.test(text);
    case "wall": return /dày|vách|wall|thick|(?:^|[,;])\s*thành\s+\d|thành vỏ/u.test(text);
    case "switchCutout": return /lỗ|khoét|switch|cutout|hole/u.test(text);
  }
}

export async function propose(data, provider, signal) {
  if (!validRequest(data)) throw new Error("Invalid input");
  // Invalid literals cannot be turned into partial labels by either provider.
  let literal;
  try { literal = quotedLabel(data.prompt.trim()); }
  catch { return {kind: "clarify", question: "Nhập một tên gồm 1–8 ký tự A–Z hoặc 0–9, không dấu cách."}; }
  const prompt = data.prompt.trim().normalize("NFC");
  const current = Object.freeze({...data.current});
  const result = await provider(Object.freeze({prompt, current}), signal);
  signal?.throwIfAborted();
  if (result?.kind === "clarify") {
    const q = result.question;
    if (!exactKeys(result, ["kind", "question"]) || typeof q !== "string" ||
        !q.trim() || q.length > 240 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(q)) reject();
    return {kind: "clarify", question: q.trim()};
  }
  const patch = result?.patch;
  if (result?.kind !== "proposal" || !exactKeys(result, ["kind", "patch"]) ||
      !patch || typeof patch !== "object" || Array.isArray(patch)) reject();
  if (literal && (patch.label ?? current.label) !== literal.value) reject();
  const spec = {...current};
  for (const [key, value] of Object.entries(patch)) {
    if (!fields.includes(key)) reject();
    if (current[key] === value) continue;
    if (key === "label") {
      const tokens = prompt.toUpperCase().split(/[^\p{L}\p{N}]+/u);
      if (value === "" ? !/xóa|xoá|bỏ|không|trống|remove|delete|clear|blank|no text/iu.test(prompt)
        : !tokens.includes(value)) reject();
    } else if (!Number.isFinite(value) || !permitsDimension(key, prompt, value, current[key])) {
      reject();
    }
    spec[key] = value;
  }
  if (validateSpec(spec).length) reject();
  if (fields.every(k => current[k] === spec[k])) {
    return {kind: "clarify", question: "Mẫu chưa thay đổi. Bạn muốn đổi thông số nào?"};
  }
  return {kind: "proposal", spec};
}
