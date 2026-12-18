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
/**
 * SANDBOXED-LOGIC-2: control, line-separator and bidirectional-formatting
 * characters, which could make author text pose as a platform line in the
 * reviewer's view. Refused in every label; a description keeps only `\n`.
 */
export const LOGIC_BLOCK_UNSAFE_TEXT =
  /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
const portLabel = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (text) => !LOGIC_BLOCK_UNSAFE_TEXT.test(text),
    'A label is one line without control or text-direction characters',
  );
const scalarPort = z.strictObject({
  key: portKey,
  label: portLabel,
  type: z.enum(LOGIC_BLOCK_SCALAR_TYPES),
  /**
   * SANDBOXED-LOGIC-2 (owner ruling 1): an optional input receives `null`
   * when the field it reads is empty, instead of refusing the save. Only a
   * top-level input may be optional, and the block must carry an example
   * with that input `null`, so the reviewer sees what it gives for an empty
   * field.
   */
  optional: z.literal(true).optional(),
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

/** The canonical ID shape (schemas.ts imports this module, so it is restated). */
const recordId = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const decimals = z.int().min(0).max(18);

/**
 * SANDBOXED-LOGIC-2: where an approved block is used. On a save (create or
 * update) of a record of `entityId`, the platform reads each bound input from
 * the record as the save leaves it, runs the block, re-validates each value
 * against its field (type, scale, precision, length, choices) and the bounds
 * declared here, and only then stores it with the rest of the save:
 *
 * - `sets` with `when: 'always'` is a calculated field (a price input is one
 *   bound to a money or decimal field); `when: 'whenEmpty'` is a default,
 *   applied on create when the field was left empty;
 * - `guards` names a yes-or-no output; `false` refuses the save with its
 *   message (a condition).
 *
 * An integer bound with `decimals: n` is that many places: 12345 with
 * `decimals: 2` is 123.45. A block never writes: its values join the save's
 * own change and pass every check that change passes; posting reads only the
 * stored, validated value.
 */
export const LogicBlockUseSchema = z.strictObject({
  entityId: recordId,
  inputs: z
    .array(
      z.strictObject({
        port: portKey,
        fieldId: recordId,
        decimals: decimals.optional(),
      }),
    )
    .max(LOGIC_BLOCK_LIMITS.ports),
  sets: z
    .array(
      z.strictObject({
        port: portKey,
        fieldId: recordId,
        when: z.enum(['always', 'whenEmpty']),
        decimals: decimals.optional(),
        minimum: z.int().optional(),
        maximum: z.int().optional(),
      }),
    )
    .max(LOGIC_BLOCK_LIMITS.ports),
  guards: z.array(z.strictObject({ port: portKey, message: portLabel })).max(8),
});
export type LogicBlockUse = z.infer<typeof LogicBlockUseSchema>;

export const LogicBlockDefinitionSchema = z
  .strictObject({
    logicBlockId: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
    label: portLabel,
    /** What it calculates, in plain language, for the reviewer. */
    description: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .refine(
        (text) => !LOGIC_BLOCK_UNSAFE_TEXT.test(text.replaceAll('\n', '')),
        'A description holds no control or text-direction characters',
      ),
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
    /** SANDBOXED-LOGIC-2: where the platform uses it (see `LogicBlockUseSchema`). */
    uses: z.array(LogicBlockUseSchema).min(1).max(8).optional(),
    /**
     * SANDBOXED-LOGIC-2: the executable the platform compiled from `body` in
     * the sandbox at drafting. Whatever an author sends is replaced at
     * drafting; approval recompiles and refuses any difference; the serving
     * process runs only this and never compiles.
     */
    compiled: z
      .strictObject({
        executable: z
          .string()
          .min(1)
          .max(256 * 1024),
      })
      .optional(),
  })
  .superRefine((block, context) => {
    for (const [side, declared] of [
      ['inputs', block.inputs],
      ['outputs', block.outputs],
    ] as const)
      declared.forEach((port, index) => {
        const optionalColumn =
          port.type === 'rows' &&
          port.columns.some((column) => column.optional);
        if (
          (side === 'outputs' && port.type !== 'rows' && port.optional) ||
          optionalColumn
        )
          context.addIssue({
            code: 'custom',
            path: [side, index],
            message: 'Only an input read from a field can be optional',
          });
      });
    for (const port of block.inputs)
      if (
        port.type !== 'rows' &&
        port.optional &&
        !block.examples.some((example) => example.input[port.key] === null)
      )
        context.addIssue({
          code: 'custom',
          path: ['examples'],
          message: `${port.key} is optional, so an example must show what the calculation gives when it is empty (null)`,
        });
    (block.uses ?? []).forEach((use, index) => {
      const problem = logicBlockUseProblem(block, use);
      if (problem)
        context.addIssue({
          code: 'custom',
          path: ['uses', index],
          message: problem,
        });
    });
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
      // SANDBOXED-LOGIC-2: an optional input is null when its field is empty.
      if (port.optional && entry === null) continue;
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

/**
 * SANDBOXED-LOGIC-2: null when `use` binds every input port to a field, each
 * set to a scalar output and each guard to a yes-or-no output; the reason
 * otherwise. A bound field is named once on each side.
 */
export function logicBlockUseProblem(
  block: {
    readonly inputs: readonly LogicBlockPort[];
    readonly outputs: readonly LogicBlockPort[];
  },
  use: LogicBlockUse,
): string | null {
  const bound = new Set(use.inputs.map(({ port }) => port));
  if (bound.size !== use.inputs.length) return 'an input is bound twice';
  for (const port of block.inputs) {
    if (port.type === 'rows')
      return `${port.key} is a list; a list input cannot be read from a record yet`;
    if (!bound.has(port.key)) return `${port.key} is not read from a field`;
  }
  for (const { port } of use.inputs)
    if (!block.inputs.some(({ key }) => key === port))
      return `${port} is not an input`;
  const targets = new Set(use.sets.map(({ fieldId }) => fieldId));
  if (targets.size !== use.sets.length) return 'a field is set twice';
  for (const set of use.sets) {
    const output = block.outputs.find(({ key }) => key === set.port);
    if (!output || output.type === 'rows')
      return `${set.port} is not a single output`;
    if (
      (set.decimals !== undefined ||
        set.minimum !== undefined ||
        set.maximum !== undefined) &&
      output.type !== 'integer'
    )
      return `${set.port} is not a whole number, so it has no places or bounds`;
    if (
      set.minimum !== undefined &&
      set.maximum !== undefined &&
      set.minimum > set.maximum
    )
      return `${set.port} has a minimum above its maximum`;
  }
  for (const input of use.inputs) {
    const port = block.inputs.find(({ key }) => key === input.port);
    if (input.decimals !== undefined && port?.type !== 'integer')
      return `${input.port} is not a whole number, so it has no places`;
  }
  for (const guard of use.guards)
    if (block.outputs.find(({ key }) => key === guard.port)?.type !== 'boolean')
      return `${guard.port} is not a yes-or-no output`;
  if (!use.sets.length && !use.guards.length)
    return 'a use sets a field or guards the save';
  return null;
}
