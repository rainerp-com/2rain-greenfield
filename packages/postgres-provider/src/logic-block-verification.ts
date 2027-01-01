import { z } from 'zod';

import {
  canonicalize,
  companyQueries,
  logicBlockCycleProblems,
  logicBlockStateInputProblems,
  logicBlockTargetProblems,
  logicBlockTotalProblems,
  logicBlockUseFieldProblem,
  logicBlockExamplePassed,
  logicBlockShown,
  pictureProblem,
  type LogicBlockCatalogOperation,
  type LogicBlockDefinition,
  type LogicBlockUseField,
  type Picture,
} from '@north-star/canonical-model';
import { neededByCode } from '../../canonical-model/src/code-ring.js';
import { quantityOutputs } from '../../canonical-model/src/quantity-entry.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  runSandboxRequest,
  type SandboxRunnerOptions,
} from '../../customization/src/sandbox.js';

import { exampleRingProblem } from './code-ring-held.js';
import { checkAsker, compileInRoom, runExample } from './company-code-check.js';
import { companyCodePlace } from './company-code-place.js';
import { logicBlockCheckIssues, type LogicBlockCheck } from './logic-block.js';

const values = z.record(z.string(), z.json());
const ResponseSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('refused'),
    code: z.literal('LOGIC_BLOCK_COMPILE_REFUSED'),
    message: z.string().max(8192),
  }),
  z.strictObject({
    status: z.enum(['passed', 'failed']),
    examples: z
      .array(
        z.strictObject({
          label: z.string(),
          passed: z.boolean(),
          expected: values,
          actual: z.union([
            z.strictObject({ values }),
            z.strictObject({ code: z.string(), message: z.string() }),
          ]),
        }),
      )
      .max(16),
    executable: z
      .string()
      .min(1)
      .max(256 * 1024)
      .optional(),
  }),
]);

/**
 * SANDBOXED-LOGIC-1: compile a logic block and run its examples in the
 * isolated child (a fresh process with a bounded heap and wall clock), then
 * recompute each verdict here from the returned values: an example passes
 * only when it returned exactly its declared output, of the declared types.
 */
export async function verifyLogicBlockInSandbox(
  block: LogicBlockDefinition,
  options: SandboxRunnerOptions = {},
): Promise<LogicBlockCheck> {
  const response =
    companyCodePlace() === 'here'
      ? await runSandboxRequest(
          'verifyLogicBlock',
          block,
          options,
          {
            heapLimitMegabytes: 512,
            wallClockLimitMilliseconds: LOGIC_BLOCK_CHECK_MS,
          },
          (raw) => {
            if (typeof raw !== 'string' || Buffer.byteLength(raw) > 1024 * 1024)
              throw new Error('Invalid logic block check response');
            return ResponseSchema.parse(JSON.parse(raw));
          },
        )
      : await answeredByRooms(block, options.company);
  if (response.status === 'refused') return response;
  if (response.examples.length !== block.examples.length)
    throw new Error('The logic block check skipped an example');
  const examples = block.examples.map((example, index) => {
    const result = response.examples[index]!;
    const problem =
      'values' in result.actual
        ? exampleRingProblem(block, result.actual.values)
        : null;
    const passed =
      !problem &&
      'values' in result.actual &&
      logicBlockExamplePassed(block, example, result.actual.values);
    return {
      label: example.label,
      passed,
      expected: example.output,
      actual:
        problem ??
        ('values' in result.actual
          ? drawnOrPlain(block, example.input, result.actual.values)
          : {
              code: result.actual.code as never,
              message: result.actual.message,
            }),
    };
  });
  return Object.freeze({
    status:
      examples.every(({ passed }) => passed) && response.executable
        ? 'passed'
        : 'failed',
    examples,
    ...(response.executable ? { executable: response.executable } : {}),
  });
}

const LOGIC_BLOCK_CHECK_MS = 60_000;
const Program = z.strictObject({
  executable: z
    .string()
    .min(1)
    .max(256 * 1024),
});
/**
 * CODE-ROOM-1: the same answer out of rooms: one that compiles and runs nothing,
 * then one for each run of each example, with the program that was compiled.
 */
