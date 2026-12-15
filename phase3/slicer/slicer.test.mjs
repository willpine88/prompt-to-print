import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm, readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { crc32, deflateRawSync } from "node:zlib";
import { DEFAULT_SPEC, to3mf } from "../../phase1/app/src/model.ts";
import { validateJob, sliceClicker, sliceCube } from "./engine.mjs";
import { createSlicer } from "./server.mjs";
import { inspectPlate, metadata, toolpath } from "./plate.mjs";
import { installation, factory, readBounded, sha256, PROFILE, MODEL, MACHINE, MATERIAL, PROCESS, BED, TEMPLATES } from "./profiles.mjs";

const input = {profile:PROFILE,spec:DEFAULT_SPEC};
const overbed = {...input,spec:{...DEFAULT_SPEC,label:"COCA",width:200}};
const invalid = {code:"INVALID_PLATE"};
const temp = async t => {
  const dir = await mkdtemp(join(tmpdir(),"ptp-test-slice-"));
  t.after(() => rm(dir,{force:true,recursive:true}));
  return dir;
};

test("401 mm layout remains editable/exportable, but neither CLI worker nor API slices it", async () => {
  assert.ok(to3mf(overbed.spec).length > 1000);
  assert.throws(() => validateJob(overbed),{code:"OVERBED"});
  await assert.rejects(sliceClicker(overbed),{code:"OVERBED"});
  assert.deepEqual(validateJob(input),[{name:"Base",size:[30,30,10]},{name:"Cap",size:[26,26,2.6]}]);
});

test("only exact clicker dimensions and pinned recipe, never a path or flags", () => {
  for (const bad of [null, {spec:DEFAULT_SPEC}, {...input, file:"test.3mf"}, {...input,flags:["--help"]},
    {...input,spec:{...DEFAULT_SPEC,path:"x"}}, {...input,spec:{...DEFAULT_SPEC,switchCutout:"14"}},
    {...input,spec:{...DEFAULT_SPEC,label:"A/B"}}, {...input,spec:{...DEFAULT_SPEC,wall:NaN}}]) {
    assert.throws(() => validateJob(bad),{code:"BAD_REQUEST"});
  }
  assert.throws(() => validateJob({...input,profile:"a2l-06"}),{code:"PROFILE"});
});

test("reject non-pinned executable, factory edit and oversize file before processing",async t => {
  const dir = await temp(t);
  const exe = join(dir,process.platform === "win32" ? "bambu-studio.exe" : "bambu-studio");
  await writeFile(exe,"not the pinned engine");
  await assert.rejects(installation(exe),{code:process.arch === "x64" && ["win32","linux"].includes(process.platform) ? "PROFILE" : "UNAVAILABLE"});
  await assert.rejects(readBounded(exe,5),invalid);
  await mkdir(join(dir,"machine"));
  await writeFile(join(dir,"machine",MODEL + ".json"),'{"name":"Bambu Lab A2L","model_id":"N9"}');
  await assert.rejects(factory(dir),{code:"PROFILE"});
});

const xml = '<header_item key="X-BBL-Client-Version" value="02.09.02.65"/><plate>' +
  '<metadata key="index" value="1"/><metadata key="outside" value="false"/>' +
  '<metadata key="printer_model_id" value=""/><metadata key="nozzle_diameters" value="0.4"/>' +
  '<metadata key="prediction" value="1181"/><metadata key="weight" value="3.63"/>' +
  '<object identify_id="8" name="Object_1" skipped="false" />' +
  '<filament id="1" tray_info_idx="GFA00" type="PLA" used_g="3.63" used_for_object="true"/>' +
  '</plate>';
const names = ["Object_1"];
const gcode = [
  "; BambuStudio 02.09.02.65","; total layer number: 1","G1 X10 Y10 E20","; CHANGE_LAYER",
  "; Z_HEIGHT: 0.2","; OBJECT_ID: 8","G1 X4 Y5","G1 X8 Y9 E.6","G1 X4 Y3 E-.4",
  "; MACHINE_END_GCODE_START","G1 X0 Y50 E10","; EXECUTABLE_BLOCK_END"
].join("\n");

