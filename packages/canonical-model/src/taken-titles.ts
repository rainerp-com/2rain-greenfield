import { creditLimitsIn } from './credit-limit.js';
import { sourceTitleFieldId } from './due-again-title.js';
import { active, lineAnswersOf, rows, target } from './record-fact.js';

type Row = Readonly<Record<string, unknown>>;

/** A field that a part of the application shows without naming it. */
export interface TakenTitle {
  readonly fieldId: string;
  readonly section: string;
  readonly row: Row;
}

/**
 * READ-SCOPE-1: some parts tell which record they mean by a text they choose
 * themselves, by its shape: the name of the type, or its first text. The
 * design names no field there, so whoever asks where a field is shown has to
 * be told of them. The choice is the one the compiled application makes.
 */
export function takenTitles(definition: unknown): readonly TakenTitle[] {
  // The order of the compiled application, whichever order the design has.
  const fields = rows(definition, 'fields')
    .filter(active)
    .sort(
      (a, b) =>
        Number(a.orderKey ?? 0) - Number(b.orderKey ?? 0) ||
        (String(a.fieldId) < String(b.fieldId) ? -1 : 1),
    );
  const relations = rows(definition, 'relations').filter(active);
  const linkOf = (relationId: unknown) =>
    relations.find((one) => one.relationId === relationId);
  const nameOf = (entityId: string) => sourceTitleFieldId(fields, entityId);
  const firstText = (entityId: string) =>
    fields.find(
      (one) =>
        target(one.entity) === entityId &&
        (one.fieldType as Row | undefined)?.kind === 'textFieldType',
    )?.fieldId;
  const taken = (
    section: string,
    row: Row,
    ids: readonly unknown[],
  ): readonly TakenTitle[] =>
    ids.flatMap((id) =>
      typeof id === 'string' ? [{ fieldId: id, section, row }] : [],
    );
  return [
    // What is due, what it is about, and the record that does it.
    ...rows(definition, 'dueRules').flatMap((rule) =>
      taken('dueRules', rule, [
        nameOf(String(rule.entityId)),
        nameOf(
          target(
            linkOf((rule.done as Row | undefined)?.relationId)?.sourceEntity,
          ),
        ),
        nameOf(target(linkOf(rule.aboutRelationId)?.targetEntity)),
      ]),
    ),
    // RECORD-FOLLOWS-1: the first record and its follower, in the press's words.
    ...rows(definition, 'recordFollowers').flatMap((follower) => {
      const button = rows(definition, 'documentGenerations').find(
        (one) => one.operationId === follower.operationId,
      );
      return taken('recordFollowers', follower, [
        nameOf(String(button?.sourceEntityId)),
        nameOf(String((button?.target as Row | undefined)?.entityId)),
      ]);
    }),
    // The customer an email is written to.
    ...rows(definition, 'documentEmails').flatMap((email) =>
      taken('documentEmails', email, [
        nameOf(target(linkOf(email.customerRelationId)?.targetEntity)),
      ]),
    ),
    // The customer whose limit is reached.
    ...creditLimitsIn(definition).flatMap(({ machine, condition }) =>
      taken('stateMachines', machine, [
        nameOf(target(linkOf(condition.relationId)?.targetEntity)),
      ]),
    ),
    // The line that still lacks an answer.
    ...rows(definition, 'stateMachines')
      .filter(active)
      .flatMap((machine) => {
        const asked = rows(machine, 'transitions').flatMap((move) =>
          rows(move, 'conditions').flatMap((one) =>
            one.kind === 'linesIn' ? [one.relationId] : [],
          ),
        );
        if (!asked.length) return [];
        const lines = lineAnswersOf(
          { ...(definition as Row), fields },
          target(machine.entity),
        ).filter((one) => asked.includes(one.relationId));
        return taken(
          'stateMachines',
          machine,
          lines.map((one) => one.titleFieldId),
        );
      }),
    // The record, and its line, that a button could not bill.
    ...rows(definition, 'documentGenerations').flatMap((button) => {
      const made = button.target as Row | undefined;
      if (made?.kind !== 'bill' && made?.kind !== 'collect') return [];
      const billed = String(button.sourceEntityId);
      return taken(
        'documentGenerations',
        button,
        [
          billed,
          ...relations
            .filter(
              (one) =>
                one.ownership === 'parentScopedChild' &&
                target(one.targetEntity) === billed,
            )
            .map((one) => target(one.sourceEntity)),
          ...rows(made, 'sources').map((one) => String(one.entityId)),
        ].map(firstText),
      );
    }),
  ];
}
