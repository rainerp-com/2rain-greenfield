/**
 * RECORD-TREE-5: figures from below, "with everything under it". For every type
 * in whose records something may stand (`record-tree.ts`): each number field of
 * the types under it, the hours people clocked there, and what the books hold as
 * their cost. A company picks one
 * like any other figure of the catalogue. No type, field or tree is named here,
 * and a design without a tree declares nothing.
 *
 * A sum tells of every record in it. So it rests on the whole list of each type
 * it goes through, and on the field itself: whoever is kept to their own of one
 * of them is told that it is not shown, never a smaller figure.
 */
import { companyListOf } from './company-lists.js';
import { localType } from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineFigureDeclaration,
  type EngineRests,
} from './engine-sources.js';
import { listConditionValues } from './list-conditions.js';
import { active, rows, target, type Json } from './record-fact.js';
import { unitWord } from './record-sources.js';
import { bindRecordTrees, type BoundRecordTree } from './record-tree.js';
import { dayClockEntities, isTimeEntriesRead } from './time-clock.js';

const P = 'northstar.under';
export const UNDER_PROVIDER = P;
/** Records one read goes through; beyond it nothing is told. */
export const UNDER_LIMIT = 200_000;

const local = (id: string) => id.slice(id.search(/[:.][^:.]*$/u) + 1);
/** `what`: a field by its ID, or one of the two that are no field. */
export const underFigureId = (
  treeId: string,
  entityId: string,
  what: string,
): string =>
  `${P}:figure.${local(treeId)}.${localType(entityId)}.${what === 'hours' || what === 'cost' ? what : `of.${local(what)}`}`;
/** What stands beside one of them: each has its own, for a list may show two. */
export const underBeside = (figureId: string) => ({
  currency: `${figureId}.currency`,
  note: `${figureId}.note`,
});

/** What the reader of a figure needs of its design. */
export interface UnderDetail {
  /** The part of the tree the sum goes through, its links alone. */
  readonly tree: BoundRecordTree;
  /** What is added up, one of the three: a field, the clocks, the costs. */
  readonly field?: {
    readonly entityId: string;
    readonly fieldId: string;
    readonly currencyFieldId?: string;
  };
  readonly clocks?: readonly {
    readonly entityId: string;
    readonly queryId: string;
  }[];
  readonly costs?: readonly { readonly entityId: string }[];
}

/** The types that can stand under one, at any depth; itself where it can. */
function typesUnder(tree: BoundRecordTree, top: string): ReadonlySet<string> {
  const under = new Set<string>();
  const open = [top];
  for (let at = open.pop(); at !== undefined; at = open.pop())
    for (const { from, to } of tree.links)
      if (to === at && !under.has(from)) {
        under.add(from);
        open.push(from);
      }
  return under;
}
/** The tree between a type and those below it that are counted: another branch
 * says nothing of the sum, so no right to it is asked. */
function between(
  tree: BoundRecordTree,
  top: string,
  counted: ReadonlySet<string>,
): BoundRecordTree {
  const under = typesUnder(tree, top);
  const leads = (entityId: string) =>
    counted.has(entityId) ||
    [...typesUnder(tree, entityId)].some((id) => counted.has(id));
  return {
    ...tree,
    links: tree.links.filter(
      ({ from, to }) =>
        under.has(from) && leads(from) && (to === top || under.has(to)),
    ),
  };
}

/** The list by which the records of a type are read: the company's own, or that
 * of a type which all companies share. */
function listOf(
  def: unknown,
  entityId: string,
): { readonly id: string; readonly shared: boolean } | undefined {
  const own = companyListOf(def, entityId, true);
  if (own !== undefined) return { id: own, shared: false };
  const lists = rows(def, 'queries').filter(
    (query) =>
      active(query) &&
      query.queryType === 'list' &&
      query.tier === 'q0' &&
      !query.readModel &&
      !query.legalEntityScope &&
      target(query.sourceEntity) === entityId,
  );
  const named = entityId.replace(':entity.', ':query.') + '_list';
  const found = lists.find(({ queryId }) => queryId === named) ?? lists[0];
  return found && { id: String(found.queryId), shared: true };
}

/** The number fields of a type that a sum can be made of. An amount whose
 * currency another record says is none: two currencies could not be told apart.
 * Nor is a bare number of ours, which the design does not say the currency or
 * unit of: a limit may be in the currency of its customer, a level in the unit of
 * its item. What a number the company added stands for is the company's to know. */
