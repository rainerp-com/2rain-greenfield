/**
 * COMPANY-RULES-1 (design note, 4): a company rule at the press. Its inputs are
 * read from the pressed record in one short read; then, with no connection, no
 * transaction and no lock held, the approved program runs in the engine of the
 * calculations, in places of its own. It answers yes or no to the steps the
 * design binds to it. Nothing here writes, and nothing a rule returns names a
 * record, an operation or an amount.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  LogicBlockDefinition,
  LogicBlockUse,
} from '@north-star/canonical-model';

import type {
  CompiledLinkedStep,
  RuleInputDigests,
} from '../../canonical-model/src/linked-step.js';
import { documentGenerationSchemas } from '../../canonical-model/src/document-generation.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import {
  COMPANY_RULE_SENTENCES,
  CompanyRuleStop,
  type AskedRule,
  type AskedRules,
} from '../../runtime/src/company-rules.js';
import {
  readPort,
  type LogicBlockDefinitionSlice,
  type LogicBlockFieldShape,
} from './logic-block-binding.js';
import {
  evaluateApprovedLogicBlock,
  LogicBlockEvaluationSlots,
  type LogicBlockOptions,
} from './logic-block-runtime.js';

/**
 * Rules have places of their own, apart from the calculations on saves: a slow
 * rule of one customer never makes a save answer "busy", nor another customer's
 * press wait for more than the four places of the server.
 */
export const COMPANY_RULE_LIMITS = Object.freeze({
  perTenant: 1,
  process: 4,
  waiting: 2,
  waitMs: 5_000,
});
export const COMPANY_RULE_SLOTS = new LogicBlockEvaluationSlots(
  COMPANY_RULE_LIMITS,
);

/** One rule of an action, with the fields it may read. */
export interface PressedRule {
  readonly block: LogicBlockDefinition;
  readonly use: LogicBlockUse;
  readonly fields: ReadonlyMap<string, LogicBlockFieldShape>;
}
type Values = Readonly<Record<string, unknown>>;

/** The rules on one action, in the order their steps run. */
export function rulesOnMove(
  definition: LogicBlockDefinitionSlice,
  entityId: string,
  transitionId: string,
): readonly PressedRule[] {
  const fields = new Map(
    (definition.fields ?? [])
      .filter(
        (field) =>
          field.entity.targetId === entityId && field.lifecycle !== 'retired',
      )
      .map((field) => [field.fieldId, field] as const),
  );
  return (definition.logicBlocks ?? [])
    .flatMap((block) =>
      (block.uses ?? []).flatMap((use) =>
        use.proposes?.transitionId === transitionId && use.entityId === entityId
          ? [{ block, use, fields }]
          : [],
      ),
    )
    .sort(
      (a, b) =>
        a.use.proposes!.position - b.use.proposes!.position ||
        (a.block.logicBlockId < b.block.logicBlockId ? -1 : 1),
    );
}

const labelOf = (rule: PressedRule, fieldId: string) =>
  rule.fields.get(fieldId)?.label ?? 'a field';

/** A digest of each value the rules read, by rule and input. */
export function ruleInputDigests(
  rules: readonly PressedRule[],
  values: Values,
): RuleInputDigests {
  return Object.fromEntries(
    rules.map(({ block, use }) => [
      block.logicBlockId,
      Object.fromEntries(
        use.inputs.map(({ port, fieldId }) => [
          port,
          createHash('sha256')
            .update(
              JSON.stringify([
                block.logicBlockId,
                port,
                values[fieldId] ?? null,
              ]),
            )
            .digest('hex')
            .slice(0, 16),
        ]),
      ),
    ]),
  );
}

/**
 * After the action's own write: what the rules read is what is stored now, or
 * the whole press is undone. The first field that moved is named.
 */
