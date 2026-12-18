import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import type {
  LogicBlockDefinition,
  LogicBlockPort,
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
});

function port(entry: LogicBlockPort): string {
  const columns =
    entry.type === 'rows' ? ` of ${entry.columns.map(port).join(', ')}` : '';
  return `${entry.label} (${entry.key}, ${TYPE_WORDS[entry.type]}${columns})`;
}

function values(record: Readonly<Record<string, unknown>>): string {
  return Object.entries(record)
    .map(([key, value]) => `${key} ${canonicalize(value)}`)
    .join(', ');
}

export function logicBlockSummary(block: LogicBlockDefinition): string[] {
  return [
    `${block.description}`,
    `Reads only: ${block.inputs.map(port).join('; ')}.`,
    `Returns: ${block.outputs.map(port).join('; ')}.`,
    'It cannot read other records, post, approve or call anything; it only returns these values, and every example must pass again at approval.',
    ...block.examples.map(
      (example) =>
        `Example “${example.label}”: ${values(example.input)} gives ${values(example.output)}.`,
    ),
    'Code:',
    ...block.body.split('\n').map((line) => `  | ${line}`),
  ];
}

export function logicBlockReviewLines(
  from: readonly LogicBlockDefinition[] | undefined,
  to: readonly LogicBlockDefinition[] | undefined,
): string[] {
  const lines: string[] = [];
  for (const block of to ?? []) {
    const previous = from?.find(
      ({ logicBlockId }) => logicBlockId === block.logicBlockId,
    );
    if (previous && canonicalize(previous) === canonicalize(block)) continue;
    lines.push(
      `${previous ? 'Updates' : 'Adds'} calculation “${block.label}” (${block.logicBlockId}).`,
      ...logicBlockSummary(block),
    );
  }
  for (const block of from ?? [])
    if (!to?.some(({ logicBlockId }) => logicBlockId === block.logicBlockId))
      lines.push(
        `Removes calculation “${block.label}” (${block.logicBlockId}).`,
      );
  return lines;
}
