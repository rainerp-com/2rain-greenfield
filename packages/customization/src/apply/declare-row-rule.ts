import {
  BOOKS_BALANCES_SOURCE,
  BOOKS_COLUMNS,
} from '../../../canonical-model/src/books-sources.js';
import {
  engineCatalogue,
  engineSourceIndex,
  type ProvidedSource,
} from '../../../canonical-model/src/engine-sources.js';
import {
  fitsRows,
  neverAlone,
  ROW_RULES_MOST,
  rowActsIn,
  rowRulesIn,
  type RowField,
  type RowRule,
  type RowValue,
} from '../../../canonical-model/src/row-rule.js';
import { rowRuleProblem } from '../../../canonical-model/src/row-rule-problem.js';
import { sourceConditionProblem } from '../../../canonical-model/src/source-condition.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import { writtenParts, type WrittenPart } from '../row-rule-parts.js';
import { hasWordsAnd } from '../row-rule-words.js';
import {
  list,
  namespaceOf,
  refusal,
  slug,
  type Json,
  type Outcome,
} from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareRowRule' }>;
/** What an entry, or one line of it, is for. */
interface PartLink {
  readonly scope: string;
  readonly relationId: string;
}
type Binding = {
  readonly header: { readonly entity: string };
  readonly lines: { readonly relation: string };
  readonly state: { readonly from: string };
  readonly roles: Readonly<Record<string, string>>;
  readonly options: Readonly<Record<string, string>>;
  readonly dimensions?: readonly PartLink[];
  readonly costObject?: PartLink;
};
class Wrong extends Error {}

/** How a type is posted by itself, if it is: its own declared binding, which
 * says which field is the day, the account and the side. No type by name. */
export const journalBinding = (
  authored: Json,
  entityId: string,
): (Binding & { readonly operationId: string }) | null => {
  for (const one of list(authored, 'operations')) {
    const binding = one.documentPosting as Binding | undefined;
    if (
      one.lifecycle !== 'retired' &&
      binding?.header.entity === entityId &&
      binding.roles.account &&
      binding.roles.side
    )
      return { ...binding, operationId: String(one.operationId) };
  }
  return null;
};
const id = (value: unknown) =>
  (value as { readonly targetId?: string } | undefined)?.targetId;
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The fields of a record as they are written: "Berth = Place", "Kind = "Visit"". */
function writtenFields(
  authored: Json,
  entityId: string,
  source: ProvidedSource,
  text: string,
): RowField[] {
  const links = relationLabels(authored);
  const known = [
    ...list(authored, 'fields')
      .filter((one) => id(one.entity) === entityId)
      .map((one) => ({ ...one, id: String(one.fieldId) })),
    ...list(authored, 'relations')
      .filter((one) => id(one.sourceEntity) === entityId)
      .map((one) => ({
        ...one,
        id: String(one.relationId),
        label: links(String(one.relationId)),
      })),
  ].filter((one) => (one as Json).lifecycle !== 'retired') as (Json & {
    readonly id: string;
  })[];
  /** The one currency a field of money is always in. */
  const always = (fieldId: string) =>
    (
      list(authored, 'entities').find((one) => one.entityId === entityId)
        ?.reportSource as
        | {
            readonly amounts?: readonly {
              readonly fieldId: string;
              readonly currency: { readonly currencyCode?: string };
            }[];
          }
        | undefined
    )?.amounts?.find((one) => one.fieldId === fieldId)?.currency.currencyCode;
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line): RowField => {
      const [, name = '', from = ''] =
        /^([^=]+?)\s*=\s*(.+)$/u.exec(line) ?? [];
      const field = known.find(
        (one) => one.id === name || same(String(one.label ?? ''), name),
      );
      if (!field)
        throw new Wrong(
          `“${line}”: write the name of a field, then = and a column of the row, or words in quotes.`,
        );
      const words = /^["“](.*)["”]$/u.exec(from)?.[1];
      const value = ((): RowValue => {
        if (words !== undefined) {
          const option = (
            (field.fieldType as Json | undefined)?.options as
              | readonly { readonly optionId: string; readonly label: string }[]
              | undefined
          )?.find(({ label }) => same(label, words));
          return { from: 'fixed', value: option?.optionId ?? words };
        }
        const column = source.columns.find(
          (one) => one.columnId === from || same(one.label, from),
        );
        if (!column)
          throw new Wrong(
            `“${line}”: “${source.label}” has no column “${from}”. Words of your own stand in quotes.`,
          );
        const of = column.value.kind === 'record' ? column.value.typeIds : null;
        const to = id(field.targetEntity);
        if (to !== undefined ? !of?.includes(to) : of)
          throw new Wrong(
            to === undefined
              ? `“${line}”: “${column.label}” names a record, so it goes into a link, and “${String(field.label)}” is none.`
              : `“${line}”: “${String(field.label)}” is a link, and “${column.label}” names no record it can lead to.`,
          );
        if (column.columnId !== source.carries?.amount?.columnId)
          return { from: 'column', columnId: column.columnId };
        const currency = always(field.id);
        return { from: 'size', ...(currency !== undefined && { currency }) };
      })();
      return { fieldId: field.id, value };
    });
}

