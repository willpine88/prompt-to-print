import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstat, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildMeshes, DEFAULT_SPEC, to3mf, validateSpec } from "../../phase1/app/src/model.ts";
import { check, installation, readBounded, sha256, SliceError, MACHINE, MATERIAL, PROCESS, PROFILE } from "./profiles.mjs";
import { ARCHIVE_LIMIT, inspectPlate } from "./plate.mjs";

export const TIME_LIMIT = 90000;
const fields = (obj, keys) => !!obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));

export function validateJob(data) {
  check(fields(data, ["profile","spec"]), "BAD_REQUEST");
  check(data.profile === PROFILE, "PROFILE");
  const {spec} = data;
  check(fields(spec,Object.keys(DEFAULT_SPEC)) && typeof spec.label === "string" &&
    Object.keys(DEFAULT_SPEC).every(k => k === "label" || Number.isFinite(spec[k])) &&
    !validateSpec(spec).length, "BAD_REQUEST");
  // Check both the stored layout (before Bambu auto-arrange) and the actual
  // sliced objects below. This deliberately does not gate editing/3MF export.
  const [body,cap] = buildMeshes(spec);
  const expected = [];
  for (const [name,mesh] of [["Base",body],["Cap",cap]]) {
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    for (const vertex of mesh.vertices) vertex.forEach((value,i) => {
      check(value >= 0 && value <= [330,320,325][i], "OVERBED");
      min[i] = Math.min(min[i],value);
      max[i] = Math.max(max[i],value);
    });
    expected.push({name,size:max.map((v,i) => v - min[i])});
  }
  return expected;
}

function checkResult(result, expected) {
  check(result.return_code === 0 && Math.abs(result.layer_height - 0.2) < 1e-5 &&
    result.sliced_plates?.length === 1);
  const [plate] = result.sliced_plates;
  check(plate.id === 1 && !plate.warning_message && plate.objects?.length === expected.length &&
    plate.filaments?.length === 1 && plate.filaments[0].filament_id === "GFA00");
  for (const {name,size} of expected) {
    const box = plate.objects.find(o => o.name === name)?.bbox;
    check(box && [box.width,box.depth,box.height].every((v,i) => Number.isFinite(v) && Math.abs(v - size[i]) < 0.01));
    check([box.x,box.y,box.z].every((v,i) => Number.isFinite(v) &&
      v >= -1e-4 && v + size[i] <= [330,320,325][i] + 1e-4), "OVERBED");
  }
}

function run(exe, cwd, signal) {
  signal.throwIfAborted();
  // Do not pass pairing codes, API keys, user preferences or arbitrary flags.
  const env = {HOME:cwd, TMPDIR:cwd, LC_ALL:"C"};
  if (process.platform === "win32") {
    Object.assign(env, {SystemRoot:process.env.SystemRoot, WINDIR:process.env.WINDIR,
      USERPROFILE:cwd, TEMP:cwd, TMP:cwd, APPDATA:cwd, LOCALAPPDATA:cwd});
  } else env.LD_LIBRARY_PATH = dirname(exe);
  return new Promise((resolve,reject) => {
    const child = spawn(exe, ["--debug","2","--datadir","data",
      "--load-settings","machine.json;process.json","--load-filaments","filament.json",
      "--check-preset","--arrange","1","--orient","0","--mstpp","80","--mtcpp","10000",
      "--slice","0","--export-3mf","plate.gcode.3mf","model.3mf"],
    {shell:false, windowsHide:true, cwd, env, stdio:"ignore"});
    const stop = () => child.kill("SIGKILL");
    signal.addEventListener("abort",stop,{once:true});
    const detach = () => signal.removeEventListener("abort",stop);
    child.once("error", () => { detach(); reject(new SliceError("UNAVAILABLE")); });
    child.once("close", code => {
      detach();
      if (signal.aborted) reject(signal.reason);
      else if (code !== 0) reject(new SliceError("SLICE_FAILED"));
      else resolve();
    });
  });
}

async function output(bytes, signal) {
  const base = join(homedir(),"PromptToPrint"), dir = join(base,"slices");
  for (const path of [base,dir]) {
    try { await mkdir(path,{mode:0o700}); } catch (e) { if (e.code !== "EEXIST") throw e; }
    check((await lstat(path)).isDirectory(), "SLICE_FAILED");
  }
  const filename = "ptp-" + randomBytes(16).toString("hex") + ".gcode.3mf";
  const path = join(dir,filename);
  signal.throwIfAborted();
  try {
    await writeFile(path,bytes,{mode:0o600,flag:"wx",signal});
    signal.throwIfAborted();
  } catch (e) {
    if (e.code !== "EEXIST") await rm(path,{force:true});
    throw e;
  }
  return {filename,path,sha256:sha256(bytes)};
}

async function slice(geometry, expected, cancel) {
  const timer = AbortSignal.timeout(TIME_LIMIT);
  const signal = cancel ? AbortSignal.any([timer,cancel]) : timer;
  let job;
  try {
    signal.throwIfAborted();
    check(geometry.length <= 1024 * 1024, "BAD_REQUEST");
    const {exe,presets} = await installation();
    signal.throwIfAborted();
    job = await mkdtemp(join(tmpdir(),"ptp-slice-"));
    await writeFile(join(job,"model.3mf"),geometry);
    for (const [kind,preset] of Object.entries(presets)) {
      await writeFile(join(job,kind + ".json"),JSON.stringify(preset));
    }
    await run(exe,job,signal);
    const result = await readBounded(join(job,"result.json"),1024 * 1024);
    checkResult(JSON.parse(result),expected);
    const bytes = await readBounded(join(job,"plate.gcode.3mf"),ARCHIVE_LIMIT);
    const info = inspectPlate(bytes,presets.machine,expected.map(o => o.name));
    signal.throwIfAborted();
    return {kind:"sliced",profile:MACHINE,process:PROCESS,material:MATERIAL,plate:1,
      verified:true,...info,...await output(bytes,signal)};
  } catch (err) {
    if (signal.aborted) throw new SliceError(timer.aborted ? "TIMEOUT" : "CANCELLED");
    if (err instanceof SliceError) throw err;
    throw new SliceError("SLICE_FAILED");
  } finally {
    if (job) await rm(job,{recursive:true,force:true,maxRetries:2});
  }
}

export async function sliceClicker(input, signal) {
  const expected = validateJob(input);
  return slice(to3mf(input.spec),expected,signal);
}

// CLI-only Phase 0 reproducibility fixture, not a generic file upload endpoint.
export async function sliceCube(signal) {
  const location = new URL("../../tools/phase0/cube-20mm.3mf", import.meta.url);
  const cube = await readBounded(location,2048,"BAD_REQUEST");
  check(sha256(cube) === "f6c53c534267eb75229a5f52ecd003a840f03611cfae85328853b8b552298b05","BAD_REQUEST");
  return slice(cube,[{name:"Object_1",size:[20,20,20]}],signal);
}
