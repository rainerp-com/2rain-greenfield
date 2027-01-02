/**
 * STAGE-BILLS-1: "When this stage is reached, prepare the bill", and what the
 * lines of a bill button are. The first writes nothing new: one ordinary step
 * for each button that bills the record, charges first, and for the action that
 * leads back the step that takes a press back. The second is one choice of the
 * line whose options the owner gives a meaning. Nothing is read from a name.
 */
import { taxedBy } from '../../canonical-model/src/document-tax-schema.js';
import { z } from 'zod';

import {
  BILL_RULE_PERCENT,
  billRulesSchema,
  DIFFERENCE_WORDS,
  type BillRules,
} from '../../canonical-model/src/bill-rules.js';
import { billStagesOf, listOr } from '../../canonical-model/src/bill-stages.js';
import {
  amountCurrency,
  billRulesProblem,
  documentGenerationsOf,
} from '../../canonical-model/src/document-generation.js';
import {
  bindOpenItems,
  isOpenItemIssue,
} from '../../canonical-model/src/open-item.js';
import { postingRoleLabel } from './open-item-posting.js';
import type { WorkedOf } from '../../canonical-model/src/worked-line.js';
import type { DocumentGenerationDeclaration } from '../../canonical-model/src/document-generation-schema.js';
import {
  CanonicalIdSchema,
  isParsedPackage,
  normalizeApplicationPackage,
  VersionedNormalizedApplicationPackageSchema,
  type VersionedNormalizedApplicationPackage,
} from '../../canonical-model/src/index.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';
import { relationLabels } from './relation-labels.js';
import {
  draftLinkedStep,
  linkedStepTargets,
  type LinkedStepChoice,
  type LinkedStepTarget,
} from './linked-step.js';

type Row = Readonly<Record<string, unknown>>;
interface Choice {
  readonly id: string;
  readonly label: string;
}
/** A record a line can wait for: by a link of the record or of the line, or
 * every record that names this one. */
export interface BillWaitChoice extends Choice {
  readonly stages: readonly Choice[];
}
export interface BillRuleButton {
  readonly button: string;
  readonly source: string;
  readonly label: string;
  readonly description: string;
  /** The choices of its lines, any of which may say what a line is. */
  readonly choices: readonly (Choice & {
    readonly options: readonly Choice[];
  })[];
  readonly mayTotal: boolean;
  /** Whether something is booked that a line can wait for. */
  readonly books: boolean;
  readonly waitsFor: readonly BillWaitChoice[];
  /** Amounts of the line a difference can be worked out from. */
  readonly costs: readonly Choice[];
  /** LAST-RULES-1: links between such a line and something ordered for its
   * record: what the supplier billed for it is then what it did cost. */
  readonly bought: readonly Choice[];
  /** Amounts a deposit can stand in, with the link that leads to it, if any. */
  readonly deposits: readonly (Choice & {
    readonly link?: string;
    readonly currency?: string;
  })[];
  /** Of a button that bills in shares: its stages. */
  readonly stages: readonly Choice[];
  /** TIME-PRICE-1: what a line worked out from the others is made of. */
  readonly worked?: BillWorkedChoices;
  readonly now: BillRules | null;
}
export interface BillWorkedChoices {
  /** Lists of the record that are billed onto the same bill, the choices that
   * say what kind of line one is, and the numbers that can be its hours. */
  readonly lists: readonly (Choice & {
    readonly choices: BillRuleButton['choices'];
    readonly hours: readonly Choice[];
  })[];
  /** Whether clocked time is billed onto it. */
  readonly time: boolean;
  /** Numbers of the record that can be the percentage or the amount an hour. */
  readonly numbers: readonly Choice[];
  /** Texts of the line of the bill that can say what it is. */
  readonly texts: readonly Choice[];
  /** The accounts to choose from, where such a line names its own. */
  readonly roles: readonly Choice[];
  readonly taxed: boolean;
}

type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
const definitionOf = (source: unknown): Def => {
  if (typeof source === 'object' && source && isParsedPackage(source))
    return source as Def;
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
  return (
    parsed.success ? parsed.data : normalizeApplicationPackage(source)
  ) as Def;
};
const live = (row: { readonly lifecycle?: string }) =>
  row.lifecycle !== 'retired';

