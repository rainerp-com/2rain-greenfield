import { z } from 'zod';

import { canonicalize } from './canonicalize.js';
import { CodeRingSchema, codeRingProblem } from './code-ring.js';
import {
  CLOSES_A_QUOTATION,
  LooksUpSchema,
  looksUpProblem,
  RECORD_ID,
} from './company-code.js';
import { LinkedStepDefinition } from './linked-step.js';
import {
  pictureExpectationProblem,
  pictureMeets,
  pictureProblem,
  pictureShows,
  type Picture,
  type PictureExpectation,
} from './picture.js';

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
});
/**
 * SANDBOXED-LOGIC-2 (owner ruling 1): an optional input receives `null` when
 * the field it reads is empty, instead of refusing the save. Only a top-level
 * input may be optional (an output or a list column refuses the key), and
 * the block must carry an example with that input `null`, so the reviewer
 * sees what it gives for an empty field.
 */
const inputScalarPort = scalarPort.extend({
  optional: z.literal(true).optional(),
});
const rowsPortOf = <Column extends typeof scalarPort>(column: Column) =>
  z.strictObject({
    key: portKey,
    label: portLabel,
    type: z.literal('rows'),
    columns: z
      .array(column)
      .min(1)
      .max(LOGIC_BLOCK_LIMITS.columns)
      .refine(uniqueKeys, 'Column keys must be unique'),
  });
/** CODE-READ-1: a column may be empty only in a program that looks up
 * (`looksUpProblem`): a stored record has empty fields. */
const rowsPort = rowsPortOf(inputScalarPort);
export const LogicBlockPortSchema = z.union([inputScalarPort, rowsPort]);
/** CODE-SCREEN-1: the one output of a program that draws (`picture.ts`). */
const picturePort = z.strictObject({
  key: portKey,
  label: portLabel,
  type: z.literal('picture'),
});
export type LogicBlockOutputPort = LogicBlockPort | z.infer<typeof picturePort>;
export type LogicBlockPort = z.infer<typeof LogicBlockPortSchema>;

const portList = <T extends z.ZodType<{ key: string }>>(port: T) =>
  z
    .array(port)
    .min(1)
    .max(LOGIC_BLOCK_LIMITS.ports)
    .refine(uniqueKeys, 'Port keys must be unique');