test("read plate estimates once; absent estimates stay unknown",() => {
  const data = metadata(xml,names);
  assert.equal(data.grams,3.63);
  assert.equal(data.seconds,1181);
  const absent = xml.replace(/<metadata key="(prediction|weight)"[^>]*>/g,"");
  assert.equal(metadata(absent,names).grams,3.63);
  const missing = metadata(absent.replace('used_g="3.63"',''),names);
  assert.equal(missing.grams,null);
  assert.equal(missing.seconds,null);
});

test("reject multiple plates, skipped, outside, wrong nozzle, model, version or non-PLA", () => {
  for (const altered of [xml + "<plate></plate>",xml.replace('skipped="false"','skipped="true"'),
    xml.replace('value="false"','value="true"'),xml.replace('value="0.4"','value="0.6"'),
    xml.replace('value=""','value="X1"'),xml.replace('02.09.02.65','02.09.02.64'),xml.replace('PLA','ABS'),
    xml.replace('3.63','NaN'),xml.replace('1181','-15')]) assert.throws(() => metadata(altered,names),invalid);
  assert.throws(() => metadata(xml,["Base","Cap"]),invalid);
});

test("sample only actual printed paths; reject empty, truncated, mixed modes or out-of-bounds",() => {
  const ids = new Set(["8"]);
  assert.deepEqual(toolpath(gcode,ids),{layers:1,preview:[{z:0.2,lines:[[4,5,8,9]]}]});
  for (const altered of [gcode.replace("E.6","E-.6"),gcode.replace("X8","X340"),
    gcode.replace("G1 X8","G91\nG1 X8"),gcode.replace("EXECUTABLE_BLOCK_END",""),
    gcode.replace("layer number: 1","layer number: 5")]) assert.throws(() => toolpath(altered,ids),invalid);
  assert.throws(() => toolpath(gcode,new Set(["8","12"])),invalid);
  const dense = gcode.replace("G1 X8 Y9 E.6", "G1 X8 Y9 E.6\nG1 X5 Y3 E.2\n".repeat(800));
  assert.equal(toolpath(dense,ids).preview[0].lines.length,500);
});

// Very small synthetic vendor-like archive. Never redistributes vendor presets or G-code.
function archive(parts) {
  const bodies = [], dir = [];
  let pos = 0;
  for (const [key,raw] of Object.entries(parts)) {
    const name = Buffer.from("Metadata/" + key);
    const data = Buffer.from(raw), packed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(8,8);
    local.writeUInt32LE(crc32(data),14);
    local.writeUInt32LE(packed.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(name.length,26);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50);
    local.copy(index,6,4,30);
    index.writeUInt32LE(pos,42);
    dir.push(index,name);
    bodies.push(local,name,packed);
    pos += local.length + name.length + packed.length;
  }
  const end = Buffer.alloc(22), central = Buffer.concat(dir);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(dir.length/2,8);
  end.writeUInt16LE(dir.length/2,10);
  end.writeUInt32LE(central.length,12);
  end.writeUInt32LE(pos,16);
  return Buffer.concat([...bodies,central,end]);
}

test("cross-check metadata, machine templates, MD5, CRC, decompression bounds and one non-empty toolpath", () => {
  const machine = {printable_area:["0x0","330x0","330x320","0x320"],...Object.fromEntries(TEMPLATES.map(k=>[k,k]))};
  const project = {...machine,printer_model:MODEL,printer_settings_id:MACHINE,print_settings_id:PROCESS,
    filament_settings_id:[MATERIAL],filament_ids:["GFA00"],filament_type:["PLA"],nozzle_diameter:["0.4"],
    layer_height:"0.2",curr_bed_type:BED,enable_arc_fitting:"0",use_relative_e_distances:"1",
    printable_height:"325",bed_exclude_area:[]};
  const sample = {"project_settings.config":JSON.stringify(project),"slice_info.config":xml,"plate_1.gcode":gcode,
    "plate_1.gcode.md5":createHash("md5").update(gcode).digest("hex")};
  const good = archive(sample);
  assert.equal(inspectPlate(good,machine,names).layers,1);
  const corrupted = Buffer.from(good);
  corrupted[70] ^= 1;
  const spoofedSize = Buffer.from(good);
  spoofedSize.writeUInt32LE(0xfffffff0,good.readUInt32LE(good.length - 6) + 24);
  for (const bad of [corrupted,spoofedSize,good.subarray(0,-6),archive({...sample,"plate_2.gcode":"x"}),
    archive({...sample,"plate_1.gcode":"truncated"}),archive({...sample,"plate_1.gcode.md5":"0".repeat(32)})]) {
    assert.throws(() => inspectPlate(bad,machine,names),invalid);
  }
  assert.throws(() => inspectPlate(good,{...machine,layer_change_gcode:"wrong"},names),{code:"PROFILE"});
});