export function billRuleButtons(source: unknown): BillRuleButton[] {
  const def = definitionOf(source);
  const typeName = (id: string) =>
    def.entities.find((e) => e.entityId === id)?.label ?? id;
  const linkName = relationLabels(def);
  const stagesOf = (id: string) =>
    def.stateMachines
      .filter((m) => live(m) && m.entity.targetId === id)
      .flatMap((m) =>
        m.states.map((s) => ({ id: s.stateId as string, label: s.label })),
      );
  const fieldsOf = (id: string) =>
    def.fields.filter((f) => live(f) && f.entity.targetId === id);
  const choicesOf = (id: string): BillRuleButton['choices'] =>
    fieldsOf(id).flatMap((f) =>
      f.fieldType.kind === 'enumFieldType'
        ? [
            {
              id: f.fieldId as string,
              label: f.label,
              options: f.fieldType.options.map((o) => ({
                id: o.optionId as string,
                label: o.label,
              })),
            },
          ]
        : [],
    );
  const buttons = documentGenerationsOf(def);
  const workedOf = (
    button: DocumentGenerationDeclaration,
  ): BillWorkedChoices | undefined => {
    const { target, sourceEntityId } = button;
    if (target.kind !== 'bill') return undefined;
    const bound = bindOpenItems(def);
    const issue =
      bound.status === 'bound'
        ? [...bound.binding.operations.values()]
            .filter(isOpenItemIssue)
            .find(({ item }) => item.entityId === target.documentEntityId)
        : undefined;
    if (!issue?.item.lines) return undefined;
    const beside = buttons.flatMap(({ target: other, sourceEntityId: of }) =>
      of === sourceEntityId &&
      other.kind === 'bill' &&
      other.documentEntityId === target.documentEntityId
        ? [other.lines]
        : [],
    );
    const time = beside.some(({ kind }) => kind === 'time');
    const relationIds = [
      ...new Set(
        beside.flatMap((one) => (one.kind === 'time' ? [] : [one.relationId])),
      ),
    ];
    const { counterRole } = issue.item.posting ?? {};
    const roles = counterRole?.lineRoleFieldId
      ? counterRole.allowedRoleIds.map((id) => ({
          id: id as string,
          label: postingRoleLabel(id),
        }))
      : [];
    const first: WorkedOf | undefined = relationIds[0]
      ? { kind: 'lines', relationId: relationIds[0] }
      : time
        ? { kind: 'time' }
        : undefined;
    const texts = fieldsOf(issue.item.lines.entityId).flatMap((f) =>
      first &&
      f.fieldType.kind === 'textFieldType' &&
      billRulesProblem(def, {
        ...button,
        rules: {
          workedOut: [
            {
              id: 'offered',
              name: ' ',
              amount: { kind: 'percent', value: { number: '1' } },
              of: [first],
              describeFieldId: f.fieldId,
              ...(roles[0] && { role: { roleId: roles[0].id } }),
            },
          ],
        },
      }) === null
        ? [{ id: f.fieldId as string, label: f.label }]
        : [],
    );
    if (!texts.length) return undefined;
    const numbers = (id: string, kinds: readonly string[]) =>
      fieldsOf(id).flatMap((f) =>
        kinds.includes(f.fieldType.kind)
          ? [{ id: f.fieldId as string, label: f.label }]
          : [],
      );
    const plain = ['exactDecimalFieldType', 'integerFieldType'];
    return {
      lists: relationIds.flatMap((relationId) => {
        const table = def.relations.find((r) => r.relationId === relationId)
          ?.sourceEntity.targetId;
        return table
          ? [
              {
                id: relationId,
                label: typeName(table),
                choices: choicesOf(table),
                hours: numbers(table, [...plain, 'quantityFieldType']),
              },
            ]
          : [];
      }),
      time,
      numbers: numbers(sourceEntityId, plain),
      texts,
      roles,
      taxed: issue.tax !== undefined,
    };
  };
  return buttons.flatMap((button): BillRuleButton[] => {
    const { target, sourceEntityId } = button;
    if (target.kind !== 'bill') return [];
    const worked = workedOf(button);
    const { lines } = target;
    // Clocked time has no lines of its own to mark: only worked-out ones.
    if (lines.kind === 'time')
      return worked
        ? [
            {
              button: button.operationId,
              source: sourceEntityId,
              label: button.label,
              description: `${typeName(sourceEntityId)} · ${button.label}`,
              choices: [],
              mayTotal: false,
              books: false,
              waitsFor: [],
              costs: [],
              bought: [],
              deposits: [],
              stages: [],
              worked,
              now: button.rules ?? null,
            },
          ]
        : [];
    const table = def.relations.find((r) => r.relationId === lines.relationId)
      ?.sourceEntity.targetId;
    if (!table) return [];
    const fits = (rules: BillRules) =>
      billRulesProblem(def, { ...button, rules }) === null;
    const choices = choicesOf(table);
    const amounts = (id: string) =>
      fieldsOf(id).filter(
        (f) =>
          f.fieldType.kind === 'moneyFieldType' ||
          f.fieldType.kind === 'exactDecimalFieldType',
      );
    const any = choices.find(({ options }) => options.length);
    const waiting = (until: unknown): boolean =>
      !!any &&
      fits({
        marks: {
          fieldId: any.id,
          waits: [{ optionId: any.options[0]!.id, until: until as never }],
        },
      });
    const costs = amounts(table).filter(
      (f) => f.fieldId !== (lines as { amountFieldId?: string }).amountFieldId,
    );
    const holders = [
      { id: sourceEntityId, link: undefined as string | undefined, label: '' },
      ...def.relations
        .filter(
          (r) =>
            live(r) &&
            r.ownership === 'reference' &&
            r.sourceEntity.targetId === sourceEntityId,
        )
        .map((r) => ({
          id: r.targetEntity.targetId as string,
          link: r.relationId as string,
          label: `${typeName(r.targetEntity.targetId)}: `,
        })),
    ];
    return [
      {
        button: button.operationId,
        source: sourceEntityId,
        label: button.label,
        description: `${typeName(sourceEntityId)} · ${button.label}`,
        choices,
        mayTotal:
          !!any &&
          fits({ marks: { fieldId: any.id, agreed: [any.options[0]!.id] } }),
        books: waiting({ kind: 'back' }),
        waitsFor: def.relations.flatMap((r) => {
          const other =
            r.sourceEntity.targetId === sourceEntityId ||
            r.sourceEntity.targetId === table
              ? r.targetEntity.targetId
              : r.sourceEntity.targetId;
          const stages = stagesOf(other);
          return live(r) &&
            stages.length &&
            waiting({
              kind: 'linked',
              relationId: r.relationId,
              stateIds: [stages[0]!.id],
            })
            ? [
                {
                  id: r.relationId as string,
                  label: `${typeName(other)}`,
                  stages,
                },
              ]
            : [];
        }),
        costs:
          lines.kind === 'relation' && !lines.share && lines.words
            ? costs.map((f) => ({ id: f.fieldId, label: f.label }))
            : [],
        bought:
          lines.kind === 'relation' && !lines.share && lines.words && costs[1]
            ? def.relations.flatMap((r) => {
                const [from, to] = [r.sourceEntity, r.targetEntity].map(
                  ({ targetId }) => targetId as string,
                );
                const amounts = def.fields.filter(({ fieldId }) =>
                  costs.some((one) => one.fieldId === fieldId),
                );
                return live(r) &&
                  (from === table) !== (to === table) &&
                  amounts.some((expected) =>
                    amounts.some(
                      (actual) =>
                        actual !== expected &&
                        fits({
                          difference: {
                            expectedFieldId: expected.fieldId,
                            actualFieldId: actual.fieldId,
                            percent: '0',
                            bought: { relationId: r.relationId },
                          },
                        }),
                    ),
                  )
                  ? [
                      {
                        id: r.relationId as string,
                        label:
                          from === table
                            ? `${linkName(r.relationId)} (${typeName(to!)})`
                            : `${typeName(from!)} by “${linkName(r.relationId)}”`,
                      },
                    ]
                  : [];
              })
            : [],
        deposits:
          lines.kind === 'relation' &&
          lines.share &&
          !lines.share.depositFieldId
            ? holders.flatMap(({ id, link, label }) =>
                amounts(id).flatMap((f) => {
                  const currency = link && amountCurrency(def, f);
                  const kept = {
                    fieldId: f.fieldId as string,
                    ...(link && { relationId: link }),
                    ...(currency &&
                      currency.kind === 'stored' && {
                        currencyFieldId: currency.fieldId as string,
                      }),
                  };
                  return fits({ deposit: kept })
                    ? [
                        {
                          id: kept.fieldId,
                          label: `${label}${f.label}`,
                          ...(link && { link }),
                          ...(kept.currencyFieldId && {
                            currency: kept.currencyFieldId,
                          }),
                        },
                      ]
                    : [];
                }),
              )
            : [],
        stages:
          lines.kind === 'relation' && lines.share
            ? billStagesOf(def, sourceEntityId)
                .filter(
                  ({ id, cancelled }) =>
                    !cancelled &&
                    (!button.gateStateIds || button.gateStateIds.includes(id)),
                )
                .map(({ id, label }) => ({ id, label }))
            : [],
        ...(worked && { worked }),
        now: button.rules ?? null,
      },
    ];
  });
}