const inputPorts = portList(LogicBlockPortSchema);
const outputPorts = portList(z.union([scalarPort, rowsPort, picturePort]));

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
const CalculationUseSchema = z.strictObject({
  entityId: recordId,
  inputs: z
    .array(
      z.strictObject({
        port: portKey,
        fieldId: recordId,
        decimals: decimals.optional(),
        /** FACTS-OF-DATES-1: `fieldId` names a link of the record, and the
         * input is yes while it is filled in; never what it leads to. */
        link: z.literal('filled').optional(),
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

/** COMPANY-RULES-1: steps of one action, its own and all rules' together. */
export const COMPANY_RULE_STEP_LIMIT = 4;

/**
 * COMPANY-RULES-1: a use that proposes instead of calculating. When a person
 * presses the action `transitionId` of a record of the use's type, the rule
 * answers yes or no to each step bound here, and nothing else: the operation,
 * the link and the order are fixed by the approved design, and the record and
 * its input come from the stored records. It sets no field and guards no save,
 * and it never runs on a save. `position` orders two rules of one action.
 */
export const CompanyRuleBinding = z.strictObject({
  transitionId: recordId,
  position: z.int().min(1).max(32),
  steps: z
    .array(
      z.strictObject({
        port: portKey,
        step: LinkedStepDefinition.extend({ schemaVersion: z.literal('v6') }),
      }),
    )
    .min(1)
    .max(COMPANY_RULE_STEP_LIMIT),
});
export const LogicBlockUseSchema = CalculationUseSchema.extend({
  proposes: CompanyRuleBinding.optional(),
});
export type LogicBlockUse = z.infer<typeof LogicBlockUseSchema>;

/** How tall a drawing's frame stands, in pixels, on a phone and wider. */
export const DRAWING_HEIGHTS = Object.freeze({
  small: 240,
  medium: 480,
  large: 800,
  long: 1600,
  veryLong: 3200,
} as const);
export type DrawingHeight = keyof typeof DRAWING_HEIGHTS;
const drawingHeight = z.enum(
  Object.keys(DRAWING_HEIGHTS) as [DrawingHeight, ...DrawingHeight[]],
);

/**
 * CODE-SCREEN-1: the saved view this program draws, beside its table: one way
 * of saying which rows a program is handed (`company-code.ts`, `handed`). The
 * platform reads the view's rows as the person looking, in the list's own one
 * statement, with its own filters and rights, closes the reading, runs the
 * program and writes its picture itself. It is one more way to look at rows:
 * it sets, proposes and saves nothing.
 */
export const LogicBlockDrawsSchema = z.strictObject({
  surfaceId: recordId,
  /** Absent: all rows of a list that has no saved views. */
  viewId: recordId.optional(),
  /** The list input that gets the rows; its column `record` is a row's ID. */
  rows: portKey,
  columns: z
    .array(
      z.strictObject({
        port: portKey,
        columnId: recordId,
        decimals: decimals.optional(),
        /**
         * The yes-or-no column that says this value is kept from the person
         * looking, in this row. Without one the drawing cannot do without the
         * value: whoever may not see it is shown the table.
         */
        hidden: portKey.optional(),
      }),
    )
    .min(1)
    .max(LOGIC_BLOCK_LIMITS.columns - 1),
  /** The day input that gets the company's own day. */
  today: portKey.optional(),
  height: z.strictObject({ narrow: drawingHeight, wide: drawingHeight }),
});
export type LogicBlockDraws = z.infer<typeof LogicBlockDrawsSchema>;
/** The column of the rows that holds a record's ID, for a link to it. */
export const DRAWN_RECORD_COLUMN = 'record';

/** CODE-READ-1: what a company's own query reads, asks and gives. */
const EVERY_PART = {
  inputs: inputPorts,
  outputs: outputPorts,
  /** CODE-SCREEN-1: the saved view it draws; then it has no `uses`. */
  draws: LogicBlockDrawsSchema.optional(),
  looksUp: LooksUpSchema.optional(),
  /** RING-1: what it states about itself (`code-ring.ts`). Absent: what it may
   * do is not known, and it runs as it always did. */
  ring: CodeRingSchema.optional(),
};
/** The lists of a calculation alone, as the assistant knows them. */
const plainRowsPort = rowsPortOf(scalarPort);
const CALCULATION_PARTS = {
  inputs: portList(z.union([inputScalarPort, plainRowsPort])),
  outputs: portList(z.union([scalarPort, plainRowsPort])),
  ring: CodeRingSchema.optional(),
};

const blockSchema = (
  use: typeof LogicBlockUseSchema,
  parts: typeof EVERY_PART = EVERY_PART,
) =>
  z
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
      ...parts,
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
      uses: z.array(use).min(1).max(8).optional(),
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
      const rule = companyRuleShapeProblem(block);
      if (rule)
        context.addIssue({ code: 'custom', path: ['uses'], message: rule });
      const drawing = drawingShapeProblem(block);
      if (drawing)
        context.addIssue({
          code: 'custom',
          path: ['draws'],
          message: drawing,
        });
      // A drawing's rows have columns that may be empty, too.
      const lookUp = block.draws ? null : looksUpProblem(block);
      if (lookUp)
        context.addIssue({
          code: 'custom',
          path: ['looksUp'],
          message: lookUp,
        });
      const ring = block.ring && codeRingProblem(block, block.ring);
      if (ring)
        context.addIssue({ code: 'custom', path: ['ring'], message: ring });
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
        for (const side of ['input', 'output'] as const) {
          const problem =
            side === 'input'
              ? logicBlockValuesProblem(block.inputs, example.input)
              : valuesProblem(
                  block.outputs,
                  example.output,
                  pictureExpectationProblem,
                );
          if (problem)
            context.addIssue({
              code: 'custom',
              path: ['examples', index, side],
              message: problem,
            });
        }
      });
    });
export const LogicBlockDefinitionSchema = blockSchema(LogicBlockUseSchema);
/**
 * COMPANY-RULES-1: a calculation alone, as the Customize form and the assistant
 * write one. Neither knows a company rule: `proposes` is refused there as any
 * unknown key, and the assistant's schema does not name it.
 */
export const CalculationDefinitionSchema = blockSchema(
  CalculationUseSchema as unknown as typeof LogicBlockUseSchema,
  // CODE-READ-1: nor does it know a query until its form is there (slice 4).
  CALCULATION_PARTS as unknown as typeof EVERY_PART,
);
/**
 * CODE-READ-1: a company's own query, as its form and the assistant write one:
 * what a calculation is, and what it looks up. A company rule is refused.
 */
export const QueryDefinitionSchema = blockSchema(
  CalculationUseSchema as unknown as typeof LogicBlockUseSchema,
).refine(({ looksUp }) => looksUp !== undefined, 'Say what it looks up.');
/** What a person or the assistant writes: a calculation, a query or a drawing
 * of a view, never a rule. */
export const AuthoredLogicBlockSchema = blockSchema(
  CalculationUseSchema as unknown as typeof LogicBlockUseSchema,
);
export type LogicBlockDefinition = z.infer<typeof LogicBlockDefinitionSchema>;

/** COMPANY-RULES-1: whether a block is a company rule, not a calculation. */
export const isCompanyRule = (block: {
  readonly uses?: readonly LogicBlockUse[] | undefined;
}): boolean => !!block.uses?.some((use) => use.proposes !== undefined);

/** CODE-SCREEN-1: whether a block draws a view, and calculates nothing. */
export const isDrawing = (block: {
  readonly draws?: LogicBlockDraws | undefined;
}): boolean => block.draws !== undefined;

/** Why a block is not a drawing as a whole, or has a part only one may have. */
function drawingShapeProblem(block: {
  readonly label: string;
  readonly inputs: readonly LogicBlockPort[];
  readonly outputs: readonly LogicBlockOutputPort[];
  readonly uses?: readonly LogicBlockUse[] | undefined;
  readonly draws?: LogicBlockDraws | undefined;
  readonly looksUp?: unknown;
}): string | null {
  const { draws } = block;
  if (!draws)
    return block.outputs.some(({ type }) => type === 'picture')
      ? 'a picture is drawn for a saved view: say which one it draws'
      : null;
  if (block.uses) return 'a block either calculates or draws, never both';
  if (block.looksUp)
    return 'a drawing is handed the rows of its view; it looks nothing up';
  // Its name stands between words of ours, and may not end them.
  if (CLOSES_A_QUOTATION.test(block.label))
    return 'the name of a drawing has no quotation mark and one line';
  if (RECORD_ID.test(JSON.stringify(block)))
    return 'the ID of a record stands in it; the examples are invented, and a record comes with its row';
  if (block.outputs.length !== 1 || block.outputs[0]!.type !== 'picture')
    return 'a drawing gives back one picture and nothing else';
  const input = (key: string | undefined) =>
    block.inputs.find((port) => port.key === key);
  const rows = input(draws.rows);
  if (rows?.type !== 'rows') return `${draws.rows} is not a list input`;
  const record = rows.columns.find(({ key }) => key === DRAWN_RECORD_COLUMN);
  if (record?.type !== 'text' || record.optional)
    return `${draws.rows} needs the column ${DRAWN_RECORD_COLUMN}, a text: the record a row stands for`;
  const filled = draws.columns.flatMap(({ port, hidden }) =>
    hidden === undefined ? [port] : [port, hidden],
  );
  if (new Set(filled).size !== filled.length) return 'a column is filled twice';
  const column = (key: string) =>
    key === DRAWN_RECORD_COLUMN
      ? undefined
      : rows.columns.find((one) => one.key === key);
  for (const { port, decimals: places, hidden } of draws.columns) {
    const declared = column(port);
    if (!declared) return `${port} is not a column of ${draws.rows} to fill`;
    if (!declared.optional)
      return `${port} may be empty in a record: write it as optional`;
    if (places !== undefined && declared.type !== 'integer')
      return `${port} is not a whole number, so it has no places`;
    if (hidden !== undefined) {
      const told = column(hidden);
      if (told?.type !== 'boolean' || told.optional)
        return `${hidden} says whether ${port} is not shown: a yes-or-no column that is always there`;
    }
  }
  const unfilled = rows.columns.find(
    ({ key }) => key !== DRAWN_RECORD_COLUMN && !filled.includes(key),
  );
  if (unfilled) return `${unfilled.key} is not filled from a column`;
  const today = input(draws.today);
  if (draws.today !== undefined && (today?.type !== 'date' || today.optional))
    return `${draws.today} is not a day input`;
  const other = block.inputs.find(
    ({ key }) => key !== draws.rows && key !== draws.today,
  );
  return other
    ? `${other.key} is filled by nothing: a drawing gets its rows and the day`
    : null;
}

/**
 * CODE-SCREEN-1: an example's outcome as it is compared and shown. A picture
 * is told by what it links to and says, not by every line of it; any other
 * value is itself.
 */
export function logicBlockShown(
  block: Pick<LogicBlockDefinition, 'outputs' | 'draws'>,
  input: Readonly<Record<string, unknown>>,
  values: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const { draws } = block;
  if (!draws) return values;
  const records = drawnRecords(draws, input);
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      pictureProblem(value) === null
        ? pictureShows(value as Picture, records)
        : value,
    ]),
  );
}
export const drawnRecords = (
  draws: LogicBlockDraws,
  input: Readonly<Record<string, unknown>>,
): ReadonlyMap<string, string> =>
  new Map(
    ((input[draws.rows] ?? []) as readonly Record<string, unknown>[]).map(
      (row) => [String(row[DRAWN_RECORD_COLUMN]), ''],
    ),
  );

