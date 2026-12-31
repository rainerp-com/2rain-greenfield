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
export const CHOICES_LIMIT = 50_000;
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

/** A type of a company by its list, and one that every company shares by its
 * own: that one is asked without a company (`shared`). */
const typesNamed = (revision: unknown, entityIds: readonly string[]) => {
  const own = listedTypes(revision, entityIds);
  const lists = new Set(
    designRows(revision, 'queries').flatMap(
      ({ queryId, lifecycle, readModel, legalEntityScope }) =>
        lifecycle !== 'retired' && !readModel && !legalEntityScope
          ? [String(queryId)]
          : [],
    ),
  );
  return new Map<string, { label: string; queryId: string; shared: boolean }>([
    ...own.map((one) => [one.entityId, { ...one, shared: false }] as const),
    ...designRows(revision, 'entities').flatMap((one) => {
      const entityId = String(one.entityId);
      const queryId = `${entityId.replace(':entity.', ':query.')}_list`;
      return one.lifecycle !== 'retired' &&
        entityIds.includes(entityId) &&
        lists.has(queryId)
        ? [
            [
              entityId,
              { label: String(one.label ?? entityId), queryId, shared: true },
            ] as const,
          ]
        : [];
    }),
  ]);
};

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
    /** The records its links name: their names stand in the row. */
    const linked = (rule: StartingValueDeclaration) =>
      [rule.fieldId as string, ...above(rule).map(({ fieldId }) => fieldId)]
        .map((id) => relations.get(id))
        .flatMap((one) => (one ? [designTarget(one.targetEntity)] : []));
    const rules = rememberedRules(revision);
    const types = typesNamed(
      revision,
      rules.flatMap((rule) => [
        rule.entityId as string,
        ...above(rule).map(({ entityId }) => entityId),
        ...linked(rule),
      ]),
    );
    /** Its own list first, whoever has it; the lists of a company beside it, and
     * apart from those the ones that every company shares. */
    const listsOf = (rule: StartingValueDeclaration, shared: boolean) => {
      const own = types.get(rule.entityId as string)!.queryId;
      const others = [
        ...above(rule).map(({ entityId }) => entityId),
        ...linked(rule),
      ].flatMap((id) => {
        const type = types.get(id);
        return type?.shared === shared && type.queryId !== own
          ? [type.queryId]
          : [];
      });
      return [...new Set([...(shared ? [] : [own]), ...others])];
    };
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
            queryIds: listsOf(rule, false),
            readQueryIds: listsOf(rule, true),
            fieldIds: [
              rule.fieldId as string,
              ...above(rule).map(({ fieldId }) => fieldId as string),
              // FIRST-GUESS-1: "Last" tells the day of what was brought in.
              ...(rule.remembers!.day ? [rule.remembers!.day.fieldId] : []),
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
        // A page stands in a company: one of its own lists has to say in which.
        ready: [...types.values()].every(({ shared }) => shared)
          ? []
          : [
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
