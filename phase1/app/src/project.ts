import { Picker } from "nsh";
import { mkdir, writeFile } from "fs/promises";
import { validateSpec, type ClickerSpec } from "./model";

// Geometry inputs only. Never persist pairing data, prompts, paths or job state.
const format = "prompt-to-print.clicker";
const fields = ["format", "version", "unit", "spec"];
const parameters = ["width", "depth", "height", "wall", "switchCutout", "label"];
const limit = 4096;
const invalid = () => new Error("Dự án không hợp lệ. Mẫu và bản nháp vẫn giữ nguyên.");

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function decode(text: string, expectedKeys: number): unknown {
  // This closed schema has no ':' in any permitted key or value. Count
  // separators too, since JSON.parse silently drops duplicate properties.
  if (text.length > limit || text.match(/:/g)?.length !== expectedKeys) throw invalid();
  try { return JSON.parse(text); } catch { throw invalid(); }
}

function checked(value: unknown): ClickerSpec {
  if (!exact(value, parameters) || typeof value.label !== "string" ||
      !parameters.every(key => key === "label" || Number.isFinite(value[key]))) throw invalid();
  // Rebuild in stable order: changing property order alone must not add undo history.
  const { width, depth, height, wall, switchCutout, label } = value as ClickerSpec;
  const spec = { width, depth, height, wall, switchCutout, label };
  const errors = validateSpec(spec);
  if (errors.length) throw new Error(errors.join(" "));
  return spec;
}

export function parseDraft(text: string): ClickerSpec {
  return checked(decode(text, parameters.length));
}

export function parseProject(text: string): ClickerSpec {
  const data = decode(text, fields.length + parameters.length);
  if (!exact(data, fields) || data.format !== format || data.unit !== "mm") throw invalid();
  if (data.version !== 1) throw new Error("Chỉ mở được dự án clicker phiên bản 1.");
  return checked(data.spec);
}

export function projectText(spec: ClickerSpec): string {
  return JSON.stringify({ format, version: 1, unit: "mm", spec: checked(spec) }, null, 2) + "\n";
}

export async function exportProject(spec: ClickerSpec): Promise<string> {
  const text = projectText(spec);
  const folder = "${homeDir}/PromptToPrint";
  // NSH writeFile replaces an existing path. Always create a fresh, app-generated name.
  const name = "clicker-" + Date.now() + "-" + crypto.randomUUID() + ".ptp.json";
  await mkdir(folder, { recursive: true });
  await writeFile(folder + "/" + name, text);
  return "PromptToPrint/" + name;
}

export async function pickProject(): Promise<ClickerSpec | null> {
  const files = await Picker.pickFiles({
    multiple: false, maxSize: limit, filters: [{name: "Prompt to Print (.ptp.json)", extensions: ["json"]}],
  });
  if (!files.length) return null;
  const item = files[0]!;
  if (files.length !== 1 || !/\.ptp\.json$/i.test(item.name)) throw new Error("Chọn một tệp .ptp.json.");
  if (item.status !== "read" || !item.file || item.size > limit || item.file.size > limit) {
    throw new Error("Tệp dự án không được vượt quá 4 KiB.");
  }
  const bytes = new Uint8Array(await item.file.arrayBuffer());
  if (bytes.length > limit || bytes.length !== item.size) throw invalid();
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw invalid(); }
  return parseProject(text);
}
