import { z } from 'zod';

/**
 * SANDBOXED-LOGIC-1: a logic block is a pure function an owner (or the AI
 * drafter, through the same Customize change) writes in TypeScript for an
 * unusual calculation: declared typed inputs in, declared typed outputs out,
 * with its own examples. It holds no authority: it cannot read, write, post,
 * approve or call anything; the platform decides what to do with the values.
 *
 * Values are exact and canonical: integers are safe integers (money in minor
 * units, durations in whole units), dates are `YYYY-MM-DD` text, and a `rows`
 * port is a bounded list of records of scalar columns (related records the
 * caller can already read, or proposed lines). There are no floating values.
 */
export const LOGIC_BLOCK_SCALAR_TYPES = Object.freeze([
  'integer',
  'text',
  'boolean',
  'date',
] as const);
export type LogicBlockScalarType = (typeof LOGIC_BLOCK_SCALAR_TYPES)[number];

export const LOGIC_BLOCK_LIMITS = Object.freeze({
  bodyBytes: 16 * 1024,
  ports: 24,
  columns: 16,
  rows: 200,
  textLength: 1000,
  examples: 16,
});

const portKey = z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/u);
const portLabel = z.string().trim().min(1).max(80);
const scalarPort = z.strictObject({
  key: portKey,
  label: portLabel,
  type: z.enum(LOGIC_BLOCK_SCALAR_TYPES),
});
const rowsPort = z.strictObject({
  key: portKey,
  label: portLabel,
  type: z.literal('rows'),
  columns: z
    .array(scalarPort)
    .min(1)
    .max(LOGIC_BLOCK_LIMITS.columns)
    .refine(uniqueKeys, 'Column keys must be unique'),
});
export const LogicBlockPortSchema = z.union([scalarPort, rowsPort]);
export type LogicBlockPort = z.infer<typeof LogicBlockPortSchema>;

const ports = z
  .array(LogicBlockPortSchema)
  .min(1)
  .max(LOGIC_BLOCK_LIMITS.ports)
  .refine(uniqueKeys, 'Port keys must be unique');

const values = z.record(z.string(), z.json());
export const LogicBlockExampleSchema = z.strictObject({
  label: portLabel,
  input: values,
  output: values,
});
export type LogicBlockExample = z.infer<typeof LogicBlockExampleSchema>;

export const LogicBlockDefinitionSchema = z
  .strictObject({
    logicBlockId: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
    label: portLabel,
    /** What it calculates, in plain language, for the reviewer. */
    description: z.string().trim().min(1).max(2000),
    inputs: ports,
    outputs: ports,
    /** The statements inside `function compute(input: Input): Output { ... }`. */
    body: z
      .string()
      .min(1)
      .refine(
        (body) => Buffer.byteLength(body) <= LOGIC_BLOCK_LIMITS.bodyBytes,
        `The body is at most ${String(LOGIC_BLOCK_LIMITS.bodyBytes)} bytes`,
      ),
    examples: z
      .array(LogicBlockExampleSchema)
      .min(1)
      .max(LOGIC_BLOCK_LIMITS.examples),
  })
  .superRefine((block, context) => {
    block.examples.forEach((example, index) => {
      for (const [side, declared] of [
        ['input', block.inputs],
        ['output', block.outputs],
      ] as const) {
        const problem = logicBlockValuesProblem(declared, example[side]);
        if (problem)
          context.addIssue({
            code: 'custom',
            path: ['examples', index, side],
            message: problem,
          });
      }
    });
  });
export type LogicBlockDefinition = z.infer<typeof LogicBlockDefinitionSchema>;

export const LogicBlocksSchema = z
  .array(LogicBlockDefinitionSchema)
  .min(1)
  .max(32)
  .refine(
    (blocks) =>
      new Set(blocks.map(({ logicBlockId }) => logicBlockId)).size ===
      blocks.length,
    'Logic block IDs must be unique',
  )
  .optional();

function uniqueKeys(entries: readonly { key: string }[]): boolean {
  return new Set(entries.map(({ key }) => key)).size === entries.length;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

function scalarProblem(
  type: LogicBlockScalarType,
  value: unknown,
): string | null {
  switch (type) {
    case 'integer':
      return typeof value === 'number' &&
        Number.isSafeInteger(value) &&
        !Object.is(value, -0)
        ? null
        : 'is not a whole number';
    case 'boolean':
      return typeof value === 'boolean' ? null : 'is not true or false';
    case 'text':
      return typeof value === 'string' &&
        value.length <= LOGIC_BLOCK_LIMITS.textLength &&
        value.isWellFormed()
        ? null
        : 'is not text';
    case 'date': {
      const match = typeof value === 'string' ? DATE.exec(value) : null;
      if (!match) return 'is not a date';
      const [, year, month, day] = match.map(Number) as [
        number,
        number,
        number,
        number,
      ];
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
        ? null
        : 'is not a date';
    }
  }
}

function own(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  );
}

/**
 * Null when `value` holds exactly the declared ports, each of its type; the
 * reason otherwise. The same check admits example values, the caller's
 * projected input and the block's returned output.
 */
export function logicBlockValuesProblem(
  declared: readonly LogicBlockPort[],
  value: unknown,
): string | null {
  if (!own(value)) return 'values must be an object';
  const keys = new Set(declared.map(({ key }) => key));
  for (const key of Object.keys(value))
    if (!keys.has(key)) return `${key} is not declared`;
  for (const port of declared) {
    if (!Object.hasOwn(value, port.key)) return `${port.key} is missing`;
    const entry = value[port.key];
    if (port.type !== 'rows') {
      const problem = scalarProblem(port.type, entry);
      if (problem) return `${port.key} ${problem}`;
      continue;
    }
    if (!Array.isArray(entry) || entry.length > LOGIC_BLOCK_LIMITS.rows)
      return `${port.key} is not a list of at most ${String(LOGIC_BLOCK_LIMITS.rows)} rows`;
    for (const [index, row] of entry.entries()) {
      const problem = logicBlockValuesProblem(port.columns, row);
      if (problem) return `${port.key}[${String(index)}]: ${problem}`;
    }
  }
  return null;
}

/**
 * The declared input ports only, copied from what the caller can already
 * read. A field the block did not declare never reaches it; a declared field
 * the caller does not hold is a refusal, never a guess.
 */
export function projectLogicBlockInput(
  declared: readonly LogicBlockPort[],
  readable: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const projected: Record<string, unknown> = {};
  for (const port of declared) {
    if (!Object.hasOwn(readable, port.key)) continue;
    const entry = readable[port.key];
    projected[port.key] =
      port.type === 'rows' && Array.isArray(entry)
        ? entry.map((row: unknown) =>
            own(row) ? projectLogicBlockInput(port.columns, row) : row,
          )
        : entry;
  }
  return projected;
}
