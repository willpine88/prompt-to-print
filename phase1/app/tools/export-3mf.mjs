#!/usr/bin/env node
// Node 24+: execute the same TypeScript model as the app without a build step.
import { writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { parseArgs } from 'node:util';
import { parsePrompt, validateSpec, to3mf } from '../src/model.ts';

const usage = 'node tools/export-3mf.mjs --prompt "Tạo clicker chữ COCA" --out clicker.3mf';
const note = 'Chỉ có hình học. Chưa kiểm tra độ vừa của switch, chưa slice và chưa gửi lệnh in.';

function main() {
  const { values } = parseArgs({
    options: {
      prompt: { type: 'string', multiple: true },
      out: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(usage + '\nChọn tên tệp mới. ' + note);
    return;
  }
  if (values.prompt?.length !== 1 || values.out?.length !== 1 ||
      !values.prompt[0].trim() || !values.out[0].trim()) {
    throw new Error('Cần đúng một --prompt và một --out.\n' + usage);
  }
  const out = values.out[0];
  if (extname(out).toLowerCase() !== '.3mf') {
    throw new Error('--out phải có đuôi .3mf.');
  }
  const spec = parsePrompt(values.prompt[0].trim());
  const issues = validateSpec(spec);
  if (issues.length) throw new Error(issues.join('\n'));
  const bytes = to3mf(spec);
  // Exclusive creation: never truncate an existing export or follow a final symlink.
  writeFileSync(out, bytes, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ out, bytes: bytes.length, spec, kind: 'geometry-only', note }, null, 2));
}

try {
  main();
} catch (error) {
  const message = error.code === 'EEXIST' ? 'Tệp đã tồn tại, không ghi đè: ' + error.path
    : error.code === 'ENOENT' ? 'Không tìm thấy thư mục đích: ' + error.path
    : error.message || String(error);
  console.error('Không thể xuất 3MF: ' + message);
  process.exitCode = 1;
}
