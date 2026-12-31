/** EXPLAIN-1: a rule for what is worth a look, as the approver reads it. */
import { engineSourceIndex } from '../../canonical-model/src/engine-sources.js';
import {
  oddRulesOf,
  rightTypes,
  type OddRule,
} from '../../canonical-model/src/odd-rules.js';
import { withoutOddRules } from '../../canonical-model/src/odd-source.js';
import { sourceConditionWords } from '../../canonical-model/src/source-condition.js';

type Row = Record<string, unknown>;

export function oddRuleWords(def: Readonly<Row>, rule: OddRule): string {
  const source = withoutOddRules(() =>
    engineSourceIndex(def).of(rule.sourceId),
  );
  const name = (id: string) =>
    `“${source?.columns.find((c) => c.columnId === id)?.label ?? id}”`;
  const names = (ids: readonly string[]) => ids.map(name).join(', ');
  const { is } = rule;
  const before = `in the ${String(rule.months)} ${rule.months === 1 ? 'month' : 'months'} before`;
  const when = ((): string => {
    switch (is.kind) {
      case 'twice':
        return `others have the same ${names(is.same)} and the same ${name(rule.figure)}, ${is.days ? `at most ${String(is.days)} ${is.days === 1 ? 'day' : 'days'} after the one before` : 'on the same day'}`;
      case 'together':
        return `its ${name(is.first)} stood at least ${String(is.least)} times ${before}, and never with this ${name(is.second)}`;
      case 'side':
        return 'must' in is
          ? `its ${name(rule.figure)} is not ${is.must} zero`
          : `its ${name(rule.figure)} is on the other side of zero than all, at least ${String(is.least)}, with the same ${names(is.by)} ${before}`;
      case 'round':
        return `its ${name(rule.figure)} is a multiple of ${is.amounts.map(({ per, step, from }) => `${step}${per ? ` ${per}` : ''}, from ${from}`).join(', or of ')}`;
      case 'month':
        return `${name(rule.day)} and ${name(is.other)} lie in two months`;
    }
  })();
  const type = rightTypes(def).find(
    ({ markFieldId }) => markFieldId === rule.right?.markFieldId,
  );
  return [
    `Worth a look, “${rule.label}”: a row of “${source?.label ?? rule.sourceId}” when ${when}${rule.keep && source ? `; only rows where ${sourceConditionWords(source, rule.keep)}` : ''}.`,
    'It only finds rows for the list “Odd entries”; it changes, posts and refuses nothing. Who may not read all it goes by is told nothing of it.',
    ...(type
      ? [
          `Whoever may make a record of “${type.label}” may say that an entry is right, also one of their own. It then leaves “Worth a look” and stands under “Said to be right”, with name and reason.`,
        ]
      : []),
  ].join(' ');
}

/** What the approver reads for each rule that comes, changes or goes. */
export function oddRuleSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = new Map(oddRulesOf(from).map((one) => [one.id, one]));
  const after = new Map(oddRulesOf(to).map((one) => [one.id, one]));
  return [
    ...[...after.values()]
      .filter(
        (one) => JSON.stringify(before.get(one.id)) !== JSON.stringify(one),
      )
      .map((one) => oddRuleWords(to, one)),
    ...[...before.values()]
      .filter(({ id }) => !after.has(id))
      .map(
        ({ label }) =>
          `“${label}” no longer finds entries that are worth a look. What was said to be right stays on its records.`,
      ),
  ];
}
