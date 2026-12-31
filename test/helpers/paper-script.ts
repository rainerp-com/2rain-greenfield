/**
 * BILL-IN-1: a scripted reader of papers. It knows only what a real one is
 * told: the labels and short keys of the prompt. It names no record type.
 */
import type { FileReaderModel } from '../../packages/runtime/src/file-read.js';

export type AskedPaper = Parameters<FileReaderModel['read']>[0];
type Said = Readonly<Record<string, string>>;
/** By label, as a paper prints it; lines by the label of their kind. */
export interface PaperScript {
  readonly fields?: Said;
  readonly lines?: Readonly<Record<string, readonly Said[]>>;
}

export function paperReply({ system }: AskedPaper, script: PaperScript) {
  // The form first, then each kind of line under its own heading.
  const [form = '', ...kinds] = system.split(/^(?=k\d+: )/mu);
  const said = (part: string, own: Said) =>
    Object.entries(own).map(([label, value]) => ({
      key:
        [...part.matchAll(/^- (f\d+): ([^|]+?) \|/gmu)].find(
          (one) => one[2] === label,
        )?.[1] ?? 'f999',
      value,
      snippet: `${label}: ${value}`,
      confidence: 'sure',
      file: 1,
      page: 1,
    }));
  return JSON.stringify({
    fields: said(form, script.fields ?? {}),
    lines: Object.entries(script.lines ?? {}).flatMap(([label, rows]) => {
      const at = kinds.findIndex((one) => one.includes(`: ${label}, with`));
      return rows.map((row) => ({
        kind: `k${String(at + 1)}`,
        values: said(kinds[at] ?? '', row),
      }));
    }),
  });
}
