import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { reviewJob, copyReviewPath, verifyPackage } from "../app/src/handoff.ts";

const home = "C:\\Users\\Cắt lớp & 100%";
const filename = "ptp-" + "ab12".repeat(8) + ".gcode.3mf";
const path = home + "\\PromptToPrint\\slices\\" + filename;
const bytes = Uint8Array.of(80, 75, 3, 4, 128, 254, 0, 30);
const job = {
  kind: "sliced", verified: true, plate: 1, filename, path, layers: 20,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  profile: "Bambu Lab A2L 0.4 nozzle", process: "0.20mm Standard @BBL A2L",
  material: "Bambu PLA Basic @BBL A2L 0.4 nozzle",
};
const review = reviewJob(job, home);
const alias = "${homeDir}/PromptToPrint/slices/" + filename;
const current = () => job;

test("freeze a minimal review of a single verified A2L plate", () => {
  assert.deepEqual(review, job);
  assert.ok(Object.isFrozen(review));
  assert.deepEqual(reviewJob({ ...job, print: true, url: "unknown:", token: "secret" }, home), job);
  assert.equal(reviewJob(null, home), null);
  for (const bad of [
    { kind: "exported" }, { verified: false }, { verified: "true" }, { plate: 2 },
    { profile: "Bambu Lab A2L 0.6 nozzle" }, { material: "ABS" }, { process: "0.2" },
    { sha256: "ab".repeat(31) }, { sha256: "x".repeat(64) }, { layers: 0 }, { layers: 0.5 },
    { path: "D:\\other\\" + filename }, { filename: "../plate.gcode.3mf" },
    { path: path + "?print=1" }, { filename: filename + "\n" }, { filename: "plate.3mf" },
  ]) assert.equal(reviewJob({ ...job, ...bad }, home), null);
});

test("only the exact app-owned path is accepted; no UNC, remote scheme, traversal, alias or control chars", () => {
  for (const root of [
    "\\\\server\\files", "\\\\?\\C:\\Users\\Person", "C:profile", "Z:\\a\\..\\other", "C:\\user\u202e",
    "https://other", "file://demo", "//server", "/home/../etc", "/home//public", "", null,
  ]) {
    const dir = String(root).includes("\\") ? "\\PromptToPrint\\slices\\" : "/PromptToPrint/slices/";
    assert.equal(reviewJob({ ...job, path: root + dir + filename }, root), null);
  }
  assert.ok(reviewJob({ ...job, path: "/home/test/PromptToPrint/slices/" + filename }, "/home/test"));
});

test("copy rechecks byte content and writes exactly a raw local path, not a command or URI", async () => {
  const reads = [], writes = [];
  const read = async x => { reads.push(x); return bytes; };
  const open = async path => { writes.push(path); return "written"; };
  assert.equal(await verifyPackage(review, current, home, read), "valid");
  assert.deepEqual(writes, []);
  assert.equal(await copyReviewPath(review, current, home, read, open), "copied");
  assert.deepEqual(reads, [alias, alias]);
  assert.deepEqual(writes, [path]);
});

test("no stale or forged confirmation, including cancellation or changing model during a read", async () => {
  let reads = 0, attempts = 0;
  const read = async () => { reads++; return bytes; };
  const open = async () => { attempts++; return "written"; };
  for (const next of [null, { ...job, sha256: "00".repeat(32) }, { ...job, layers: 8 }, { ...job, plate: 2 }]) {
    assert.equal(await copyReviewPath(review, () => next, home, read, open), "stale");
  }
  assert.equal(await copyReviewPath({ ...review, material: "ABS" }, current, home, read, open), "stale");
  assert.equal(reads, 0);
  let active = job;
  const pending = copyReviewPath(review, () => active, home, read, open);
  active = null;
  assert.equal(await pending, "stale");
  assert.equal(reads, 1);
  assert.equal(attempts, 0);
});

test("missing, empty, oversized or altered local files never open", async () => {
  let attempts = 0;
  for (const data of [null, new Uint8Array(), { length: 64 * 1024 * 1024 + 1 }, bytes.slice(1)]) {
    const read = async () => { if (!data) throw Error("missing"); return data; };
    assert.equal(await copyReviewPath(review, current, home, read, async () => { attempts++; }), "invalid");
  }
  assert.equal(attempts, 0);
});

test("clipboard refusals and unreported writes never imply success or trigger retries", async () => {
  let attempts = 0;
  for (const result of ["failed", "requested", "error"]) {
    const write = async () => {
      attempts++;
      if (result === "error") throw Error("no clipboard");
      return result;
    };
    assert.equal(await copyReviewPath(review, current, home, async () => bytes, write),
      result === "requested" ? "requested" : "failed");
  }
  assert.equal(attempts, 3);
});

// Offline contract fixture only. No protocol grant, transport, production
// adapter or print command. Never included in the shipped desktop application.
test("documented future Bambu Connect import URI has a fixed schema and no dispatch", () => {
  const jobName = review.filename.slice(0, -".gcode.3mf".length);
  const uri = new URL("bambu-connect://import-file?path=" + encodeURIComponent(review.path) +
    "&name=" + encodeURIComponent(jobName) + "&version=1.0.0");
  assert.equal(uri.hostname, "import-file");
  assert.deepEqual([...uri.searchParams], [["path", path], ["name", filename.split(".")[0]], ["version", "1.0.0"]]);
  assert.ok(uri.href.includes("%20%26%20100%25"));
});