/** Whether an example gave what it says: the one place that decides it. */
export function logicBlockExamplePassed(
  block: Pick<LogicBlockDefinition, 'outputs' | 'draws'>,
  example: LogicBlockExample,
  values: Readonly<Record<string, unknown>>,
): boolean {
  if (logicBlockValuesProblem(block.outputs, values) !== null) return false;
  if (!block.draws)
    return canonicalize(values) === canonicalize(example.output);
  const shown = logicBlockShown(block, example.input, values);
  return block.outputs.every(({ key }) =>
    pictureMeets(
      shown[key] as unknown as PictureExpectation,
      example.output[key] as unknown as PictureExpectation,
    ),
  );
}

/** Why a block with a proposing use is not a company rule as a whole. */
function companyRuleShapeProblem(block: {
  readonly outputs: readonly LogicBlockOutputPort[];
  readonly examples: readonly LogicBlockExample[];
  readonly uses?: readonly LogicBlockUse[] | undefined;
}): string | null {
  if (!isCompanyRule(block)) return null;
  if (block.uses!.some((use) => !use.proposes))
    return 'a block either calculates or proposes steps, never both';
  const actions = block.uses!.map((use) => use.proposes!.transitionId);
  if (new Set(actions).size !== actions.length)
    return 'a rule is put on one action once';
  if (
    !block.examples.some((example) =>
      block.outputs.every(({ key }) => example.output[key] === false),
    )
  )
    return 'a rule has an example in which it proposes nothing';
  const never = block.outputs.find(
    ({ key }) =>
      !block.examples.some((example) => example.output[key] === true),
  );
  return never
    ? `a rule has an example in which it proposes each step; none answers yes to ${never.key}`
    : null;
}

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
export const logicBlockValuesProblem = (
  declared: readonly LogicBlockOutputPort[],
  value: unknown,
  rows: number = LOGIC_BLOCK_LIMITS.rows,
): string | null => valuesProblem(declared, value, pictureProblem, rows);

