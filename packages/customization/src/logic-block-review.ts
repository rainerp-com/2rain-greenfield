import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  isCompanyRule,
  type LogicBlockDefinition,
  type LogicBlockOutputPort,
} from '../../canonical-model/src/logic-block.js';

/**
 * SANDBOXED-LOGIC-1: what a reviewer reads about a logic block in the change
 * they approve -- its plain-language description, inputs, outputs, every
 * example and the exact code -- and the one sentence on its authority.
 */
const TYPE_WORDS = Object.freeze({
  integer: 'whole number',
  text: 'text',
  boolean: 'yes or no',
  date: 'date',
  rows: 'list',
  picture: 'picture',
});

function port(entry: LogicBlockOutputPort): string {
  const columns =
    entry.type === 'rows' ? ` of ${entry.columns.map(port).join(', ')}` : '';
  // SANDBOXED-LOGIC-2 (owner ruling 1): an optional input is null when its
  // field is empty; its null example below shows what the block gives then.
  const optional =
    'optional' in entry && entry.optional ? ', optional: empty is null' : '';
  return `${visible(entry.label)} (${entry.key}, ${TYPE_WORDS[entry.type]}${columns}${optional})`;
}

/**
 * SANDBOXED-LOGIC-2: author text is shown so it cannot pose as a platform
 * line: every description and code line carries a quote prefix, and any
 * control or text-direction character is shown as its code point.
 */
export function visible(text: string): string {
  return text.replace(
    /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu,
    (character) =>
      `\\u{${character.codePointAt(0)!.toString(16).toUpperCase()}}`,
  );
}

function values(record: Readonly<Record<string, unknown>>): string {
  return Object.entries(record)
    .map(([key, value]) => `${key} ${visible(canonicalize(value))}`)
    .join(', ');
}

/**
 * SANDBOXED-LOGIC-2 (review S2): the reviewer reads a field or record type by
 * its label, with its ID after it, never by the raw ID alone.
 */
export type LogicBlockLabels = (id: string) => string | undefined;

function named(id: string, labels: LogicBlockLabels): string {
  const label = labels(id);
  return label ? `${visible(label)} (${id})` : id;
}

export function logicBlockSummary(
  block: LogicBlockDefinition,
  labels: LogicBlockLabels = () => undefined,
): string[] {
  return [
    ...describedLines(block),
    `Reads only: ${block.inputs.map(port).join('; ')}.`,
    `Returns: ${block.outputs.map(port).join('; ')}.`,
    ...(block.uses ?? []).flatMap((use) => [
      `Used whenever a ${named(use.entityId, labels)} record is written (created, edited, moved with values, or given lines):`,
      ...use.inputs.map(
        (input) =>
          `  reads ${input.port} from ${input.link ? 'whether this link is filled in, ' : ''}${named(input.fieldId, labels)}${input.decimals ? ` (${String(input.decimals)} decimal places)` : ''};`,
      ),
      ...use.sets.map(
        (set) =>
          `  sets ${named(set.fieldId, labels)} from ${set.port} ${set.when === 'always' ? 'on every save' : 'when it is left empty on create'}${set.decimals ? ` (${String(set.decimals)} decimal places)` : ''}${set.minimum !== undefined ? `, at least ${String(set.minimum)}` : ''}${set.maximum !== undefined ? `, at most ${String(set.maximum)}` : ''};`,
      ),
      ...use.guards.map(
        (guard) =>
          `  refuses the save unless ${guard.port} is yes, saying “${visible(guard.message)}”;`,
      ),
      '  each value is checked against its field before it is saved, with the rest of the save, and the platform recalculates its own formulas that read it;',
      `  ${named(use.entityId, labels)} records already stored keep their values until each is next written.`,
    ]),
    'It cannot read other records, post, approve or call anything; it only returns these values, and every example must pass again at approval.',
    ...block.examples.map(
      (example) =>
        `Example “${visible(example.label)}”: ${values(example.input)} gives ${values(example.output)}.`,
    ),
    ...codeLines(block),
  ];
}

export const describedLines = (block: LogicBlockDefinition): string[] => [
  'Described by its author as:',
  ...block.description.split('\n').map((line) => `  > ${visible(line)}`),
];
export const codeLines = (block: LogicBlockDefinition): string[] => [
  'Code:',
  ...block.body.split('\n').map((line) => `  | ${visible(line)}`),
];

/** The calculations alone; a company rule is `companyRuleReviewLines`' to say. */
export function logicBlockReviewLines(
  fromBlocks: readonly LogicBlockDefinition[] | undefined,
  toBlocks: readonly LogicBlockDefinition[] | undefined,
  labels: LogicBlockLabels = () => undefined,
): string[] {
  const calculation = (block: LogicBlockDefinition) => !isCompanyRule(block);
  const from = fromBlocks?.filter(calculation);
  const to = toBlocks?.filter(calculation);
  const lines: string[] = [];
  for (const block of to ?? []) {
    const previous = from?.find(
      ({ logicBlockId }) => logicBlockId === block.logicBlockId,
    );
    if (previous && canonicalize(previous) === canonicalize(block)) continue;
    lines.push(
      `${previous ? 'Updates' : 'Adds'} calculation “${visible(block.label)}” (${block.logicBlockId}).`,
      ...logicBlockSummary(block, labels),
    );
  }
  for (const block of from ?? [])
    if (!to?.some(({ logicBlockId }) => logicBlockId === block.logicBlockId))
      lines.push(
        `Removes calculation “${visible(block.label)}” (${block.logicBlockId}).`,
      );
  return lines;
}
