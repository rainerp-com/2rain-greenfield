/**
 * COMPANY-RULES-1 (design note, 4): a company rule at the press. Its inputs are
 * read from the pressed record in one short read; then, with no connection, no
 * transaction and no lock held, the approved program runs in the engine of the
 * calculations, in places of its own. It answers yes or no to the steps the
 * design binds to it. This file is handed values and gives answers: it reaches
 * no database (test/architecture/logic-block-authority.test.ts). Nothing here writes, and nothing a rule returns names a
 * record, an operation or an amount.
 */
import { createHash } from 'node:crypto';
import type {
  LogicBlockDefinition,
  LogicBlockUse,
} from '@north-star/canonical-model';

import type { RuleInputDigests } from '../../canonical-model/src/linked-step.js';
import {
  COMPANY_RULE_SENTENCES,
  CompanyRuleStop,
  type AskedRule,
  type AskedRules,
} from '../../runtime/src/company-rules.js';
import {
  blank,
  readPort,
  type LogicBlockDefinitionSlice,
  type LogicBlockFieldShape,
} from './logic-block-binding.js';
import {
  evaluateApprovedLogicBlock,
  ISOLATE_CEILING,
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
  ISOLATE_CEILING,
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

/** FACTS-OF-DATES-1: a link is named by what the rule calls its question. */
const labelOf = (rule: PressedRule, fieldId: string) => {
  const input = rule.use.inputs.find(
    (one) => one.link && one.fieldId === fieldId,
  );
  return (
    (input
      ? rule.block.inputs.find(({ key }) => key === input.port)?.label
      : rule.fields.get(fieldId)?.label) ?? 'a field'
  );
};

/** The links these rules ask about; their answers stand among the record's
 * values under the link's ID, yes or no, and never say what they lead to. */
export const askedLinks = (
  rules: readonly PressedRule[],
): readonly string[] => [
  ...new Set(
    rules.flatMap(({ use }) =>
      use.inputs.flatMap(({ fieldId, link }) => (link ? [fieldId] : [])),
    ),
  ),
];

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
  for (const { port, fieldId, decimals, link } of rule.use.inputs) {
    // RING-1: what a rule never stated it does not get to read.
    if (rule.block.ring && !rule.block.ring.reads.includes(fieldId))
      throw new CompanyRuleStop(
        `“${rule.block.label}” reads something that it does not state. Nothing was done. The owner can mend it or take it off, in Customize.`,
      );
    if (link) {
      const filled = values[fieldId] === true;
      readable[port] = filled;
      read.push({
        label: labelOf(rule, fieldId),
        value: filled ? 'yes' : 'no',
      });
      continue;
    }
    const field = rule.fields.get(fieldId);
    const declared = rule.block.inputs.find(({ key }) => key === port);
    const value =
      rule.block.ring?.needs.includes(fieldId) && blank(values[fieldId])
        ? 'needs a value'
        : field && declared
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
 * take `budgetMs` at most; past it, or when the engine does not start, the
 * person is told to press again, and is never offered the action without its
 * rules because of the server. A rule that fails by itself is another thing: it
 * never ends (its second is counted from the moment it runs), breaks, answers
 * otherwise than declared, or gives two answers. Then no rule's step is offered.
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
          {
            company: tenant,
            patience: { leftMs: over - performance.now() },
            ...(options.execute ? { execute: options.execute } : {}),
          },
        ).catch(() => null);
        if (
          !evaluation ||
          (evaluation.status === 'refused' &&
            evaluation.code === 'LOGIC_BLOCK_NOT_STARTED')
        )
          throw busy();
        // CODE-ROOM-1: the server's fault, never a reason to go on without.
        if (
          evaluation.status === 'refused' &&
          evaluation.code === 'LOGIC_BLOCK_NO_ROOM'
        )
          throw new CompanyRuleStop(COMPANY_RULE_SENTENCES.noRoom);
        if (
          evaluation.status === 'refused' &&
          evaluation.code === 'LOGIC_BLOCK_INPUT_INVALID'
        )
          throw new CompanyRuleStop(
            `“${rule.block.label}” cannot use a value of this record. ${evaluation.message} Nothing was done. Correct it, then press again.`,
          );
        const steps = rule.use.proposes!.steps;
        const said =
          evaluation.status === 'evaluated' ? evaluation.values : null;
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
