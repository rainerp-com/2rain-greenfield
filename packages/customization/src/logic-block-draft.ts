import {
  AuthoredLogicBlockSchema,
  CalculationDefinitionSchema,
  QueryDefinitionSchema,
  LOGIC_BLOCK_SCALAR_TYPES,
  type LogicBlockDefinition,
  type LogicBlockOutputPort,
  type LogicBlockPort,
} from '../../canonical-model/src/logic-block.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  codeRingProblem,
  proposedRing,
  type ProposedField,
} from '../../canonical-model/src/code-ring.js';

/**
 * SANDBOXED-LOGIC-1: the Customize form for a calculation, as plain text the
 * owner can read and edit, converted to and from the one `saveLogicBlock`
 * member the AI drafter also emits. Ports are one per line,
 * `key | type | Label` (`type?` for an optional input, null when empty), with a list's columns indented under it; examples are
 * one per line, `Label | {inputs} | {expected outputs}`.
 */
export interface LogicBlockForm {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly inputs: string;
  readonly outputs: string;
  readonly body: string;
  readonly examples: string;
  /**
   * SANDBOXED-LOGIC-2: where the platform uses it, as JSON (empty: nowhere
   * yet). Each use names the record type, which field each input reads, the
   * fields it sets (always, or only when left empty) and its yes-or-no
   * guards.
   */
  readonly uses: string;
  /** CODE-SCREEN-1: the saved view it draws, as JSON (empty: it calculates). */
  readonly draws: string;
  /**
   * CODE-READ-1: what a query looks up, asks and gives, as JSON (empty: it is a
   * calculation). The shape is `LooksUpSchema`.
   */
  readonly looksUp: string;
  /** RING-1: what it states about itself, as JSON (empty: it states nothing).
   * The shape is `CodeRingSchema`. */
  readonly ring: string;
}

function portLines(
  ports: readonly LogicBlockOutputPort[],
  indent = '',
): string[] {
  return ports.flatMap((port) => [
    `${indent}${port.key} | ${port.type}${'optional' in port && port.optional ? '?' : ''} | ${port.label}`,
    ...(port.type === 'rows' ? portLines(port.columns, '  ') : []),
  ]);
}

export function logicBlockForm(block: LogicBlockDefinition): LogicBlockForm {
  return {
    id: block.logicBlockId,
    label: block.label,
    description: block.description,
    inputs: portLines(block.inputs).join('\n'),
    outputs: portLines(block.outputs).join('\n'),
    body: block.body,
    examples: block.examples
      .map(
        ({ label, input, output }) =>
          `${label} | ${canonicalize(input)} | ${canonicalize(output)}`,
      )
      .join('\n'),
    uses: block.uses ? JSON.stringify(block.uses, null, 2) : '',
    draws: block.draws ? JSON.stringify(block.draws, null, 2) : '',
    looksUp: block.looksUp ? JSON.stringify(block.looksUp, null, 2) : '',
    ring: block.ring ? JSON.stringify(block.ring, null, 2) : '',
  };
}

function parsePorts(text: string, side: string): LogicBlockPort[] {
  const ports: LogicBlockPort[] = [];
  for (const [index, raw] of text.split(/\r?\n/u).entries()) {
    if (!raw.trim()) continue;
    const parts = raw.split('|').map((part) => part.trim());
    const [key, written, label] = parts;
    // SANDBOXED-LOGIC-2 (owner ruling 1): `integer?` is an optional input,
    // null when its field is empty.
    const optional = written?.endsWith('?') ?? false;
    const type = optional ? written!.slice(0, -1) : written;
    if (parts.length !== 3 || !key || !type || !label)
      throw new Error(
        `${side} line ${String(index + 1)}: write key | type | Label.`,
      );
    const column = /^\s/u.test(raw);
    if (column) {
      const parent = ports.at(-1);
      if (parent?.type !== 'rows' || type === 'rows')
        throw new Error(
          `${side} line ${String(index + 1)}: an indented column belongs under a rows line.`,
        );
      (parent.columns as LogicBlockPort[]).push({
        key,
        label,
        type: type as never,
        ...(optional ? { optional: true as const } : {}),
      });
    } else if (type === 'rows') {
      ports.push({ key, label, type: 'rows', columns: [] });
    } else if (type === 'picture' && side === 'Outputs') {
      ports.push({ key, label, type } as never);
    } else if ((LOGIC_BLOCK_SCALAR_TYPES as readonly string[]).includes(type)) {
      ports.push({
        key,
        label,
        type: type as never,
        ...(optional ? { optional: true as const } : {}),
      });
    } else {
      throw new Error(
        `${side} line ${String(index + 1)}: the type is one of ${LOGIC_BLOCK_SCALAR_TYPES.join(', ')} or rows.`,
      );
    }
  }
  return ports;
}