const id = z.string().min(1).max(200);
/** What the form and the assistant send: listed values only. */
export const BillRulesDraft = z.strictObject({
  /** A listed button. */
  button: id,
  /** Its rules, of listed IDs; null takes all of them off. */
  rules: billRulesSchema(CanonicalIdSchema).nullable(),
});

export function draftBillRules(
  buttons: readonly BillRuleButton[],
  input: unknown,
): DeclareDocumentGeneration {
  const parsed = BillRulesDraft.safeParse(input);
  const found =
    parsed.success && buttons.find((one) => one.button === parsed.data.button);
  if (!parsed.success || !found)
    throw new Error(
      'Choose a listed button that bills a record, and say what its lines are with its listed choice, amounts and stages.',
    );
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: found.label,
    source: found.source,
    target: { kind: 'rules', button: found.button, rules: parsed.data.rules },
  });
}
export { BILL_RULE_PERCENT };

/** What the author and the approver read of these rules, in the owner's words. */
export function billRulesSentences(
  source: unknown,
  button: DocumentGenerationDeclaration,
): string[] {
  const def = definitionOf(source);
  const { rules, target, label } = button;
  if (!rules && target.kind === 'bill' && target.lines.kind === 'time')
    return [`“${label}” works out no line from the others any more.`];
  if (!rules)
    return [
      `“${label}” bills every line again: no line is an agreed total, waits or is left out, and no difference or deposit is worked out.`,
    ];
  if (target.kind !== 'bill') return [];
  const type = (entityId: string | undefined) =>
    def.entities.find((e) => e.entityId === entityId)?.label ?? 'record';
  const field = (fieldId: string) =>
    def.fields.find((f) => f.fieldId === fieldId)?.label ?? fieldId;
  const stage = new Map(
    def.stateMachines.flatMap((m) =>
      m.states.map((s) => [s.stateId as string, s.label] as const),
    ),
  );
  const source_ = type(button.sourceEntityId);
  const { marks, difference, deposit, upTo } = rules;
  const said: string[] = [];
  const answers = (one: {
    readonly fieldId: string;
    readonly optionIds: readonly string[];
  }) => {
    const choice = def.fields.find((f) => f.fieldId === one.fieldId);
    const options =
      choice?.fieldType.kind === 'enumFieldType'
        ? choice.fieldType.options
        : [];
    return `whose “${choice?.label ?? one.fieldId}” is ${listOr(
      one.optionIds.map(
        (id) => `“${options.find((o) => o.optionId === id)?.label ?? id}”`,
      ),
    )}`;
  };
  const listed = (relationId: string) =>
    `“${type(def.relations.find((r) => r.relationId === relationId)?.sourceEntity.targetId)}”`;
  for (const line of rules.workedOut ?? []) {
    const { amount, of, unless, role } = line;
    const tax = taxedBy(line);
    const value =
      'number' in amount.value
        ? amount.value.number
        : `what “${field(amount.value.fieldId)}” of the ${source_} says`;
    const parts = of.map((one) =>
      one.kind === 'time'
        ? 'the time clocked on it'
        : `the lines of ${listed(one.relationId)}${one.only ? ` ${answers(one.only)}` : ''}${one.hoursFieldId ? `, by their “${field(one.hoursFieldId)}”` : ''}`,
    );
    said.push(
      `A bill of a ${source_} gets a line “${line.name}” that is worked out from its other lines: ${
        amount.kind === 'percent'
          ? `${value} ${'number' in amount.value ? '%' : 'percent'} of`
          : `${value}, in the currency of the bill, for each hour billed of`
      } ${parts.join(' and ')}, as they stand on that same draft before tax, rounded once to the cent. It says so in “${field(line.describeFieldId)}”.${
        role ? ` It is posted to “${postingRoleLabel(role.roleId)}”.` : ''
      } ${
        tax === undefined
          ? 'It names no tax code.'
          : 'code' in tax
            ? `It is taxed by its own code, ${tax.code}.`
            : 'fieldId' in tax
              ? `It is taxed by the code in “${field(tax.fieldId)}” of the ${source_}.`
              : `It is taxed as a line of the kind “${tax.kind}”.`
      }${
        unless
          ? ` There is none where the ${source_} has a line of ${listed(unless.relationId)} ${answers(unless)}: a person typed it.`
          : ''
      } It is never counted itself. When a line it counts is changed, added or taken off, the button makes it again; a draft on which it is out of date is not issued. When a line it counted is credited, its own part is credited with it.`,
    );
  }
  if (marks) {
    const choice = def.fields.find((f) => f.fieldId === marks.fieldId);
    const options = new Map(
      choice?.fieldType.kind === 'enumFieldType'
        ? choice.fieldType.options.map((o) => [o.optionId as string, o.label])
        : [],
    );
    const named = (ids: readonly string[]) =>
      listOr(ids.map((one) => `“${options.get(one) ?? one}”`));
    const of = `“${choice?.label ?? 'a choice'}”`;
    if (marks.agreed)
      said.push(
        `A line whose ${of} is ${named(marks.agreed)} is the agreed total of its ${source_}: while it is there, whatever its amount, nothing else of that ${source_} is billed, by no button and no action: not its other lines, hours, parts or charges. A ${source_} has one such line. It covers this ${source_} only: hours or work billed on another record that is linked to it come beside it. Work that was billed before has to be voided or credited first.`,
      );
    if (marks.extra)
      said.push(
        `A line whose ${of} is ${named(marks.extra)} is billed on top of an agreed total.`,
      );
    if (marks.never)
      said.push(`A line whose ${of} is ${named(marks.never)} is never billed.`);
    for (const { optionId, until } of marks.waits ?? []) {
      const link =
        until.kind === 'linked'
          ? def.relations.find((r) => r.relationId === until.relationId)
          : undefined;
      const other =
        link?.sourceEntity.targetId === button.sourceEntityId ||
        def.relations.find(
          (r) =>
            r.relationId ===
            (target.lines as { relationId?: string }).relationId,
        )?.sourceEntity.targetId === link?.sourceEntity.targetId
          ? link?.targetEntity.targetId
          : link?.sourceEntity.targetId;
      said.push(
        `A line whose ${of} is ${named([optionId])} waits: it is billed once ${
          until.kind === 'back'
            ? `nothing the ${source_} booked is planned or out any more, whatever way it ended. Where nothing was ever booked it is billed with the rest, and the page says so`
            : `the ${type(other)} is ${listOr(until.stateIds.map((one) => `“${stage.get(one) ?? one}”`))}`
        }. Until then the bill names it and what it waits for.`,
      );
    }
    const rest = [...options.keys()].filter(
      (one) =>
        ![
          ...(marks.agreed ?? []),
          ...(marks.extra ?? []),
          ...(marks.never ?? []),
          ...(marks.waits ?? []).map(({ optionId }) => optionId),
        ].includes(one),
    );
    said.push(
      `A line without one of these${rest.length ? `, also ${named(rest)},` : ''} is an ordinary line. Once a line is on an issued bill, its ${of} stays as it is.`,
    );
  }
  if (difference)
    said.push(
      `When “${field(difference.actualFieldId)}” of a line is more than its “${field(difference.expectedFieldId)}”, the difference is billed with ${difference.percent} % on top, as a line of its own that says “${difference.words ?? DIFFERENCE_WORDS}”; the first line stays as it is. Only where the line is billed at “${field(difference.expectedFieldId)}” plus ${difference.percent} %; any other amount is named, to be looked at by hand. When it cost less, the page says how much less, and nothing is credited by itself. The bill never shows a cost or the percentage.`,
      ...(difference.bought
        ? [
            `Where “${field(difference.actualFieldId)}” is empty, it is what suppliers billed for what is linked to the line by “${relationLabels(def)(difference.bought.relationId)}”: every bill that is issued and not void, less what credits that name a line of such a bill take off, and for what is not billed yet the price of the order, while the order is in a stage at which it counts (“Ordered cost”); the page says how much of it is still to come. Where that goes by quantity and a bill says none in the order’s unit, a person types the figure. A bill that is a cost of another record is not counted here, and the page says so, unless it was written while the line itself stood on that record. A figure a person typed counts instead, and the page says so. A credit that names no line of a bill takes nothing off. Nothing that is issued changes: the difference stands on the next draft, and a draft is not issued once the supplier’s side changed; the button is then pressed again. A line that is an agreed total does not grow by it.`,
          ]
        : []),
    );
  if (deposit)
    said.push(
      `The deposit in “${field(deposit.fieldId)}”${deposit.relationId ? ` of the ${type(def.relations.find((r) => r.relationId === deposit.relationId)?.targetEntity.targetId)}` : ''} is divided over the lines that were taken up, by what is agreed for each; the last one billed takes the odd cents. Each bill says which part to take off; it is still taken off by applying the customer’s money.`,
    );
  for (const { stateId, percent } of upTo ?? [])
    said.push(
      `An action that leads to “${stage.get(stateId) ?? stateId}” and bills with “${label}” bills up to ${percent} % of each line.`,
    );
  return said;
}