async function serve(t,worker) {
  const pairingCode = randomBytes(16).toString("hex");
  const server = createSlicer({pairingCode,worker});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => { server.close(); server.closeAllConnections(); });
  const url = "http://127.0.0.1:" + server.address().port + "/v1/slice";
  return (payload = input,extra = {},signal) => fetch(url,{method:"POST",signal,
    headers:{"Content-Type":"application/json",Authorization:"Bearer " + pairingCode,...extra},
    body:JSON.stringify(payload)});
}

test("HTTP refuses bad pairing, browser origin, huge body, invalid recipe and oversized bed",async t => {
  const post = await serve(t);
  assert.equal((await post(input,{Authorization:"Bearer 000"})).status,401);
  assert.equal((await post(input,{Origin:"https://example.org"})).status,403);
  assert.equal((await post(input,{"Content-Type":"text/plain"})).status,415);
  assert.equal((await post("x".repeat(2100))).status,413);
  assert.equal((await (await post({...input,profile:"A1"})).json()).code,"PROFILE");
  assert.equal((await (await post(overbed)).json()).code,"OVERBED");
});

test("one active job; disconnect cancels; failures never include internal error details",async t => {
  const started = Promise.withResolvers(), ended = Promise.withResolvers();
  const post = await serve(t,async (_input,signal) => {
    if (started.done) throw new Error("private path");
    started.done = true;
    started.resolve();
    await once(signal,"abort");
    ended.resolve();
    signal.throwIfAborted();
  });
  const controller = new AbortController();
  const first = post(input,{},controller.signal).catch(() => null);
  await started.promise;
  assert.equal((await post()).status,429);
  controller.abort();
  await first; await ended.promise;
  const failed = await post();
  assert.equal(failed.status,502);
  assert.doesNotMatch(await failed.text(),/private path/);
});

test("real pinned Bambu Studio: cube, paired clicker, cancellation and invalidated checksum",{
  skip:process.env.PTP_TEST_REAL_SLICE !== "1"
},async t => {
  const dir = await temp(t);
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const old = process.env[key];
  process.env[key] = dir;
  t.after(() => { if (old) process.env[key] = old; else delete process.env[key]; });
  const {presets} = await installation();
  const cube = await sliceCube();
  assert.equal(cube.layers,100);
  assert.ok(Math.abs(cube.grams - 3.63) <= 0.03 && Math.abs(cube.seconds - 1181) < 10);
  const post = await serve(t);
  const res = await post();
  assert.equal(res.status,200);
  const raw = await res.text();
  assert.ok(Buffer.byteLength(raw) < 1024*1024);
  const result = JSON.parse(raw);
  assert.equal(result.layers,50);
  assert.ok(Math.abs(result.grams - 5.5) <= 0.03 && Math.abs(result.seconds - 1122) < 10);
  assert.equal(result.preview.length,20);
  assert.ok(result.preview.every(sample=>sample.lines.length <= 500 && sample.lines.length > 0));
  const bytes = await readFile(result.path);
  assert.equal(sha256(bytes),result.sha256);
  bytes[150] ^= 1;
  assert.throws(() => inspectPlate(bytes,presets.machine,["Base","Cap"]),invalid);
  const cancel = new AbortController();
  const pending = sliceClicker(input,cancel.signal);
  cancel.abort();
  await assert.rejects(pending,{code:"CANCELLED"});
  assert.equal((await readdir(join(dir,"PromptToPrint","slices"))).length,2);
});
