import { bindCondition } from '../../../canonical-model/src/condition.js';
import type { Condition } from '../../../canonical-model/src/condition.js';
import { nameLocal, sameName } from '../../../canonical-model/src/due-again.js';
import { engineSourceIndex } from '../../../canonical-model/src/engine-sources.js';
import {
  MAX_ODD_RULES,
  MOST_ODD_MONTHS,
  oddRuleProblem,
  oddRulesOf,
  perOfFigure,
  rightTypes,
  ROUND_WORDS,
  type OddIs,
  type OddRule,
} from '../../../canonical-model/src/odd-rules.js';
import { withoutOddRules } from '../../../canonical-model/src/odd-source.js';
import {
  isOneOf,
  sourceValues,
} from '../../../canonical-model/src/source-condition.js';
import type { EngineSourceDeclaration } from '../../../canonical-model/src/engine-sources.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, namespaceOf, refusal } from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareOddRule' }>;

/** The rows with these answers, in the shared language of conditions. */
function keptBy(
  only: readonly string[],
  source: EngineSourceDeclaration,
): Condition | string {
  const byColumn = new Map<string, string[]>();
  for (const one of only) {
    const at = one.lastIndexOf('=');
    const [columnId, answer] = [one.slice(0, at), one.slice(at + 1)];
    if (at < 1 || !source.columns.some((c) => c.columnId === columnId))
      return `“${source.label}” has no answer ${JSON.stringify(one)}.`;
    byColumn.set(columnId, [...(byColumn.get(columnId) ?? []), answer]);
  }
  const terms = [...byColumn].map(([columnId, answers]): Condition => {
    const kind = source.columns.find((c) => c.columnId === columnId)!.value
      .kind;
    if (kind !== 'yesNo') return isOneOf(columnId, [...new Set(answers)]);
    const each = [...new Set(answers)].map((answer): Condition => ({
      kind: 'comparison',
      schemaVersion: 'v6',
      operator: 'equal',
      left: { kind: 'engine', schemaVersion: 'v6', valueId: columnId },
      right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'boolean', value: answer === 'yes' },
      },
    }));
    return each.length === 1
      ? each[0]!
      : { kind: 'any', schemaVersion: 'v6', terms: each };
  });
  if (terms.length > 8) return 'A rule asks at most eight columns.';
  return terms.length === 1
    ? terms[0]!
    : { kind: 'all', schemaVersion: 'v6', terms };
}

/** The kind with what it needs, or what is missing, in words. */
function kindOf(patch: Patch): OddIs | string {
  const {
    how,
    by = [],
    days,
    first,
    second,
    least,
    must,
    round,
    other,
  } = patch;
  const count = Number(least);
  const often =
    least === undefined || count < 1 || count > 100
      ? 'Say after how many others before it, 1 to 100.'
      : null;
  switch (how) {
    case 'twice':
      return !by.length
        ? 'Say in what the rows are alike.'
        : days === undefined || Number(days) > 62
          ? 'Say how many days there may be between them, 0 to 62.'
          : { kind: 'twice', same: by, days: Number(days) };
    case 'together':
      return first === undefined || second === undefined || first === second
        ? 'Choose the two that never stood together.'
        : (often ?? { kind: 'together', first, second, least: count });
    case 'side':
      return must !== undefined
        ? { kind: 'side', must }
        : !by.length || by.length > 4
          ? 'Say on which side every row has to stand, or in what (one to four) the others are alike.'
          : (often ?? { kind: 'side', by, least: count });
    case 'round': {
      const amounts = (round ?? [])
        .filter((one) => one !== '')
        .map((one) => ROUND_WORDS.exec(one));
      return !amounts.length || amounts.includes(null)
        ? 'Write each round sum as “CAD 100 from 500”.'
        : amounts.some(
              (one) => !/[1-9]/u.test(one![2]!) || !/[1-9]/u.test(one![3]!),
            )
          ? 'A step and a smallest amount are above 0.'
          : {
              kind: 'round',
              amounts: amounts.map((one) => ({
                per: one![1] ?? '',
                step: one![2]!,
                from: one![3]!,
              })),
            };
    }
    case 'month':
      return other === undefined
        ? 'Choose the other day.'
        : { kind: 'month', other };
    default:
      return 'Say when a row is worth a look.';
  }
}