export interface StageBillAction {
  readonly action: string;
  readonly from: string;
  readonly to: string;
  /** The buttons it would press, in this order. */
  readonly bills: readonly string[];
  /** Buttons left out, and why. */
  readonly leftOut: readonly string[];
  /** The actions that lead straight back and do nothing else yet, each with the
   * step that takes the press back. */
  readonly backs: readonly { readonly action: string; readonly member: Row }[];
  /** The steps it would add, each as the form for one step drafts it. */
  readonly members: readonly Row[];
}
export interface StageBillTarget {
  readonly entity: string;
  readonly label: string;
  readonly actions: readonly StageBillAction[];
}

const targetIdOf = (ref: unknown): string | undefined =>
  (ref as { targetId?: string } | undefined)?.targetId;

/** The steps that bill the record itself, charges first. */
function billSteps(
  buttons: ReturnType<typeof documentGenerationsOf>,
  steps: readonly LinkedStepChoice[],
  action: string,
  stage: string | undefined,
) {
  const leftOut: string[] = [];
  const rank = (step: LinkedStepChoice) => (step.acts === 'billTime' ? 0 : 1);
  const chosen = steps
    .filter(
      (step) =>
        (step.acts === 'billLines' || step.acts === 'billTime') &&
        !step.link &&
        !step.madeBy,
    )
    .sort((a, b) => rank(a) - rank(b))
    .filter((step) => {
      if (step.onlyAfter && !step.onlyAfter.includes(action)) {
        leftOut.push(
          `“${step.operationLabel}” does not bill in the stage this action leads to.`,
        );
        return false;
      }
      const button = buttons.find((b) => b.operationId === step.operation);
      const lines = button?.target.kind === 'bill' ? button.target.lines : null;
      if (
        lines?.kind === 'relation' &&
        lines.share &&
        !button!.rules?.upTo?.some(({ stateId }) => stateId === stage)
      ) {
        leftOut.push(
          `“${step.operationLabel}” bills in shares, and nobody said up to which percent this stage bills. Say it under “What the lines of a bill are” first.`,
        );
        return false;
      }
      return true;
    });
  return { chosen, leftOut };
}