function parseExamples(text: string) {
  return text
    .split(/\r?\n/u)
    .filter((line) => line.trim())
    .map((line, index) => {
      const bar = line.indexOf('|');
      const label = line.slice(0, bar).trim();
      const rest = line.slice(bar + 1);
      for (
        let at = rest.indexOf('|');
        at >= 0;
        at = rest.indexOf('|', at + 1)
      ) {
        try {
          const input: unknown = JSON.parse(rest.slice(0, at));
          const output: unknown = JSON.parse(rest.slice(at + 1));
          if (bar > 0) return { label, input, output };
        } catch {
          // Try the next bar: a text value may contain one.
        }
      }
      throw new Error(
        `Example ${String(index + 1)}: write Label | {inputs} | {expected outputs}.`,
      );
    });
}

function parseJson(text: string, name: string, problem: string) {
  if (!text.trim()) return {};
  try {
    return { [name]: JSON.parse(text) as unknown };
  } catch {
    throw new Error(problem);
  }
}

/** The member, or a sentence the form shows the owner. */
export function logicBlockFromForm(
  form: Readonly<Partial<Record<keyof LogicBlockForm, string>>>,
):
  | { readonly kind: 'saveLogicBlock'; readonly block: LogicBlockDefinition }
  | string {
  try {
    const lookUp = parseJson(
      form.looksUp ?? '',
      'looksUp',
      'What it looks up: write one JSON object.',
    );
    const view = parseJson(
      form.draws ?? '',
      'draws',
      'The view it draws: write it as JSON.',
    );
    const parsed = (
      'looksUp' in lookUp
        ? QueryDefinitionSchema
        : 'draws' in view
          ? AuthoredLogicBlockSchema
          : CalculationDefinitionSchema
    ).safeParse({
      logicBlockId: (form.id ?? '').trim(),
      label: form.label ?? '',
      description: form.description ?? '',
      inputs: parsePorts(form.inputs ?? '', 'Inputs'),
      outputs: parsePorts(form.outputs ?? '', 'Outputs'),
      body: form.body ?? '',
      examples: parseExamples(form.examples ?? ''),
      ...parseJson(
        form.uses ?? '',
        'uses',
        'Where it is used: write a JSON list of uses.',
      ),
      ...view,
      ...lookUp,
      ...parseJson(
        form.ring ?? '',
        'ring',
        'What it states: write one JSON object, or press “Propose what it states”.',
      ),
    });
    if (!parsed.success)
      return parsed.error.issues
        .slice(0, 3)
        .map(
          (issue) =>
            `${issue.path.join(' ') || 'The calculation'}: ${issue.message}`,
        )
        .join(' ');
    return { kind: 'saveLogicBlock', block: parsed.data };
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The numbers, texts and days at which a program is asked what it gives: the
 * ends of a box and what stands beside nothing. */
const ASKED = {
  integer: [0, 1, -1, 999_999_999],
  text: ['', 'a', 'Zz 9', 'x'.repeat(200)],
  boolean: [true, false],
  date: ['2024-02-29', '2000-01-01', '2099-12-31', '2026-07-01'],
} as const;

/**
 * RING-1: the same program with other questions: its own examples first, then
 * inputs drawn at the ends of each box. What it is said to give does not matter;
 * only what it does give is read.
 */
export function questionedBlock(
  block: LogicBlockDefinition,
): LogicBlockDefinition {
  const [first] = block.examples;
  const drawn = [0, 1, 2, 3].flatMap((at) => {
    const input = Object.fromEntries(
      block.inputs.flatMap((port) =>
        port.type === 'rows'
          ? []
          : [[port.key, ASKED[port.type][at % ASKED[port.type].length]!]],
      ),
    );
    return Object.keys(input).length === block.inputs.length
      ? [{ label: `Drawn ${String(at + 1)}`, input, output: first!.output }]
      : [];
  });
  const questions = {
    ...block,
    examples: [...block.examples.slice(0, 16 - drawn.length), ...drawn],
  };
  // Only the proposal asks synthetic questions. Let it see what came back
  // even where an existing statement would reject that answer.
  delete questions.ring;
  return questions;
}

/**
 * RING-1: what a program that states nothing could state, as the text of its
 * form, beside what its runs gave: a proposal that a person reads and saves. Or
 * the sentence why there is none.
 */
export function statedProposal(
  block: LogicBlockDefinition,
  fields: readonly ProposedField[],
  runs: readonly Readonly<Record<string, unknown>>[],
): { readonly ring: string; readonly gave: string } | string {
  const ring = proposedRing(block, fields, runs);
  const problem = codeRingProblem(block, ring);
  if (problem) return problem;
  const gave = block.outputs
    .flatMap(({ key, label, type }) => {
      if (type === 'rows' || type === 'picture') return [];
      const seen = [...new Set(runs.map((run) => JSON.stringify(run[key])))];
      return seen.length
        ? [
            `${label}: ${seen.slice(0, 8).join(', ')}${seen.length > 8 ? ', …' : ''}`,
          ]
        : [];
    })
    .join('; ');
  return { ring: JSON.stringify(ring, null, 2), gave };
}