async function answeredByRooms(
  block: LogicBlockDefinition,
  company: string | undefined,
): Promise<z.infer<typeof ResponseSchema>> {
  const place = companyCodePlace();
  if (place === 'here')
    throw new Error('No rooms where company code runs here');
  const asker = checkAsker(company);
  const { inputs, outputs, body } = block;
  const compiled = await compileInRoom(
    place,
    asker,
    { what: 'logicBlock', block: { inputs, outputs, body } },
    LOGIC_BLOCK_CHECK_MS,
    Program,
  );
  if ('refused' in compiled)
    return {
      status: 'refused',
      code: 'LOGIC_BLOCK_COMPILE_REFUSED',
      message: compiled.refused,
    };
  const { executable } = compiled;
  const examples = [];
  for (const example of block.examples) {
    const given = await runExample(block, executable, example, asker);
    examples.push({
      label: example.label,
      passed:
        given.status === 'evaluated' &&
        logicBlockExamplePassed(block, example, given.values),
      expected: example.output as z.infer<typeof values>,
      actual:
        given.status === 'evaluated'
          ? { values: given.values as z.infer<typeof values> }
          : { code: given.code as string, message: given.message },
    });
  }
  return {
    status: examples.every(({ passed }) => passed) ? 'passed' : 'failed',
    examples,
    executable,
  };
}

/** CODE-SCREEN-1: a drawing is told by what it shows, and kept to look at. */
function drawnOrPlain(
  block: LogicBlockDefinition,
  input: Readonly<Record<string, unknown>>,
  given: Readonly<Record<string, unknown>>,
) {
  if (!block.draws) return { values: given };
  const picture = given[block.outputs[0]!.key];
  return pictureProblem(picture) === null
    ? {
        values: logicBlockShown(block, input, given),
        picture: picture as Picture,
      }
    : { values: given };
}

/**
 * SANDBOXED-LOGIC-2: the block as drafting records it: its examples passed in
 * the sandbox and `compiled` holds what its body compiled to there, replacing
 * anything the author sent. The serving process runs only this executable.
 */
export function withCompiledLogicBlock(
  block: LogicBlockDefinition,
  check: LogicBlockCheck,
): LogicBlockDefinition {
  if (check.status !== 'passed' || !check.executable)
    throw new Error('Only a passed check carries a compiled calculation');
  return { ...block, compiled: { executable: check.executable } };
}

/**
 * Every logic block the candidate adds or changes against the live
 * definition, re-checked in the sandbox. Approval refuses unless each
 * example of each such block passes again (the issues are empty).
 */
export async function changedLogicBlockIssues(
  live: object,
  candidate: object,
  options: SandboxRunnerOptions = {},
): Promise<string[]> {
  const blocks = (definition: object) =>
    ('logicBlocks' in definition
      ? (definition.logicBlocks as readonly LogicBlockDefinition[] | undefined)
      : undefined) ?? [];
  const issues: string[] = [];
  for (const block of blocks(candidate)) {
    const previous = blocks(live).find(
      ({ logicBlockId }) => logicBlockId === block.logicBlockId,
    );
    if (previous && canonicalize(previous) === canonicalize(block)) continue;
    const check = await verifyLogicBlockInSandbox(block, options);
    issues.push(
      ...logicBlockCheckIssues(check).map(
        (issue) => `“${block.label}”: ${issue}`,
      ),
    );
    // SANDBOXED-LOGIC-2: the stored program must be exactly what the
    // reviewed body compiles to, so the code the reviewer read is the code
    // that runs.
    if (
      check.status !== 'refused' &&
      block.compiled?.executable !== check.executable
    )
      issues.push(
        `“${block.label}”: its stored program is not what its code compiles to.`,
      );
  }
  return issues;
}

/**
 * CODE-READ-1: every query a change adds or alters, checked against the design
 * it would stand in. Only those: a query that another change breaks goes idle
 * alone, and never stops that change.
 */
export function companyQueryIssues(normalized: object, live: object): string[] {
  type Blocks = { readonly logicBlocks?: readonly LogicBlockDefinition[] };
  const stood = new Map(
    ((live as Blocks).logicBlocks ?? []).map(
      (block) => [block.logicBlockId, canonicalize(block)] as const,
    ),
  );
  const looking = ((normalized as Blocks).logicBlocks ?? []).filter(
    (block) =>
      block.looksUp && stood.get(block.logicBlockId) !== canonicalize(block),
  );
  const queries = looking.length ? companyQueries(normalized) : null;
  return looking.flatMap((block) => {
    const plan = queries!.of(block.logicBlockId);
    return typeof plan === 'string' ? [`“${block.label}”: ${plan}.`] : [];
  });
}

/**
 * RING-1: a box that a program in a ring has to have at every save, and that
 * nobody could fill in: no action writes it and the platform gives it nothing,
 * or a form of its record leaves it out. The save would be refused for good.
 */
