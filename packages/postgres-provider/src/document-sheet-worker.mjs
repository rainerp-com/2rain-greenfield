// FILL-FROM-FILE s2a: the spreadsheet parser worker (docs/design-notes/FILL-FROM-FILE.md §4).
// Started by document-content.ts under `prlimit` (address space, CPU, no core
// file), with an empty environment and only stdin/stdout: it reads one file's
// bytes from stdin and writes one JSON line -- the tables, or the refusal by
// name. It evaluates nothing: no formula, no macro, no external link.
import { Buffer } from 'node:buffer';
import process from 'node:process';
import {
  FileTableRefusal,
  readFileTables,
} from '../../runtime/src/file-table.mjs';

const format = process.argv[2];
const limits = JSON.parse(process.argv[3] ?? 'null');

try {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    // The caller checked the size already; a larger input is never parsed.
    if (!(size <= limits.fileBytes)) throw new Error('sheet size');
    chunks.push(chunk);
  }
  const tables = readFileTables(Buffer.concat(chunks, size), format, limits);
  process.stdout.write(`${JSON.stringify({ tables })}\n`);
} catch (error) {
  if (error instanceof FileTableRefusal)
    process.stdout.write(
      `${JSON.stringify({ refused: { code: error.code, message: error.message } })}\n`,
    );
  else process.exitCode = 1;
}