/** EXPLAIN-1: one entry of `oddRules`, written, changed as a whole or taken off.
 * No permission, action, field or stored value is written. */
export function applyOddRule(authored: Json, patch: Patch): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_ODD_RULE_INVALID', sentence);
  const all = oddRulesOf(authored);
  const now = all.find((one) => one.id === patch.rule);
  const put = (rules: readonly OddRule[]) => {
    if (rules.length) authored.oddRules = rules as unknown as Json[];
    else delete authored.oddRules;
    return null;
  };
  if (patch.rule !== undefined && (!now || now.sourceId !== patch.source))
    return refuse('This rule is not there any more.');
  if (patch.remove) {
    if (!now) return refuse('Choose the rule to take off.');
    return put(all.filter((one) => one !== now));
  }
  const label = patch.label ?? now?.label;
  if (label === undefined) return refuse('Give the rule a name.');
  if (all.some((one) => one !== now && sameName(one.label, label)))
    return refuse(
      `There is a rule “${label}” already. Choose it to change it, or give this one another name.`,
    );
  if (!now && all.length >= MAX_ODD_RULES)
    return refuse(`No more than ${String(MAX_ODD_RULES)} rules stand here.`);
  if (patch.day === undefined || patch.figure === undefined)
    return refuse('Choose the day of a row, and its amount or quantity.');
  const months = Number(patch.months ?? '12');
  if (months < 1 || months > MOST_ODD_MONTHS)
    return refuse(
      `A row is compared with 1 to ${String(MOST_ODD_MONTHS)} months before it.`,
    );
  const source = withoutOddRules(() =>
    engineSourceIndex(authored).of(patch.source),
  );
  if (!source) return refuse('Choose a list that is there.');
  // In the order of the source, whatever was ticked first: a mark goes by it.
  const at = (id: string) => source.columns.findIndex((c) => c.columnId === id);
  const said = kindOf({
    ...patch,
    ...(patch.by && { by: patch.by.toSorted((a, b) => at(a) - at(b)) }),
  });
  if (typeof said === 'string') return refuse(said);
  // Of a figure in one currency or unit nobody has to say which.
  const figure = source.columns.find((c) => c.columnId === patch.figure);
  const per = figure && perOfFigure(figure);
  const is: OddIs =
    said.kind === 'round' && typeof per === 'string'
      ? {
          ...said,
          amounts: said.amounts.map((one) => ({ ...one, per: one.per || per })),
        }
      : said;
  const keep = patch.only?.length ? keptBy(patch.only, source) : undefined;
  if (typeof keep === 'string') return refuse(keep);
  const type =
    patch.right === undefined
      ? undefined
      : rightTypes(authored).find((one) => one.markFieldId === patch.right);
  if (patch.right !== undefined && !type)
    return refuse(
      '“It is right” is written down on a record type that belongs to one company, in a text of at least 64 letters that is unique within each company and is the only thing that must be filled in.',
    );
  if (patch.why !== undefined && !type)
    return refuse('Say first where “It is right” is written down.');
  const taken = new Set(all.map((one) => one.id));
  const base = `${namespaceOf(authored)}:odd.${nameLocal(label)}`;
  let id = now?.id ?? base;
  for (let n = 2; !now && taken.has(id); n += 1) id = `${base}_${String(n)}`;
  const rule: OddRule = {
    id,
    label,
    sourceId: patch.source,
    ...(keep && { keep: bindCondition(keep, sourceValues(source)) }),
    day: patch.day,
    figure: patch.figure,
    months,
    is,
    ...(type && {
      right: {
        entityId: type.entityId,
        markFieldId: type.markFieldId,
        ...(patch.why !== undefined && { whyFieldId: patch.why }),
      },
    }),
  };
  const problem = oddRuleProblem(authored, rule, source);
  if (problem !== null) return refuse(problem);
  if (now && JSON.stringify(now) === JSON.stringify(rule))
    return refuse(`“${label}” is like this already.`);
  return put(
    now ? all.map((one) => (one === now ? rule : one)) : [...all, rule],
  );
}