export function stageBillTargets(
  source: unknown,
  targets: readonly LinkedStepTarget[] = linkedStepTargets(source),
): StageBillTarget[] {
  const design = source as {
    readonly stateMachines?: readonly Row[];
    readonly operations?: readonly Row[];
  };
  // Every move is on the same design. Keep this local so that a later edit
  // to an authored design is always seen, even if the object is reused.
  let buttons: ReturnType<typeof documentGenerationsOf> | undefined;
  return targets.flatMap((target): StageBillTarget[] => {
    const machine = (design.stateMachines ?? []).find(
      (m) =>
        targetIdOf(m.entity) === target.entityId && m.lifecycle !== 'retired',
    );
    const transitions = (machine?.transitions ?? []) as readonly Row[];
    const actions = target.moves.flatMap((move): StageBillAction[] => {
      const { chosen, leftOut } = billSteps(
        (buttons ??= documentGenerationsOf(definitionOf(source))),
        target.steps,
        move.action,
        move.leadsTo,
      );
      const open = chosen.filter(
        (step) => !move.does?.some((done) => done.operation === step.operation),
      );
      if (!open.length) return [];
      const is = transitions.find((t) => t.label === move.action);
      return [
        {
          action: move.action,
          from: move.from,
          to: move.to,
          bills: open.map((step) => step.operationLabel),
          leftOut,
          members: open.map((step) =>
            draftLinkedStep(targets, {
              kind: 'addLinkedStep',
              entity: target.entityId,
              action: move.action,
              operation: step.operation,
              whenNothing: 'goOn',
            }),
          ),
          backs: move.does?.length
            ? []
            : target.moves.flatMap((back) => {
                const t = transitions.find((one) => one.label === back.action);
                const pressed = (design.operations ?? []).find(
                  (op) =>
                    op.lifecycle !== 'retired' &&
                    targetIdOf((op.effect as Row | undefined)?.transition) ===
                      is?.transitionId,
                );
                return !back.does?.length &&
                  pressed &&
                  targetIdOf(t?.fromState) === targetIdOf(is?.toState) &&
                  targetIdOf(t?.toState) === targetIdOf(is?.fromState)
                  ? [
                      {
                        action: back.action,
                        member: {
                          kind: 'addLinkedStep',
                          entity: target.entityId,
                          action: back.action,
                          operation: String(pressed.operationId),
                          undoes: String(is!.transitionId),
                        },
                      },
                    ]
                  : [];
              }),
        },
      ];
    });
    return actions.length
      ? [{ entity: target.entityId, label: target.label, actions }]
      : [];
  });
}

