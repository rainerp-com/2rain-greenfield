/**
 * SCAN-1: a paper may print the code of its record, as a QR code or as bars, and
 * a label is a paper on a small sheet that prints little else. Both stand on the
 * design of a paper (`document-template-schema.ts`), so a company makes, changes
 * and takes off a label as it does any paper.
 */
import type { DocumentTemplateRevision } from './document-template-schema.js';
import { recordCodesOf } from './record-codes.js';

/** An older reader would refuse the sheet, or leave the code out unsaid. */
export const PAPER_CODE_SURFACE_READER = 291;
/** YEAR-SLIPS-1: an older reader would refuse the layout of a paper for the row
 * of a report, or show no button on the report. */
export const ROW_PAPER_SURFACE_READER = 322;

/** Width and height in millimetres, as the rolls are sold. */
export const LABEL_SIZES = Object.freeze({
  LABEL_50X25: [50, 25],
  LABEL_57X32: [57, 32],
  LABEL_62X29: [62, 29],
  LABEL_100X50: [100, 50],
  LABEL_100X150: [100, 150],
} as const);
export type LabelSize = keyof typeof LABEL_SIZES;
export const LABEL_SIZE_IDS = Object.keys(LABEL_SIZES) as [
  LabelSize,
  ...LabelSize[],
];
export const isLabelSize = (size: string): size is LabelSize =>
  Object.hasOwn(LABEL_SIZES, size);
/** "50 x 25 mm": what a person chooses it by. */
export const labelSizeWords = (size: LabelSize): string =>
  `${LABEL_SIZES[size].join(' x ')} mm`;

/** Labels of one press: more is refused in words, never cut. */
export const MAX_LABELS = 50;

type Paper = Pick<DocumentTemplateRevision, 'documentKind' | 'layout'>;
/** A label is stuck on a thing: it is made when it is asked for, never kept with
 * the record, sent, signed or shown to a customer. */
export const isLabel = ({
  documentKind,
}: Pick<Paper, 'documentKind'>): boolean => documentKind === 'label';
export const codeBlocksOf = ({ layout }: Pick<Paper, 'layout'>) =>
  layout.filter((block) => block.kind === 'code');
export const printsCodes = (paper: Paper): boolean =>
  isLabel(paper) || codeBlocksOf(paper).length > 0;

/** Why this paper cannot print a code or be a label, or null. */
export function paperCodeRefusal(
  definition: unknown,
  revision: DocumentTemplateRevision,
): string | null {
  const label = isLabel(revision);
  if (label !== isLabelSize(revision.format.pageSize))
    return label
      ? 'A label is printed on one of the label sizes. Choose one.'
      : 'Only a label is printed on a label size. Choose another page size, or make a label.';
  const codes = codeBlocksOf(revision);
  if (
    new Set(codes.map(({ draw }) => (draw === 'bars' ? draw : 'qr'))).size !==
    codes.length
  )
    return 'A paper prints its code once as a QR code and once as bars, at most.';
  if (!label && codes.some(({ draw }) => draw === 'link'))
    return 'Only a label has a QR code that a phone opens as an address. Print the plain QR code on this paper.';
  if (
    codes.length &&
    !recordCodesOf(definition).some(
      ({ entityId }) => entityId === revision.entityId,
    )
  )
    return `“${revision.label}” prints the code of its record, so its record type needs codes to scan. Turn those on, or take the code off this paper first.`;
  if (
    label &&
    revision.layout.some(
      ({ kind }) =>
        kind === 'table' || kind === 'linkedTable' || kind === 'worked',
    )
  )
    return 'A label has room for a heading, a text, a few fields and a code, and for no table.';
  return null;
}