/** What is made, whole: every field by its ID, nothing left to be worked out
 * later, so a word or a binding of ours that changes never changes a rule. */
function makeOf(
  authored: Json,
  patch: Patch,
  source: ProvidedSource,
): RowRule['make'] {
  const entityId = patch.make!;
  const { carries } = source;
  const written = patch.fields
    ? writtenFields(authored, entityId, source, patch.fields)
    : [];
  const acts = rowActsIn(authored, entityId);
  const then = (patch.then ?? '')
    .split(/\r?\n|,/u)
    .map((one) => one.trim())
    .filter(Boolean)
    .map((name) => {
      const act = acts.find(
        (one) => one.operationId === name || same(one.label, name),
      );
      if (!act)
        throw new Wrong(
          `“${name}” is no step a rule can do on what it makes: it is not there, needs an approval, does more to other records, or cannot be taken back in one press.`,
        );
      return act.operationId;
    });
  const binding = journalBinding(authored, entityId);
  if (!binding) {
    if (patch.parts !== undefined)
      throw new Wrong('Only a record with lines of accounts is split.');
    if (!written.length)
      throw new Wrong('Say what stands in the fields of what is made.');
    return { entityId, fields: written, then };
  }
  if (
    !carries?.account ||
    !carries.amount ||
    !carries.day ||
    source.columns.find((one) => one.columnId === carries.amount!.columnId)
      ?.value.kind !== 'money'
  )
    throw new Wrong(
      `The rows of “${source.label}” stand on no account, so no entry is made of one.`,
    );
  // At a row a person says the parts; the rule only says what it is.
  const asked = patch.parts === undefined;
  const parts = ((): readonly WrittenPart[] => {
    if (patch.parts === undefined) return [{ to: '', take: { kind: 'rest' } }];
    const read = writtenParts(patch.parts);
    if ('problem' in read) throw new Wrong(read.problem);
    return read.parts;
  })();
  if (parts.some(({ take }) => take.kind === 'amount') && !patch.currency)
    throw new Wrong(
      'Say in which currency the amounts of the parts are, or a part is taken from a row in any currency.',
    );
  const { roles, options } = binding;
  const currency = (
    source.columns.find((one) => one.columnId === carries.amount!.columnId)!
      .value as { readonly currency: string | { readonly columnId: string } }
  ).currency;
  const field = (fieldId: string | undefined, value: RowValue): RowField[] =>
    fieldId === undefined || written.some((one) => one.fieldId === fieldId)
      ? []
      : [{ fieldId, value }];
  const side = (out: string, into: string): RowField => ({
    fieldId: roles.side!,
    value: { from: 'direction', out: options[out]!, in: options[into]! },
  });
  // What one line can be for; what is for the whole entry is no answer to a part.
  if (written.some(({ fieldId }) => fieldId === roles.reverseOn))
    throw new Wrong(
      'A rule names no day on which its entry is reversed: an entry that does is turned back on that day alone, so the undo of a rule would not run.',
    );
  const linkIds = [
    ...(binding.dimensions ?? []),
    ...(binding.costObject ? [binding.costObject] : []),
  ].flatMap(({ scope, relationId }) => (scope === 'line' ? [relationId] : []));
  const ready = list(authored, 'operations').find((op) => {
    const transition = list(authored, 'stateMachines')
      .flatMap((one) => (one.transitions ?? []) as readonly Json[])
      .find((one) => one.transitionId === id((op.effect as Json).transition));
    return (
      op.lifecycle !== 'retired' &&
      transition !== undefined &&
      id(transition.toState) === binding.state.from
    );
  });
  if (!ready) throw new Wrong('This journal cannot be marked ready.');
  return {
    entityId,
    fields: [
      ...written,
      ...field(roles.kind, { from: 'fixed', value: options.manual! }),
      ...field(
        roles.currency,
        typeof currency === 'string'
          ? { from: 'fixed', value: currency }
          : { from: 'column', columnId: currency.columnId },
      ),
      ...field(roles.date, { from: 'day' }),
      ...field(
        roles.memo,
        carries.words
          ? {
              from: 'column',
              columnId: carries.words.columnId,
              or: patch.label!,
            }
          : { from: 'fixed', value: patch.label! },
      ),
    ],
    lines: {
      relationId: binding.lines.relation,
      amountFieldId: roles.amount!,
      ...(roles.number && { numberFieldId: roles.number }),
      whole: [
        {
          fieldId: roles.account!,
          value: { from: 'column', columnId: carries.account.columnId },
        },
        side('credit', 'debit'),
      ],
      parts: parts.map(({ to, take }) => ({
        take:
          take.kind === 'amount'
            ? { ...take, currency: patch.currency! }
            : take.kind !== 'rate'
              ? take
              : {
                  kind: 'rate',
                  percent: take.percent,
                  over: take.over,
                  of: {
                    sourceId: BOOKS_BALANCES_SOURCE,
                    columnId: BOOKS_COLUMNS.net,
                    where: { columnId: BOOKS_COLUMNS.code, value: take.on },
                  },
                },
        fields: [
          ...(asked
            ? []
            : [
                {
                  fieldId: roles.account!,
                  value: { from: 'fixed' as const, value: to },
                },
              ]),
          side('debit', 'credit'),
        ],
      })),
      ...(asked && {
        asks: {
          fieldId: roles.account!,
          ...(linkIds.length && { linkIds }),
        },
      }),
    },
    then: [String(ready.operationId), binding.operationId],
  };
}