function neededBoxIssues(
  normalized: object,
  operations: readonly LogicBlockCatalogOperation[],
  fieldOf: (fieldId: string) => LogicBlockUseField | undefined,
): string[] {
  const { surfaces = [] } = normalized as {
    readonly surfaces?: readonly {
      readonly lifecycle?: string;
      readonly form?: { readonly omit?: readonly string[] };
      readonly layouts?: readonly {
        readonly body: {
          readonly showWhen?: readonly { readonly field: string }[];
        };
      }[];
    }[];
  };
  const onCreate = neededByCode(normalized, 'create');
  const onEdit = neededByCode(normalized);
  return [...new Map([...onCreate, ...onEdit])].flatMap(([fieldId, by]) => {
    const field = fieldOf(fieldId);
    const has = (rows: readonly { readonly fieldId: string }[] | undefined) =>
      rows?.some((one) => one.fieldId === fieldId) === true;
    const writers = operations.filter(
      ({ lifecycle, effect }) =>
        lifecycle !== 'retired' &&
        effect.entity?.targetId === field?.entity.targetId &&
        (effect.kind === 'createRecordEffect' ||
          effect.kind === 'updateRecordEffect'),
    );
    const supplies = ({
      inputContract: input,
      changeApproval,
    }: LogicBlockCatalogOperation) =>
      (has(input?.fields) &&
        !input?.createOnlyFieldIds?.includes(fieldId) &&
        (!changeApproval?.writer ||
          changeApproval.writer.fieldIds.includes(fieldId))) ||
      has(input?.derivedFields) ||
      has(input?.resolvedValues) ||
      has(input?.assignedFields) ||
      input?.quantityEntries?.some((entry) =>
        quantityOutputs(entry).includes(fieldId),
      );
    // A value assigned at creation stays on the record. An optional input
    // can be blank on an older record and must still be writable on edit.
    const fixed =
      field?.presence === 'required' ||
      writers.some(({ inputContract }) => has(inputContract?.assignedFields));
    const given =
      writers.some(supplies) &&
      writers.every((writer) =>
        writer.effect.kind === 'createRecordEffect'
          ? !onCreate.has(fieldId) || supplies(writer)
          : !onEdit.has(fieldId) || fixed || supplies(writer),
      );
    const left = surfaces.some(
      ({ lifecycle, form, layouts }) =>
        lifecycle !== 'retired' &&
        (form?.omit?.includes(fieldId) ||
          // One that shows only after another answer, as for a must.
          layouts?.some(({ body }) =>
            body.showWhen?.some(({ field }) => field === fieldId),
          )),
    );
    return given && !left
      ? []
      : [
          `“${by}” needs “${field?.label ?? fieldId}”, and ${left ? 'a form leaves it out, or shows it only sometimes' : 'nothing fills it in on every required save'}. Show it always, or let the program work without it.`,
        ];
  });
}

/**
 * SANDBOXED-LOGIC-2 (review S2, S5; owner ruling 2): every use of every
 * block in a compiled candidate, checked against the candidate itself: each
 * port meets its field and no block targets a field the platform computes,
 * numbers, moves or writes. Drafting and approval refuse a candidate with
 * any issue; the write hook runs the same target check on the pinned release.
 */
export function logicBlockUseIssues(
  normalized: object,
  operationCatalogPayload: unknown,
): string[] {
  const definition = normalized as {
    readonly logicBlocks?: readonly LogicBlockDefinition[];
    readonly fields?: readonly LogicBlockUseField[];
  };
  const blocks = (definition.logicBlocks ?? []).filter(
    (block) => block.uses?.length,
  );
  if (!blocks.length) return [];
  const operations = parsePinnedOperationCatalog(
    operationCatalogPayload,
  ) as unknown as readonly LogicBlockCatalogOperation[];
  const fieldOf = (fieldId: string) =>
    definition.fields?.find(
      (field) => field.fieldId === fieldId && field.lifecycle !== 'retired',
    );
  const issues: string[] = [];
  for (const block of blocks) {
    for (const use of block.uses ?? []) {
      const problem = logicBlockUseFieldProblem(block, use, fieldOf);
      if (problem) issues.push(`“${block.label}”: ${problem}.`);
    }
    issues.push(...logicBlockTargetProblems(operations, block, fieldOf));
    issues.push(...logicBlockStateInputProblems(operations, block, fieldOf));
  }
  issues.push(...neededBoxIssues(normalized, operations, fieldOf));
  // Review N1: no calculation reads a value the platform calculates from a
  // field a calculation on the same record type sets.
  issues.push(
    ...logicBlockCycleProblems(
      operations,
      blocks.flatMap((block) =>
        (block.uses ?? []).map((use) => ({ block, use })),
      ),
      fieldOf,
    ),
  );
  // CALCULATIONS-JOINT-1: nor does one let a line write change what the lines
  // or a formula with a linked value read.
  issues.push(
    ...logicBlockTotalProblems(
      operations,
      blocks.flatMap((block) =>
        (block.uses ?? []).map((use) => ({ block, use })),
      ),
      fieldOf,
    ),
  );
  return issues;
}