function numbersOf(def: unknown, entityId: string) {
  const known = new Map(
    rows(def, 'fields').map((field) => [String(field.fieldId), field]),
  );
  return listConditionValues(
    def as Parameters<typeof listConditionValues>[0],
    entityId,
    [],
  ).flatMap(({ operand, label, kind, currency }) => {
    const field =
      operand.kind === 'field' ? known.get(operand.fieldId) : undefined;
    if (!field || !(kind === 'number' || (kind === 'money' && currency)))
      return [];
    const { baseUnit } = field.fieldType as Json;
    const bare = kind === 'number' && !baseUnit;
    if (bare && !String(field.fieldId).includes(':field.custom_')) return [];
    return [
      {
        fieldId: String(field.fieldId),
        label,
        currency: kind === 'money' ? currency : undefined,
        unit: unitWord(def, baseUnit ? target(baseUnit) : undefined),
        bare,
      },
    ];
  });
}

/** The read of one record by which the books know a type they keep costs of
 * (`ledgerCostObjectCatalog`): its right is asked by the ledger's own function,
 * which calls a record by a text of that read and tells nothing without one. */
function costReadOf(def: unknown, entityId: string): string | undefined {
  const texts = new Set(
    rows(def, 'fields').flatMap((field) =>
      target(field.entity) === entityId &&
      (field.fieldType as Json).kind === 'textFieldType'
        ? [String(field.fieldId)]
        : [],
    ),
  );
  const found = rows(def, 'queries').find(
    (query) =>
      active(query) &&
      query.queryType === 'get' &&
      query.tier === 'q0' &&
      !query.readModel &&
      target(query.sourceEntity) === entityId &&
      (query.legalEntityScope as Json | undefined)?.cardinality ===
        'exactlyOne',
  );
  return found &&
    rows(found, 'selections').some(({ field }) => texts.has(target(field)))
    ? String(found.queryId)
    : undefined;
}

/** Of a number without a unit: whoever approves decides whether it adds up. */
const BARE =
  '. It is a number without a unit: added up it says something only where every record counts the same thing, never for a year, a grade or a percentage';
const EACH = 'the record itself and all that stands under it, at any depth';
const ARCHIVED =
  'Archived records count as well, and how much is on them is said beside it. Whoever may not see every record in it is told nothing';