/** BANK-RULES-1: one rule of `rowRules`, made, changed or taken off. It gives no
 * permission and changes nothing that was made before. */
export function applyRowRule(authored: Json, patch: Patch): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_ROW_RULE_INVALID', sentence);
  const all = rowRulesIn(authored);
  const now = all.find((one) => one.ruleId === patch.rule);
  if (patch.rule !== undefined && !now)
    return refuse('That rule is not there any more.');
  const keep = (next: readonly RowRule[]) => {
    if (next.length) authored.rowRules = next as never;
    else delete authored.rowRules;
    return null;
  };
  const rest = all.filter((one) => one !== now);
  if (patch.label === undefined) {
    if (!now) return refuse('Say what the rule is called.');
    return keep(rest);
  }
  if (!patch.make || !patch.source)
    return refuse('Say which rows the rule is for, and what it makes.');
  if (rest.some((one) => same(one.label, patch.label!)))
    return refuse(
      `Another rule is called “${patch.label}” already. Give this one a name of its own.`,
    );
  if (rest.length >= ROW_RULES_MOST)
    return refuse(`A company has at most ${String(ROW_RULES_MOST)} rules.`);
  const source = engineSourceIndex(authored, () =>
    engineCatalogue(authored),
  ).of(patch.source);
  if (!source?.carries)
    return refuse(
      'These rows cannot carry a rule: nothing says what one of them is, so one could be booked twice.',
    );
  const { carries } = source;
  if (patch.exactly !== undefined && patch.most !== undefined)
    return refuse('Say the amount, or the most it may be, not both.');
  const size = patch.exactly ?? patch.most;
  if (size !== undefined && (!carries.amount || !patch.currency))
    return refuse(
      carries.amount
        ? 'Say in which currency the amount is.'
        : `The rows of “${source.label}” have no amount.`,
    );
  if (size !== undefined && Number(size) === 0)
    return refuse('Name an amount above 0.');
  if (size !== undefined && !patch.direction)
    return refuse('Say whether it is money out or money in.');
  if (patch.direction && !carries.amount)
    return refuse(`The rows of “${source.label}” have no amount.`);
  if ((patch.fromDay === undefined) !== (patch.toDay === undefined))
    return refuse('Say from which day of the month and to which.');
  try {
    const when = hasWordsAnd(patch, carries, (sentence) => {
      throw new Wrong(sentence);
    });
    if (when) {
      const problem = sourceConditionProblem(source, { where: when });
      if (problem) return refuse(problem);
    }
    const base = `${namespaceOf(authored)}:rowrule.custom_${slug(patch.label)}`;
    let ruleId = now?.ruleId ?? base;
    for (let n = 2; !now && all.some((one) => one.ruleId === ruleId); n++)
      ruleId = `${base}_${String(n)}`;
    const rule: RowRule = {
      ruleId,
      label: patch.label,
      sourceId: patch.source,
      ...(patch.direction && { direction: patch.direction }),
      ...(size !== undefined && {
        amount: {
          is: patch.exactly === undefined ? 'atMost' : 'equal',
          value: plain(size),
          currency: patch.currency!,
        },
      }),
      ...(when && { when }),
      ...(patch.once && { once: patch.once }),
      ...(patch.alone === 'yes' && { alone: true as const }),
      make: makeOf(authored, patch, source),
    };
    if (rule.make.lines?.asks && fitsRows(rule))
      return refuse(
        'Say which account it goes to. Only a rule that fits no row by itself leaves that to the person.',
      );
    if (rule.once && !(carries.day && fitsRows(rule)))
      return refuse(
        'Only a rule that fits rows with a day is used once a month.',
      );
    const signed = carries.amount !== undefined;
    const problem = rowRuleProblem(authored, rule, signed);
    if (problem) return refuse(problem);
    if (rule.alone && neverAlone(rule, signed))
      return refuse(neverAlone(rule, signed)!);
    if (now && JSON.stringify(now) === JSON.stringify(rule))
      return refuse(`“${rule.label}” says so already.`);
    return keep([...rest, rule]);
  } catch (error) {
    if (error instanceof Wrong) return refuse(error.message);
    throw error;
  }
}
/** "850.00" is 850: one amount has one spelling. */
const plain = (amount: string) =>
  amount.includes('.')
    ? amount.replace(/0+$/u, '').replace(/\.$/u, '')
    : amount;
