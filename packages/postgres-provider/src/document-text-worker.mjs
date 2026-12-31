// FILE-SEARCH-1: reads the words of one file.
// Started by file-text-read.ts under `prlimit` (address space, CPU, no core
// file), with an empty environment and only stdin/stdout: one file's bytes in,
// one JSON line out -- its text, or why there is none.
import { Buffer } from 'node:buffer';
import process from 'node:process';
import {
  FILE_TEXT_LIMITS,
  FileTextRefusal,
  readExcelText,
  readPlainText,
  readWordText,
} from '@north-star/runtime/file-text';
import { readPdfText } from './document-text-pdf.mjs';

const READERS = {
  pdf: readPdfText,
  word: readWordText,
  excel: readExcelText,
  text: readPlainText,
};

try {
  const read = READERS[process.argv[2]];
  if (!read) throw new Error('format');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > FILE_TEXT_LIMITS.fileBytes) throw new Error('size');
    chunks.push(chunk);
  }
  const text = await read(Buffer.concat(chunks, size));
  process.stdout.write(`${JSON.stringify({ text })}\n`);
} catch (error) {
  if (error instanceof FileTextRefusal)
    process.stdout.write(
      `${JSON.stringify({ refused: { code: error.code, message: error.message } })}\n`,
    );
  else process.exitCode = 1;
}
