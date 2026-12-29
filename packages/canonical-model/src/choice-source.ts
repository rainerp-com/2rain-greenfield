/**
 * CHOICE-MEMORY-1: what is remembered, as rows of any list, report or part of a
 * page. One row is one choice for one set of same values, in any field that
 * starts from what was chosen before. The records that hold the choices are not
 * told apart here; whoever may not open them is not told of a row, and a person
 * kept to their own records is told what stands on those.
 */
import {
  designRows,
  designTarget,
  listedTypes,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import {
  REMEMBERED_SOURCE,
  startingValues,
  type StartingValueDeclaration,
} from './starting-value-schema.js';

const P = 'northstar.choices';
export const CHOICES_PROVIDER = P;
export const CHOICES_LIMIT = 5_000;
export const CHOICES = {
  /** The first link it goes by: the way in from that record's own page. */
  about: `${P}:column.about`,
  field: `${P}:column.field`,
  same: `${P}:column.same`,
  choice: `${P}:column.choice`,
  times: `${P}:column.times`,
  last: `${P}:column.last`,
  by: `${P}:column.by`,
  next: `${P}:column.next`,
} as const;

/** The rules of a design that remember, those of a type with a list only. */
export const rememberedRules = (
  revision: unknown,
): readonly StartingValueDeclaration[] =>
  startingValues(
    designRows(
      revision,
      'resolvedValues',
    ) as unknown as StartingValueDeclaration[],
  ).filter(({ remembers }) => remembers !== undefined);

/** A part of the source, by the field that is remembered. */
export const choicePartId = (fieldId: string): string =>
  `${P}:part.${fieldId.split(/:(?:field|relation)\./u).at(-1)!}`;

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const relations = new Map(
      designRows(revision, 'relations').map((one) => [
        String(one.relationId),
        one,
      ]),
    );
    const labels = new Map(
      designRows(revision, 'fields').map((one) => [
        String(one.fieldId),
        String(one.label),
      ]),
    );
    const above = ({ entityId, remembers }: StartingValueDeclaration) =>
      remembers!.same.map(({ via, fieldId }) => ({
        fieldId,
        entityId: via.length
          ? designTarget(relations.get(via[0]!)?.targetEntity)
          : (entityId as string),
      }));
    const rules = rememberedRules(revision);
    const types = new Map(
      listedTypes(
        revision,
        rules.flatMap((rule) => [
          rule.entityId as string,
          ...above(rule).map(({ entityId }) => entityId),
        ]),
      ).map((one) => [one.entityId, one] as const),
    );
    const listed = rules.filter((rule) =>
      [
        rule.entityId as string,
        ...above(rule).map((one) => one.entityId),
      ].every((id) => types.has(id)),
    );
    if (!listed.length) return [];
    const named = ({ entityId, fieldId }: StartingValueDeclaration) =>
      `${labels.get(fieldId) ?? 'Link'} of ${types.get(entityId)!.label}`;
    const about = [
      ...new Set(
        listed.flatMap((rule) => {
          const link = rule
            .remembers!.same.map(({ fieldId }) => relations.get(fieldId))
            .find((one) => one !== undefined);
          return link ? [designTarget(link.targetEntity)] : [];
        }),
      ),
    ].sort();
    const shown = (
      columnId: string,
      label: string,
      value: EngineColumnDeclaration['value'],
    ): EngineColumnDeclaration => ({
      columnId,
      label,
      value,
      empty: true,
      known: 'shown',
    });
    return [
      {
        sourceId: REMEMBERED_SOURCE,
        label: 'What was chosen before',
        row: 'One choice that people made in a field when the same other fields were the same.',
        explains:
          'It is counted over the records you may open. What the program filled in and nobody checked does not count. The newest choice of a person is the one that is proposed.',
        columns: [
          {
            columnId: CHOICES.field,
            label: 'Field',
            value: {
              kind: 'choice',
              options: listed.map((rule) => ({
                optionId: rule.fieldId as string,
                label: named(rule),
              })),
            },
          },
          shown(CHOICES.same, 'When this was the same', { kind: 'text' }),
          shown(CHOICES.choice, 'It was chosen', { kind: 'text' }),
          shown(CHOICES.times, 'How often', { kind: 'count', unit: '' }),
          shown(CHOICES.last, 'Last', { kind: 'date' }),
          shown(CHOICES.by, 'By', { kind: 'text' }),
          shown(CHOICES.next, 'Proposed next', { kind: 'yesNo' }),
          ...(about.length
            ? [
                {
                  columnId: CHOICES.about,
                  label: 'About',
                  value: { kind: 'record' as const, typeIds: about },
                  empty: true as const,
                },
              ]
            : []),
        ],
        parts: listed.map((rule) => ({
          partId: choicePartId(rule.fieldId),
          label: named(rule),
          rests: {
            queryIds: [
              ...new Set(
                [
                  rule.entityId as string,
                  ...above(rule).map(({ entityId }) => entityId),
                ].map((id) => types.get(id)!.queryId),
              ),
            ],
            fieldIds: [
              rule.fieldId as string,
              ...above(rule).map(({ fieldId }) => fieldId as string),
            ].filter((id) => !relations.has(id)),
            links: [
              { entityId: rule.entityId as string, fieldId: rule.fieldId },
              ...above(rule),
            ].flatMap(({ entityId, fieldId }) =>
              relations.has(fieldId)
                ? [
                    {
                      queryId: types.get(entityId)!.queryId,
                      relationId: fieldId as string,
                    },
                  ]
                : [],
            ),
          },
        })),
        speaksOf: 'now',
        companies: 'one',
        ...(about.length ? { narrowedBy: [CHOICES.about] } : {}),
        order: [{ columnId: CHOICES.field, direction: 'ascending' }],
        ready: [
          {
            label: 'What was chosen before',
            views: [
              {
                label: 'All',
                columns: [
                  CHOICES.field,
                  CHOICES.same,
                  CHOICES.choice,
                  CHOICES.times,
                  CHOICES.last,
                  CHOICES.by,
                  CHOICES.next,
                ],
              },
            ],
            buttons: [{ label: 'Forget', does: 'forgetChoice' }],
          },
        ],
        limits: { rows: CHOICES_LIMIT, page: 100 },
      },
    ];
  },
});
