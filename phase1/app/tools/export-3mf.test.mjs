import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parsePrompt, to3mf } from '../src/model.ts';

const cli = fileURLToPath(new URL('./export-3mf.mjs', import.meta.url));
const prompt = 'Tạo clicker 32x30x10 mm, lỗ switch 14 mm, thành 2 mm, chữ COCA';

function sandbox(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'prompt-to-print-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) => {
    const child = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 15000 });
    if (child.error) throw child.error;
    return child;
  };
  return { cwd, run };
}

test('exports the shared model from a Vietnamese prompt into the chosen file', t => {
  const { cwd, run } = sandbox(t);
  const out = 'mẫu COCA.3mf';
  const result = run('--prompt', prompt, '--out', out);
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  const expected = parsePrompt(prompt);
  assert.equal(expected.label, 'COCA');
  assert.equal(expected.width, 32);
  assert.equal(expected.switchCutout, 14);
  assert.deepEqual(summary.spec, expected);
  assert.equal(summary.kind, 'geometry-only');
  const data = readFileSync(join(cwd, out));
  assert.equal(data.length, summary.bytes);
  assert.equal(data.readUInt32LE(), 0x04034b50);
  assert.deepEqual(data, Buffer.from(to3mf(expected)));
  assert.deepEqual(readdirSync(cwd), [out]);
});

test('help and invalid arguments never create a file', t => {
  const { cwd, run } = sandbox(t);
  const help = run('--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--prompt.*--out/);
  for (const args of [
    ['--prompt', prompt],
    ['--out', 'a.3mf'],
    ['--prompt', '  ', '--out', 'a.3mf'],
    ['--prompt', prompt, '--out', 'x.gcode'],
    ['--prompt', prompt, '--out', 'a.3mf', '--out', 'b.3mf'],
    ['--prompt', prompt, '--out', 'x.3mf', '--print'],
    ['--prompt', prompt, '--out', 'missing/x.3mf'],
    ['--prompt', 'clicker 20x20x8 mm, lỗ switch 20 mm', '--out', 'bad.3mf'],
    ['--prompt', 'đổi màu hồng', '--out', 'bad.3mf'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 1, JSON.stringify(args));
    assert.match(result.stderr, /Không thể xuất 3MF/);
  }
  assert.deepEqual(readdirSync(cwd), []);
});

test('refuses to overwrite a pre-existing export', t => {
  const { cwd, run } = sandbox(t);
  const target = join(cwd, 'existing.3mf');
  writeFileSync(target, 'previous contents');
  const result = run('--prompt', prompt, '--out', target);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /không ghi đè/);
  assert.equal(readFileSync(target, 'utf8'), 'previous contents');
});
