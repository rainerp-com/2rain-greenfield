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
import { readPdfPictures } from './document-text-pictures.mjs';

const READERS = {
  pdf: readPdfText,
  word: readWordText,
  excel: readExcelText,
  text: readPlainText,
  // FILE-SEARCH-2: not its words but the pictures of these pages.
  pictures: (bytes) => readPdfPictures(bytes, JSON.parse(process.argv[3])),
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
  const bytes = Buffer.concat(chunks, size);
  let answer;
  try {
    answer = { text: await read(bytes) };
  } catch (error) {
    // What a reader did not foresee is the file's fault too: a broken one.
    answer = {
      refused: {
        code: error instanceof FileTextRefusal ? error.code : 'damaged',
      },
    };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
} catch {
  process.exitCode = 1;
}
