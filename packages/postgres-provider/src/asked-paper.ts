/**
 * BANK-LINES-1: a PDF or a picture that a person gives to a button is checked,
 * scanned and read once by an AI without a tool, on the question of the button's
 * own act. The bytes stay in memory; what is held is the act's text of the answer.
 * It knows no act. Where no reader is set up nothing is read, and a file is never
 * read without a scan.
 */
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import {
  fileReadParts,
  FileReadRefusal,
  FORM_FILL_LIMITS,
  type FileReaderModel,
} from '../../runtime/src/file-read.js';
import { documentDigest, type DocumentScanner } from './document-content.js';
import { fileIntake } from './file-intake.js';

export interface PaperServices {
  readonly model: FileReaderModel;
  readonly scanner: Pick<DocumentScanner, 'scan'>;
}
/** What an act asks of a paper, and its answer as the text that is held. */
export interface PaperQuestion {
  readonly system: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly held: (reply: string, sha256: string) => string;
}
export type AskedPaper = (
  file: { readonly name: string; readonly bytes: Uint8Array },
  question: PaperQuestion,
) => Promise<{ readonly text: string } | { readonly problem: string }>;

const TYPES = [
  ['application/pdf', '%PDF-'],
  ['image/png', '\u0089PNG'],
  ['image/jpeg', '\u00ff\u00d8\u00ff'],
] as const;
/** By its first bytes, whatever it is called; null for anything else. */
export const paperType = (bytes: Uint8Array) => {
  const head = Buffer.from(bytes.subarray(0, 8)).toString('latin1');
  return TYPES.find(([, mark]) => head.startsWith(mark))?.[0] ?? null;
};

const AT_ONCE = 2;
const READ_MILLISECONDS = 120_000;

export function askedPaper({ model, scanner }: PaperServices): AskedPaper {
  const intake = fileIntake(scanner);
  let under = 0;
  return async ({ name, bytes }, question) => {
    if (under >= AT_ONCE)
      return { problem: 'Other files are being read. Try again in a moment.' };
    under += 1;
    try {
      const signal = AbortSignal.timeout(READ_MILLISECONDS);
      const file = await intake(
        {
          fileName: name,
          declaredType: paperType(bytes) ?? '',
          bytes: Buffer.from(bytes),
        },
        signal,
      );
      if (file.pages > FORM_FILL_LIMITS.pdfPages)
        return {
          problem: `This file has more than ${String(FORM_FILL_LIMITS.pdfPages)} pages. Bring it in parts.`,
        };
      const answer = await model.read({
        system: question.system,
        parts: fileReadParts([file]),
        schema: question.schema,
        signal,
      });
      if (answer.stop !== 'end')
        return {
          problem:
            answer.stop === 'refusal'
              ? 'The assistant declined to read this file.'
              : 'The assistant could not finish reading. Bring fewer pages at a time.',
        };
      return {
        text: question.held(answer.text, documentDigest(Buffer.from(bytes))),
      };
    } catch (error) {
      return {
        problem:
          error instanceof FileReadRefusal ||
          error instanceof DocumentRequestError
            ? error.message
            : 'The file could not be read. Try again.',
      };
    } finally {
      under -= 1;
    }
  };
}