function figuresOf(revision: unknown): EngineFigureDeclaration[] {
  const trees = bindRecordTrees(revision);
  if (!trees.length) return [];
  const labels = new Map(
    rows(revision, 'entities').map((one) => [
      String(one.entityId),
      String(one.label),
    ]),
  );
  const days = dayClockEntities(revision);
  const clocks = new Map(
    rows(revision, 'queries').flatMap((query) =>
      active(query) &&
      isTimeEntriesRead(query) &&
      // The day's own clock is never the time on a job: it would count twice.
      !days.has(target(query.sourceEntity))
        ? [[target(query.sourceEntity), String(query.queryId)] as const]
        : [],
    ),
  );
  const costs = new Map(
    rows(revision, 'costObjects').flatMap(({ entityId }) => {
      const read = costReadOf(revision, String(entityId));
      return read === undefined ? [] : [[String(entityId), read] as const];
    }),
  );
  const lists = new Map<string, ReturnType<typeof listOf>>();
  const list = (entityId: string) => {
    if (!lists.has(entityId)) lists.set(entityId, listOf(revision, entityId));
    return lists.get(entityId);
  };
  return trees.flatMap((tree) => {
    const where = trees.length > 1 ? ` (${tree.label})` : '';
    const tops = [...new Set(tree.links.map(({ to }) => to))].sort();
    return tops.flatMap((top) => {
      const under = typesUnder(tree, top);
      const figure = (
        what: string,
        counted: ReadonlySet<string>,
        more: Pick<
          EngineFigureDeclaration,
          'label' | 'value' | 'about' | 'judged'
        > & {
          readonly currency?: EngineColumnDeclaration;
          readonly rests: Partial<EngineRests>;
          readonly detail: Omit<UnderDetail, 'tree'>;
        },
      ): EngineFigureDeclaration[] => {
        const part = between(tree, top, counted);
        const types = [
          ...new Set([top, ...part.links.map(({ from }) => from)]),
        ].sort();
        const read = types.flatMap((one) => list(one) ?? []);
        // A type nobody can list is no right that could be asked.
        if (read.length < types.length) return [];
        const figureId = underFigureId(tree.treeId, top, what);
        const { note } = underBeside(figureId);
        // No longer ID than the catalogue takes; it is then not offered.
        if (
          Math.max(
            ...Object.values(underBeside(figureId)).map((id) => id.length),
          ) > 180
        )
          return [];
        return [
          {
            figureId,
            ofTypeId: top,
            label: `${more.label}, with everything under it${where}`,
            about: `${more.about!}. ${ARCHIVED}`,
            value: more.value,
            beside: [
              ...(more.currency ? [more.currency] : []),
              {
                columnId: note,
                label: 'What to know of it',
                value: { kind: 'text' },
                empty: true,
              },
            ],
            note: { columnId: note },
            rests: {
              queryIds: read.map(({ id }) => id),
              // A person sees the rows of their own list alone; of what is added
              // up they have to see every record.
              wholeQueryIds: types.flatMap((one) =>
                one === top && !under.has(top) ? [] : list(one)!.id,
              ),
              // Of a type every company shares, the right to the list itself: a
              // tick, a name or a right in one company would tell what stands
              // where.
              sharedQueryIds: read.flatMap(({ id, shared }) =>
                shared ? [id] : [],
              ),
              fieldIds: more.rests.fieldIds ?? [],
              ...(more.rests.readQueryIds && {
                readQueryIds: more.rests.readQueryIds,
              }),
              links: part.links.map(({ relationId, from }) => ({
                queryId: list(from)!.id,
                relationId,
              })),
            },
            ...(more.judged && { judged: true }),
            known: 'every',
            overlaps: true,
            speaksOf: 'now',
            limits: { rows: UNDER_LIMIT },
            detail: { ...more.detail, tree: part } satisfies UnderDetail,
          },
        ];
      };
      const types = [...new Set([top, ...under])].sort();
      const clocked = types.filter((one) => clocks.has(one));
      const collecting = types.filter((one) => costs.has(one));
      /** Money of which each record says its own currency. */
      const inCurrencyOf = (what: string) => {
        const { currency } = underBeside(underFigureId(tree.treeId, top, what));
        return {
          value: { kind: 'money', currency: { columnId: currency } },
          currency: {
            columnId: currency,
            label: 'Currency',
            value: { kind: 'text' },
            empty: true,
          },
        } as const;
      };
      return [
        // Of a type under which nobody clocks in, its own hours are the figure
        // of the time engine already.
        ...(clocked.some((one) => under.has(one))
          ? figure('hours', new Set(clocked), {
              label: 'Hours clocked',
              about: `the hours people were clocked in on ${EACH}, without a clock that still runs and without the clock of a whole day. No wage or cost is shown`,
              value: { kind: 'quantity', unit: 'h' },
              rests: { readQueryIds: clocked.map((one) => clocks.get(one)!) },
              detail: {
                clocks: clocked.map((entityId) => ({
                  entityId,
                  queryId: clocks.get(entityId)!,
                })),
              },
            })
          : []),
        ...(collecting.some((one) => under.has(one))
          ? figure('cost', new Set(collecting), {
              label: 'Cost in the books',
              about: `what the books hold as the cost of ${EACH}. Labour that is not posted is not in it, and it says how much stock was taken whose cost is not in the books yet`,
              ...inCurrencyOf('cost'),
              rests: {
                readQueryIds: collecting.map((one) => costs.get(one)!),
              },
              // Who may read the journals is the ledger's own to say.
              judged: true,
              detail: {
                costs: collecting.map((entityId) => ({ entityId })),
              },
            })
          : []),
        ...[...under].sort().flatMap((entityId) =>
          numbersOf(revision, entityId).flatMap(
            ({ fieldId, label, currency, unit, bare }) => {
              const by = currency?.kind === 'stored' ? currency.by : undefined;
              const of = labels.get(entityId) ?? entityId;
              return figure(fieldId, new Set([entityId]), {
                label: entityId === top ? label : `${of}: ${label}`,
                about: `“${label}” of all “${of}” added up, over ${EACH}${bare ? BARE : ''}`,
                ...(by !== undefined
                  ? inCurrencyOf(fieldId)
                  : {
                      value:
                        currency?.kind === 'fixed'
                          ? { kind: 'money', currency: currency.code }
                          : { kind: 'quantity', unit },
                    }),
                rests: {
                  fieldIds: [fieldId, ...(by === undefined ? [] : [by])],
                },
                detail: {
                  field: {
                    entityId,
                    fieldId,
                    ...(by !== undefined && { currencyFieldId: by }),
                  },
                },
              });
            },
          ),
        ),
      ];
    });
  });
}

registerEngineSourceProvider({ provider: P, figures: figuresOf });