export function requireSameRuleInputs(
  rules: readonly PressedRule[],
  read: RuleInputDigests | undefined,
  values: Values,
): void {
  const now = ruleInputDigests(rules, values);
  for (const rule of rules)
    for (const { port, fieldId } of rule.use.inputs) {
      const id = rule.block.logicBlockId;
      if (now[id]![port] !== read?.[id]?.[port])
        throw new CompanyRuleStop(
          COMPANY_RULE_SENTENCES.inside(
            rule.block.label,
            labelOf(rule, fieldId),
          ),
        );
    }
}

/** A stored value as the person reads it. */
function shown(field: LogicBlockFieldShape, value: unknown): string {
  if (value === null || value === undefined || value === '') return 'empty';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value !== 'string') return 'not shown';
  const option = field.fieldType.options?.find(
    ({ optionId }) => optionId === value,
  ) as { readonly label?: string } | undefined;
  if (option) return option.label ?? value;
  return /^-?\d+\.\d+$/u.test(value) && field.fieldType.kind !== 'textFieldType'
    ? value.replace(/\.?0+$/u, '')
    : value;
}

interface RuleRead extends AskedRule {
  readonly readable: Readonly<Record<string, unknown>>;
}
/** What one rule reads of the record; an empty or unreadable field stops. */
function readOf(rule: PressedRule, values: Values): RuleRead {
  const readable: Record<string, unknown> = {};
  const read: { label: string; value: string }[] = [];
  for (const { port, fieldId, decimals } of rule.use.inputs) {
    const field = rule.fields.get(fieldId);
    const declared = rule.block.inputs.find(({ key }) => key === port);
    const value =
      field && declared
        ? readPort(declared, field, values[fieldId], decimals ?? 0)
        : 'this record does not have';
    if (typeof value === 'string')
      throw new CompanyRuleStop(
        COMPANY_RULE_SENTENCES.needs(
          rule.block.label,
          labelOf(rule, fieldId),
          value,
        ),
      );
    readable[port] = value.value;
    read.push({
      label: labelOf(rule, fieldId),
      value: shown(field!, values[fieldId]),
    });
  }
  return {
    logicBlockId: rule.block.logicBlockId,
    label: rule.block.label,
    read,
    readable,
  };
}

/** What the rules of a press read, from one read of the record. */
export function readRules(
  rules: readonly PressedRule[],
  record: { readonly revision: number; readonly values: Values },
) {
  return {
    revision: record.revision,
    inputs: ruleInputDigests(rules, record.values),
    reads: rules.map((rule) => ({ rule, read: readOf(rule, record.values) })),
  };
}

const busy = () => new CompanyRuleStop(COMPANY_RULE_SENTENCES.busy);

/**
 * Asks the rules one after another. Waiting for a place and all runs together
 * take `budgetMs` at most; past it the person is told to press again, and is
 * never offered the action without its rules because a server was slow. A rule
 * that fails by itself (it never ends, breaks, answers otherwise than declared,
 * or gives two answers) is another thing: then no rule's step is offered.
 */