function valuesProblem(
  declared: readonly LogicBlockOutputPort[],
  value: unknown,
  picture: (value: unknown) => string | null,
  rows: number = LOGIC_BLOCK_LIMITS.rows,
): string | null {
  if (!own(value)) return 'values must be an object';
  const keys = new Set(declared.map(({ key }) => key));
  for (const key of Object.keys(value))
    if (!keys.has(key)) return `${key} is not declared`;
  for (const port of declared) {
    if (!Object.hasOwn(value, port.key)) return `${port.key} is missing`;
    const entry = value[port.key];
    if (port.type === 'picture') {
      const problem = picture(entry);
      if (problem) return `${port.key} ${problem}`;
      continue;
    }
    if (port.type !== 'rows') {
      // SANDBOXED-LOGIC-2: an optional input is null when its field is empty.
      if (port.optional && entry === null) continue;
      const problem = scalarProblem(port.type, entry);
      if (problem) return `${port.key} ${problem}`;
      continue;
    }
    if (!Array.isArray(entry) || entry.length > rows)
      return `${port.key} is not a list of at most ${String(rows)} rows`;
    for (const [index, row] of entry.entries()) {
      const problem = valuesProblem(port.columns, row, picture);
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
    readonly outputs: readonly LogicBlockOutputPort[];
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
    if (input.link && port?.type !== 'boolean')
      return `${input.port} says whether a link is filled in, so it is a yes-or-no input`;
    if (input.link && !use.proposes)
      return `${input.port} asks whether a link is filled in; only a rule of an action can, and a save has “When …, then …” for it`;
  }
  for (const guard of use.guards)
    if (block.outputs.find(({ key }) => key === guard.port)?.type !== 'boolean')
      return `${guard.port} is not a yes-or-no output`;
  if (use.proposes) {
    if (use.sets.length || use.guards.length)
      return 'a rule that proposes steps sets no field and guards no save';
    const answers = use.proposes.steps.map(({ port }) => port);
    if (new Set(answers).size !== answers.length)
      return 'an answer decides two steps';
    for (const port of answers)
      if (!block.outputs.some(({ key }) => key === port))
        return `${port} is not an output`;
    for (const { key, type } of block.outputs) {
      if (type !== 'boolean')
        return `${key} is not a yes-or-no output; a rule only answers yes or no to a step`;
      if (!answers.includes(key)) return `${key} decides no step`;
    }
    return null;
  }
  if (!use.sets.length && !use.guards.length)
    return 'a use sets a field or guards the save';
  return null;
}