export const StageBillDraft = z.strictObject({
  entity: id,
  /** A listed action, by its label. */
  action: z.string().min(1).max(80),
  /** A listed way back, which then takes the draft back. */
  back: z.string().min(1).max(80).optional(),
});

/** The steps this choice writes, and what the author reads beside them. */
export function draftStageBill(
  targets: readonly StageBillTarget[],
  input: unknown,
) {
  const wanted = StageBillDraft.parse(input);
  const target = targets.find((one) => one.entity === wanted.entity);
  const listed = target?.actions.find((one) => one.action === wanted.action);
  if (!target || !listed)
    throw new Error(
      'Choose a listed record type and one of its actions that can prepare the bill.',
    );
  const back = listed.backs.find((one) => one.action === wanted.back);
  if (wanted.back !== undefined && !back)
    throw new Error(
      `Choose an action that leads straight back from “${listed.to}” to “${listed.from}” and does no step yet.`,
    );
  const patches = [...listed.members, ...(back ? [back.member] : [])];
  return {
    // One change alone is no set of them.
    member:
      patches.length === 1
        ? patches[0]!
        : { kind: 'changeSet' as const, patches },
    sentences: stageBillSentences(target.label, listed, back?.action),
  };
}

/** Said to the author beside the steps it writes. */
const stageBillSentences = (
  type: string,
  { action, to, bills, leftOut }: StageBillAction,
  back: string | undefined,
): string[] => [
  `When a person confirms “${action}” on a ${type}, which leads to “${to}”, the same page shows what is still to bill and the same yes makes the draft: ${bills.map((one) => `“${one}”`).join(', then ')}. Nothing is issued and nothing is sent. What there is nothing of is passed over.`,
  ...leftOut,
  ...(back
    ? [
        `“${back}” takes that draft back, while nobody issued it. A bill that was issued since is named, and nothing is undone.`,
      ]
    : []),
  `Only a person on the page can confirm “${action}” from then on: an automation, an import or the assistant that presses it today is refused, and says so.`,
];
