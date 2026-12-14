import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILD, VERSION, newer, selectRelease, stageRelease } from "../app/src/updates.ts";

const root = "https://github.com/willpine88/prompt-to-print/releases/";
function release(version) {
  const prefix = root + "download/v" + version + "/";
  const archive = "Prompt-to-Print-" + version + "-windows-x86_64.zip";
  return {
    draft: false, prerelease: version.includes("-"), tag_name: "v" + version,
    html_url: root + "tag/v" + version,
    assets: [archive, "latest.json", "latest.json.sig"].map(name =>
      ({name, state: "uploaded", size: 100, browser_download_url: prefix + name})),
  };
}
const version = "1.0.0";
const candidate = selectRelease([release(version)], VERSION);
const expected = {version, url: candidate.archive, canInstall: true};

test("package identity follows the only build configuration and keeps the draft namespace", () => {
  const config = JSON.parse(readFileSync(new URL("../app/nsh.json", import.meta.url)));
  assert.deepEqual([VERSION, BUILD, config.id], [config.version, config.build, "app.prompttoprint.studio"]);
  assert.equal(config.updater, undefined); // installed only in publisher's isolated staging directory
  assert.deepEqual(config.capabilities.openUrl, { schemes: ["https"] });
  assert.deepEqual(config.capabilities.network.http.filter(rule => rule.host !== "127.0.0.1"), [{
    host: "api.github.com", port: 443, schemes: ["https"], methods: ["GET"],
    paths: ["/repos/willpine88/prompt-to-print/releases"],
  }]);
});

test("orders versions numerically, permits promotion but not downgrades or channel changes", () => {
  const base = "0.1.2-preview.2";
  for (const v of [base, "0.1.2-preview.1", "0.1.1", "1.0.0-dev.1", "0.1.3-beta.7",
    "0.1.2-rc.1", "0.1.2-preview.03", "0.1.3\n", "1.0.0+build", "1.0.0/../../"]) {
    assert.equal(newer(v, base), false, v);
  }
  for (const v of ["0.1.2-preview.10", "0.1.2", "0.1.10", "1.0.0"]) assert.equal(newer(v, base), true, v);
  assert.equal(newer("0.1.2-preview.1", "0.1.1"), false);
  assert.equal(newer("3.0.0-beta.12", "3.0.0-beta.2"), true);
  assert.equal(newer("3.0.0-dev.1", "2.0.0-beta.1"), false);
  const feed = ["0.3.0", "0.4.0-preview.2", "0.4.0-preview.10", "0.4.0-beta.30"].map(release);
  for (const list of [feed, [...feed].reverse()]) assert.equal(selectRelease(list, base).version, "0.4.0-preview.10");
  assert.equal(selectRelease(feed, "0.2.0").version, "0.3.0");
});

test("rejects drafts, spoofed pages, incomplete uploads and archives outside the project", () => {
  for (const change of [
    r => { r.draft = true; }, r => { r.prerelease = true; },
    r => { r.html_url += "?x=y"; }, r => { r.assets[0].size = 0; },
    r => { r.assets[0].state = "new"; }, r => { r.assets[0].name = "other.zip"; },
    r => { r.assets[0].browser_download_url = "https://example.org/file.zip"; },
  ]) {
    const r = release(version); change(r);
    assert.equal(selectRelease([r, null, {}], VERSION), null);
  }
  assert.throws(() => selectRelease({message: "API limited"}, VERSION));
});

test("partial or missing manifest, dev run and read-only installation remain manual", async () => {
  const fail = () => assert.fail("must not download or install");
  for (const index of [1, 2]) {
    const r = release(version);
    r.assets.splice(index, 1);
    const found = selectRelease([r], VERSION);
    assert.equal(found.manifest, null);
    assert.equal(await stageRelease(found, {checkForUpdate: fail}, fail), "manual");
  }
  for (const value of [null, {...expected, canInstall: false}]) {
    assert.equal(await stageRelease(candidate, {checkForUpdate: async () => value}, fail), "manual");
  }
});

test("never stages substitutions, bad signatures, corrupt downloads or downgrade attempts", async () => {
  const fail = () => assert.fail("must not install");
  for (const value of [{...expected, version: VERSION}, {...expected, url: "https://example.org/file.zip"}]) {
    await assert.rejects(stageRelease(candidate, {checkForUpdate: async () => value}, fail), /does not match/);
  }
  await assert.rejects(stageRelease({...candidate, manifest:"https://example.org/latest.json"}, {checkForUpdate: fail}, fail),
    /Untrusted/);
  for (const [stage, message] of [["check", "signature error"], ["download", "hash mismatch"], ["queue", "read only"]]) {
    const called = [];
    const step = name => {
      called.push(name);
      if (stage === name) throw new Error(message);
    };
    await assert.rejects(stageRelease(candidate, {
      checkForUpdate: async ({url}) => { assert.equal(url, candidate.manifest); step("check"); return expected; },
      downloadUpdate: async () => step("download"),
      installOnQuit: async () => step("queue"),
    }, () => {}), new RegExp(message));
    assert.deepEqual(called, ["check", "download", "queue"].slice(0, ["check", "download", "queue"].indexOf(stage) + 1));
  }
});