export async function askRules(
  { revision, inputs, reads }: ReturnType<typeof readRules>,
  options: LogicBlockOptions & {
    readonly tenant: string;
    readonly slots?: LogicBlockEvaluationSlots;
    readonly budgetMs?: number;
  },
): Promise<AskedRules> {
  const { tenant, slots = COMPANY_RULE_SLOTS, budgetMs = 5_000 } = options;
  const over = performance.now() + budgetMs;
  const work = async (): Promise<Pick<AskedRules, 'answers' | 'failed'>> => {
    const release = await slots.acquire(tenant);
    if (!release) throw busy();
    try {
      const answers: Record<string, boolean> = {};
      for (const { rule, read } of reads) {
        if (performance.now() >= over) throw busy();
        const evaluation = await evaluateApprovedLogicBlock(
          rule.block,
          read.readable,
          options.execute ? { execute: options.execute } : {},
        ).catch(() => null);
        if (
          evaluation?.status === 'refused' &&
          evaluation.code === 'LOGIC_BLOCK_INPUT_INVALID'
        )
          throw new CompanyRuleStop(
            `“${rule.block.label}” cannot use a value of this record. ${evaluation.message} Nothing was done. Correct it, then press again.`,
          );
        const steps = rule.use.proposes!.steps;
        const said =
          evaluation?.status === 'evaluated' ? evaluation.values : null;
        if (!said || steps.some(({ port }) => typeof said[port] !== 'boolean'))
          return {
            failed: true,
            answers: Object.fromEntries(
              reads.flatMap((one) =>
                one.rule.use.proposes!.steps.map(({ step }) => [
                  step.stepId,
                  false,
                ]),
              ),
            ),
          };
        for (const { port, step } of steps)
          answers[step.stepId] = said[port] === true;
      }
      return { answers };
    } finally {
      // Held until the last run has really ended, also when nobody waits.
      release();
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const running = work();
  running.catch(() => undefined);
  try {
    const answered = await Promise.race([
      running,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(busy()), budgetMs);
      }),
    ]);
    return {
      revision,
      inputs,
      rules: reads.map(({ read: { logicBlockId, label, read } }) => ({
        logicBlockId,
        label,
        read,
      })),
      ...answered,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** A record the button of a rule's step made of this record, and that stands. */
export interface StandingRaised {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly copies: readonly { readonly from: string; readonly to: string }[];
}

/**
 * The once-store's answer for one record, as `docgen-capability-executor.ts`
 * reads it: the record this button's type was raised into and that is not
 * archived. `share` holds it as it is until the press is done.
 */
export async function raisedStanding(
  client: PoolClient,
  storage: Parameters<typeof tableOf>[0],
  surfacePayload: unknown,
  step: Pick<CompiledLinkedStep, 'operationId'>,
  source: { readonly recordId: string; readonly company: string },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
  share = false,
): Promise<StandingRaised | null> {
  const target = documentGenerationSchemas(CanonicalIdSchema)
    .documentGenerations.parse(
      (surfacePayload as { documentGenerations?: unknown }).documentGenerations,
    )
    ?.find(({ operationId }) => operationId === step.operationId)?.target;
  if (target?.kind !== 'create') return null;
  const { rows } = await client.query<{ id: string }>(
    `SELECT target_record_id::text AS id FROM platform.docgen_raised_for($1,$2)
      WHERE target_entity_id = $3 AND source_line_id IS NULL`,
    [source.company, source.recordId, target.entityId],
  );
  if (!rows.length) return null;
  const { table, revision } = tableOf(storage, target.entityId);
  const live = await withModuleRole(() =>
    client.query<{ id: string; revision: string }>(
      `SELECT record_id::text AS id, ${revision}::text AS revision FROM ${table}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND record_id = ANY($1::uuid[]) AND archived_at IS NULL
        ORDER BY record_id LIMIT 1${share ? ' FOR SHARE' : ''}`,
      [rows.map(({ id }) => id)],
    ),
  );
  const [found] = live.rows;
  return found
    ? {
        entityId: target.entityId,
        recordId: found.id,
        revision: Number(found.revision),
        copies: target.header.map(({ from, to }) => ({
          from: String(from),
          to: String(to),
        })),
      }
    : null;
}

const NAME = /^[a-z_][a-z0-9_]{0,62}$/u;
function tableOf(
  storage: {
    readonly entities: readonly {
      readonly entityId: string;
      readonly physicalTableName: string;
      readonly optimisticRevision: { readonly column: string };
    }[];
  },
  entityId: string,
) {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  if (
    !entity ||
    !NAME.test(entity.physicalTableName) ||
    !NAME.test(entity.optimisticRevision.column)
  )
    throw new TypeError(`no storage for ${entityId}`);
  return {
    table: `north_star_module."${entity.physicalTableName}"`,
    revision: `"${entity.optimisticRevision.column}"`,
  };
}
