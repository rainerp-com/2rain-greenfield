/**
 * OUTSIDE-1-A2: what an action asks, in a few words, as a line of a list: what
 * has to be so, never how it stands. The words are the company's own names; an
 * ID is never one.
 */
import { linkedHasPhrase } from '../../canonical-model/src/linked-has-schema.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import { linkedStatesOf } from '../../canonical-model/src/move-condition.js';
import type { ConditionNames } from './record-facts.js';
import type { AskedThing, NeedWords } from './step-needs.js';

export interface WordsAt {
  readonly names: Pick<ConditionNames, 'type' | 'state'>;
  /** What a page calls a field or a link; null where it has no word for it. */
  readonly label: (id: string) => string | null;
  /** The type a link of the record leads to. */
  readonly targetOf: (relationId: string) => string | undefined;
}

const either = (all: readonly string[]) =>
  all.length <= 1
    ? (all[0] ?? '')
    : `${all.slice(0, -1).join(', ')} or ${all.at(-1)!}`;
const quoted = (label: string | null, otherwise: string) =>
  label ? `“${label}”` : otherwise;

export function needWords(at: WordsAt, thing: AskedThing): NeedWords {
  if ('condition' in thing) return conditionWords(at, thing.condition);
  const { rule, evidence } = thing.guard;
  const about = evidence?.[0]?.fieldId ?? rule.fieldAnchors[0];
  const name = about === undefined ? null : at.label(about);
  const words = (what: string): NeedWords => ({
    ...(about !== undefined && { about }),
    what,
  });
  switch (thing.kind) {
    case 'signed':
      return words(`${quoted(name, 'The document')} is signed`);
    case 'filesGiven':
      return words(`${quoted(name, 'The place for files')} holds a file`);
    case 'linkedStage': {
      const stage = linkedStatesOf(rule.predicate)!;
      const type = at.targetOf(stage.relationId);
      return words(
        `${quoted(name, 'The linked record')} is ${either(stage.stateIds.map((id) => at.names.state(type ?? '', id)))}`,
      );
    }
    case 'filledWhen':
      return words(`${quoted(name, 'What the rule names')} is filled in`);
    default:
      return words(`${quoted(name, 'The record')} is as this action wants it`);
  }
}

function conditionWords(
  { names, label }: WordsAt,
  one: CompiledMoveCondition,
): NeedWords {
  const stages = (entityId: string, ids: readonly string[]) =>
    either(ids.map((id) => names.state(entityId, id)));
  switch (one.kind) {
    case 'textGiven':
      return { about: one.fieldId, what: `“${one.fieldLabel}” is filled in` };
    case 'wordsAgreed':
      return { what: `Somebody agreed to “${one.consent.title}”` };
    case 'hasLine':
      return {
        about: one.relationId,
        what: `There is a line in “${one.linesLabel}”`,
      };
    case 'linesIn':
      return {
        about: one.relationId,
        what: `“${one.fieldLabel}” is ${either(
          one.values.map(
            (id) => one.options.find((option) => option.id === id)?.label ?? '',
          ),
        )} on ${one.whenFieldId ? 'each line it is asked of' : 'every line'}`,
      };
    case 'linkedIn':
      return {
        about: one.relationId,
        what: `${quoted(label(one.relationId), names.type(one.targetEntityId))} is ${stages(one.targetEntityId, one.stateIds)}`,
      };
    case 'linkedHereIn':
      return {
        about: one.relationId,
        what: `Every ${names.type(one.sourceEntityId)} for it is ${stages(one.sourceEntityId, one.stateIds)}`,
      };
    case 'linkedActive':
      return {
        about: one.link.relationId,
        what: one.line
          ? `“${one.link.words}” is still there, with a line where ${one.line.answers.map(({ words }) => words).join(' and ')}`
          : `“${one.link.words}” is still there`,
      };
    case 'linksAgree':
      return {
        about: one.own.relationId,
        what: `“${one.own.words}” is the one that “${one.through.words}” names`,
      };
    case 'noOther':
      return {
        what: `No other has the same ${one.parts.map((part) => `“${part.label}”`).join(' and ')}`,
      };
    case 'countedInFull':
      return {
        about: one.relationId,
        what: `Everything is counted by ${one.countedBy}`,
      };
    case 'notBooked':
      return {
        what: one.nobodyHas
          ? 'Nothing has it or booked it'
          : 'It is not booked',
      };
    case 'partsTaken':
      return { what: 'What its lines ask for is taken from stock' };
    case 'partsBack':
      return { what: 'What was taken for it is back' };
    case 'partsBilled':
      return { what: 'What was taken for it is billed or back' };
    case 'clocksStopped':
      return { what: 'Nobody is clocked in on it' };
    case 'creditLimit':
      return { what: 'It is within the credit limit' };
    case 'bankMatched':
      return {
        about: one.relationId,
        what: `The bank has shown the money of “${one.label}”`,
      };
    case 'unchangedFor':
      return {
        about: one.relationId ?? one.fieldId,
        what: `“${one.fieldLabel}”${one.relationId ? ` of “${one.words}”` : ''} was not changed in the last ${one.days === 1 ? 'day' : `${String(one.days)} days`}`,
      };
    case 'linkedHas':
      return {
        ...(one.through && { about: one.through.relationId }),
        what: `There is a ${linkedHasPhrase({
          label: one.label,
          through: one.through?.words,
          states: one.stateIds.map((id) => names.state(one.sourceEntityId, id)),
          until: one.until && [one.until.theirs.label, one.until.own.label],
        })}`,
      };
    case 'planHolds':
      return { what: `All that “${one.label}” checks holds` };
    case 'billsPaid': {
      // OUTSIDE-1-A7: so much, or what a field of the record asks.
      const { amount } = one;
      if (amount === undefined)
        return { what: 'Its bills are paid as far as they have to be' };
      return 'fieldId' in amount
        ? { about: amount.fieldId, what: `What “${amount.label}” asks is paid` }
        : { what: `${amount.currency} ${amount.value} is paid` };
    }
  }
}
