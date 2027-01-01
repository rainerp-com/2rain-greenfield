import {
  isTreeSource,
  TREE_COLUMNS,
  TREE_PROVIDER,
  TREE_WAYS,
  treeSourceId,
} from '../../../../packages/canonical-model/src/record-tree-level-source.js';
import {
  pinnedRecordTrees,
  type BoundRecordTree,
} from '../../../../packages/canonical-model/src/record-tree.js';
import type {
  PartWay,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import {
  registerEngineSourceReader,
  type EngineRecordAt,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { listOfType } from '../../../../packages/postgres-provider/src/record-choices.js';
import type {
  RecordTreeLevels,
  TreeRecord,
} from '../../../../packages/postgres-provider/src/record-tree-level.js';
import { parsePinnedOperationCatalog } from '../../../../packages/runtime/src/semantic-operation-gateway.js';
import { linkedStart } from '../linked-start.js';
import { treeScopeParameters } from '../list-declaration.js';
import { composed } from './composed.js';
import { named, notTold, row } from './rows.js';

/**
 * RECORD-TREE-3: what stands under the record of a page. Which rows are open
 * stands in the address, so a level is read only when somebody opened it, and
 * a row below one that is not shown is never read at all.
 */
type Row = RecordPartAnswer['rows'][number];
type Placed = Pick<TreeRecord, 'company'> & {
  readonly entityId: string;
  readonly recordId: string;
  readonly archived: boolean;
};

/** Said each time, whether it is so or not. */
export const TREE_MAY_BE_MORE = 'There may be others that you may not open.';
export const TREE_KEPT = 'Something you may not open';
const NOTHING = 'Nothing that you may open stands here.';
/** Rows one page holds open at a time. */
const MOST_OPEN = 40;
const PAGE = 50;
const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;

/** What the address says of one tree: which rows are open, and from where a
 * level is shown. */
interface Turned {
  readonly open: ReadonlySet<string>;
  readonly from: ReadonlyMap<string, number>;
  readonly archived: boolean;
}
const OPEN = 'open:';
const FROM = 'from:';
const ALL = 'archived:';
function readTurned(query: URLSearchParams, source: string): Turned {
  const said = (name: string) => (query.get(name + source) ?? '').split(',');
  return {
    open: new Set(
      said(OPEN)
        .filter((one) => ID.test(one))
        .slice(0, MOST_OPEN),
    ),
    from: new Map(
      said(FROM).flatMap((one): [string, number][] => {
        const [id = '', page = ''] = one.split('.');
        return ID.test(id) && /^[1-9]\d{0,3}$/u.test(page)
          ? [[id, Number(page)]]
          : [];
      }),
    ),
    archived: query.get(ALL + source) === 'yes',
  };
}
/** The address with this tree turned so, and the other trees as they are. */
function turnedTo(
  query: URLSearchParams,
  source: string,
  { open, from, archived }: Turned,
): Readonly<Record<string, string>> {
  const all = Object.fromEntries(
    [...query].filter(
      ([name]) =>
        [OPEN, FROM, ALL].some((mark) => name.startsWith(mark)) &&
        !name.endsWith(`:${source}`),
    ),
  );
  return {
    ...all,
    ...(open.size && { [OPEN + source]: [...open].join(',') }),
    ...(from.size && {
      [FROM + source]: [...from]
        .map(([id, page]) => `${id}.${String(page)}`)
        .join(','),
    }),
    ...(archived && { [ALL + source]: 'yes' }),
  };
}

export async function treeAnswer(
  at: EngineRecordAt,
  trees: RecordTreeLevels,
  tree: BoundRecordTree,
): Promise<RecordPartAnswer> {
  const { view, record, query, names, page } = at;
  const { operationGateway, linkChanges } = composed(at);
  const source = treeSourceId(tree.treeId);
  const turned = readTurned(query, source);
  /** The company of a record that has none of its own to say: the one the page
   * is open for, or the one the person works in. */
  const acting = at.company ?? at.companies[0] ?? at.working;

  const once = <T>(work: (key: string) => Promise<T>) => {
    const known = new Map<string, Promise<T>>();
    return (key: string) => {
      const found = known.get(key) ?? work(key);
      known.set(key, found);
      return found;
    };
  };
  const creates = new Map(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (op) =>
        op.lifecycle === 'active' &&
        'effect' in op &&
        op.effect.kind === 'createRecordEffect'
          ? [[op.effect.entity.targetId, op.operationId] as const]
          : [],
    ),
  );
  const key = (entityId: string, company: string | null) =>
    `${entityId} ${company ?? ''}`;
  const mayAdd = once(async (asked) => {
    const [entityId = '', company] = asked.split(' ');
    const operation = creates.get(entityId);
    return (
      operation !== undefined &&
      operationGateway !== undefined &&
      (await operationGateway
        .previewTaskEligibility(view as never, [operation], company || null)
        .catch(() => 'ineligible')) === 'eligible'
    );
  });
  const mayMove = once(async (asked) => {
    const [entityId = '', company] = asked.split(' ');
    for (const { from, relationId } of tree.links)
      if (
        from === entityId &&
        (await linkChanges
          ?.may(view as never, entityId, company || null, relationId)
          .catch(() => false))
      )
        return true;
    return false;
  });

  /** "Add below" of one record: a form for each kind of place under it. */
  const adds = async (one: Placed): Promise<PartWay[]> => {
    const into = tree.links.filter(({ to }) => to === one.entityId);
    const ways: PartWay[] = [];
    if (one.archived) return ways;
    for (const { from, relationId } of into)
      if (await mayAdd(key(from, one.company ?? acting))) {
        const several = into.filter((other) => other.from === from).length > 1;
        const link = names.link(relationId);
        ways.push({
          wayId: TREE_WAYS.add,
          label: 'Add below',
          to: page.typeLabel(from) + (several && link ? ` (${link})` : ''),
          opens: { form: from },
          with: linkedStart({ [relationId]: one.recordId }),
          ...(one.company && { company: one.company }),
        });
      }
    return ways;
  };

  const companyType = `${record.entityId.split(':')[0]!}:entity.legal_entity`;
  const companyName = once((company) =>
    page.nameOf(companyType, company, company).catch(() => null),
  );

  const rows: Row[] = [];
  const opensMore = (entityId: string) =>
    tree.links.some(({ to }) => to === entityId);
  const told = async (
    { record: one, relationId, company }: TreeRecord,
    level: number,
    /** It stands in one that is kept from them: by what link says of which kind. */
    inKept = false,
  ) => {
    const placed = {
      entityId: one.entityId,
      recordId: one.recordId,
      company,
      archived: one.archived,
    };
    const title = names.title(one);
    const open = turned.open.has(one.recordId);
    const without = new Set(turned.open);
    without.delete(one.recordId);
    rows.push({
      ...row(
        TREE_COLUMNS,
        one.recordId,
        [
          {
            text: title,
            record: {
              entityId: one.entityId,
              recordId: one.recordId,
              ...(company && { company }),
            },
          },
          page.typeLabel(one.entityId),
          inKept ? null : (names.link(relationId) ?? null),
        ],
        [
          // One of another company than this person works in says so.
          ...(company && company !== acting
            ? [(await companyName(company)) ?? 'Another company']
            : []),
          ...(one.archived ? ['Archived'] : []),
        ],
      ),
      called: title,
      ways: [
        ...(await adds(placed)),
        ...(!one.archived &&
        (await mayMove(key(one.entityId, company ?? acting)))
          ? [
              {
                wayId: TREE_WAYS.move,
                label: 'Move',
                opens: {
                  act: 'changeLink',
                  on: { entityId: one.entityId, recordId: one.recordId },
                },
                ...(company && { company }),
              },
            ]
          : []),
      ],
      stands: {
        level,
        ...(opensMore(one.entityId) && {
          turn: {
            open,
            with: turnedTo(query, source, {
              ...turned,
              open: open ? without : new Set([...turned.open, one.recordId]),
            }),
          },
        }),
      },
    });
    if (open && opensMore(one.entityId)) await below(placed, level + 1);
  };
  const line = (rowId: string, level: number, says: string) =>
    rows.push({ rowId, cells: {}, say: [says], stands: { level } });

  let archived = 0;
  let withheld = false;
  const met = new Set<string>();
  const below = async (one: Placed, level: number): Promise<void> => {
    // A loop is never stored; were there one, it would end here.
    if (met.has(one.recordId)) return;
    met.add(one.recordId);
    const at50 = turned.from.get(one.recordId) ?? 0;
    const found = await trees.level(view, {
      treeId: tree.treeId,
      entityId: one.entityId,
      recordId: one.recordId,
      company: one.company,
      from: at50 * PAGE,
      archived: turned.archived,
    });
    if (found === 'withheld') withheld = true;
    if (!found || found === 'withheld') return;
    archived += found.archived;
    for (const next of found.rows) await told(next, level);
    const pageAt = (to: number) => {
      const from = new Map(turned.from);
      if (to) from.set(one.recordId, to);
      else from.delete(one.recordId);
      return turnedTo(query, source, { ...turned, from });
    };
    const pages: PartWay[] = [
      ...(at50
        ? [
            {
              wayId: `${TREE_PROVIDER}:way.before`,
              label: `Show the ${String(PAGE)} before these`,
              opens: 'thisPage' as const,
              with: pageAt(at50 - 1),
            },
          ]
        : []),
      ...(found.more
        ? [
            {
              wayId: `${TREE_PROVIDER}:way.after`,
              label: `Show the next ${String(PAGE)}`,
              opens: 'thisPage' as const,
              with: pageAt(at50 + 1),
            },
          ]
        : []),
    ];
    if (pages.length)
      rows.push({
        rowId: `pages:${one.recordId}`,
        cells: {},
        stands: { level, pages },
      });
    if (found.behind.rows.length) {
      rows.push({
        ...row(TREE_COLUMNS, `kept:${one.recordId}`, [TREE_KEPT]),
        stands: { level },
      });
      const titled = found.behind.rows
        .map((next) => ({ next, title: names.title(next.record) }))
        .sort((a, b) => a.title.localeCompare(b.title, 'en'));
      for (const { next } of titled) await told(next, level + 1, true);
      if (found.behind.more)
        line(
          `kept-more:${one.recordId}`,
          level + 1,
          `The first ${String(PAGE)} are shown. The others are in the lists of everything under this.`,
        );
    }
    if (!found.rows.length && !found.behind.rows.length && !at50)
      line(`none:${one.recordId}`, level, NOTHING);
  };

  const own: Placed = {
    entityId: record.entityId,
    recordId: record.recordId,
    company: at.company,
    archived: record.archived,
  };
  await below(own, 1);
  if (withheld) return notTold(source, 'withheld');

  const top = listOfType(view, record.entityId);
  const lists = top
    ? await trees.listsUnder(view, {
        treeId: tree.treeId,
        entityId: record.entityId,
        company: acting,
      })
    : [];
  const listed = (wayId: string, before: string, by: boolean): PartWay[] =>
    lists
      .filter((one) => (one.by !== undefined) === by)
      .map(({ entityId, by: link }, k) => ({
        wayId,
        label:
          page.typeLabel(entityId) +
          (link && names.link(link) ? ` (${names.link(link)!})` : ''),
        ...(k === 0 && { before }),
        opens: { list: entityId, ...(link && { shows: link }) },
        with: treeScopeParameters({
          treeId: tree.treeId,
          queryId: top!.queryId,
          recordId: record.recordId,
          ...(link && { relationId: link }),
        }),
      }));
  return {
    source,
    columns: named(TREE_COLUMNS),
    rows,
    say: [
      ...(archived
        ? [
            `${String(archived)} archived ${archived === 1 ? 'one is' : 'ones are'} not shown.`,
          ]
        : []),
      TREE_MAY_BE_MORE,
    ],
    ways: [
      ...(await adds(own)),
      ...listed(TREE_WAYS.under, 'Everything under this', false),
      ...listed(TREE_WAYS.naming, 'What names something under this', true),
      ...(archived
        ? [
            {
              wayId: TREE_WAYS.archived,
              label: 'Show archived ones too',
              opens: 'thisPage' as const,
              with: turnedTo(query, source, { ...turned, archived: true }),
            },
          ]
        : []),
    ],
  };
}

registerEngineSourceReader({
  provider: TREE_PROVIDER,
  recordSources: isTreeSource,
  record: async (at, wants) => {
    const { recordTrees } = composed(at);
    if (!recordTrees) return [];
    const { entityId } = at.record;
    return Promise.all(
      pinnedRecordTrees(at.view.projections.surface.payload)
        .filter(
          ({ treeId, links }) =>
            wants(treeSourceId(treeId)) &&
            links.some(({ to }) => to === entityId),
        )
        .map((tree) => treeAnswer(at, recordTrees, tree)),
    );
  },
});
