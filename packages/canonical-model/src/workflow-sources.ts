/**
 * CODE-FLOW-1: what a company's own workflows let others LIST. `open`: a row is
 * a proposal that waits for a person. `runs`: a row is one step of a run, in
 * words. They are ordinary sources of `engine-sources.ts`: a list, a card, a
 * part of a record page and a button on a row are made from them in Customize
 * like from any other.
 *
 * Both are `judged`: who is told of a row is asked for each row, of the act's
 * own right, the record's own read and all that the run had read before.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import routes from './stock-accounting-routes.json' with { type: 'json' };

const P = 'northstar.workflow';
export const WORKFLOW_SOURCE_PROVIDER = P;
export const WORKFLOW_OPEN_SOURCE = `${P}:source.open`;
export const WORKFLOW_RUNS_SOURCE = `${P}:source.runs`;
export const WORKFLOW_COLUMN = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  act: `${P}:column.act`,
  says: `${P}:column.says`,
  workflow: `${P}:column.workflow`,
  since: `${P}:column.since`,
  run: `${P}:column.run`,
  step: `${P}:column.step`,
  what: `${P}:column.what`,
  who: `${P}:column.who`,
  stands: `${P}:column.stands`,
} as const;
/** How a step of a run stands, by the option of the column. */
export const WORKFLOW_STANDS = {
  done: `${P}:stands.done`,
  waits: `${P}:stands.waits`,
  agreed: `${P}:stands.agreed`,
  declined: `${P}:stands.declined`,
  withdrawn: `${P}:stands.withdrawn`,
  lapsed: `${P}:stands.lapsed`,
  ended: `${P}:stands.ended`,
  stopped: `${P}:stands.stopped`,
  suspended: `${P}:stands.suspended`,
  failed: `${P}:stands.failed`,
} as const;
/** SOURCES-MORE-1: what waits for this person and is no row of the list. */
export const WORKFLOW_ELSEWHERE = {
  one: 'more thing a workflow asks waits for you outside this list, such as in another company',
  many: 'more things that workflows ask wait for you outside this list, such as in another company',
} as const;
const WORKFLOW_APP_ELSEWHERE = {
  one: 'more thing that a workflow or an app asks waits for you outside this list, such as in another company',
  many: 'more things that workflows and apps ask wait for you outside this list, such as in another company',
} as const;
/** The most rows one read goes over; more is a refusal in words. */
export const WORKFLOW_ROWS_LIMIT = 500;

type Row = Readonly<Record<string, unknown>>;
const rowsOf = (revision: unknown, key: string): readonly Row[] => {
  const found = (revision as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as readonly Row[]) : [];
};
const target = (value: unknown) =>
  (value as { readonly targetId?: string } | undefined)?.targetId;

/** The acts the live workflows of a design may propose, each once. */
export const proposedActs = (revision: unknown): readonly string[] => [
  ...new Set(
    rowsOf(revision, 'workflows').flatMap(
      ({ grants }) =>
        (grants as { readonly proposes?: readonly string[] } | undefined)
          ?.proposes ?? [],
    ),
  ),
];
/** The acts that an app of the company may ask a person for, by the roles for
 * apps of a design (`askableActs`). */
export const askedByApps = (revision: unknown): readonly string[] => {
  const named = new Set(
    rowsOf(revision, 'staffRoles').flatMap(
      ({ choices, applicationPermissions }) =>
        Array.isArray(choices) && choices.includes('app')
          ? ((applicationPermissions as readonly string[] | undefined) ?? [])
          : [],
    ),
  );
  return named.size
    ? rowsOf(revision, 'operations').flatMap(
        ({ operationId, permission, lifecycle }) =>
          lifecycle !== 'retired' && named.has(target(permission) ?? '')
            ? [String(operationId)]
            : [],
      )
    : [];
};
/** The record types a row of each source can stand for. `started`: those whose
 * records start a workflow. `acted`: those a proposed act is about, and, where a
 * workflow may do something itself after a yes, those that start it. */
export function flowTypes(revision: unknown): {
  readonly acted: readonly string[];
  readonly started: readonly string[];
} {
  const acts = new Set([...proposedActs(revision), ...askedByApps(revision)]);
  const readsOne = new Map(
    acts.size
      ? rowsOf(revision, 'queries').flatMap((one) =>
          one.queryType === 'get' && one.lifecycle !== 'retired'
            ? [[one.queryId, target(one.sourceEntity)] as const]
            : [],
        )
      : [],
  );
  const each = (types: readonly (string | undefined)[]) =>
    [...new Set(types)].filter((one) => one !== undefined).sort();
  const starts = rowsOf(revision, 'workflows').map(({ trigger, grants }) => ({
    // The one trigger from before the types were named in it is a plain word
    // (ADR-0073 A1): the document that books goods in, as the stock routes say.
    type:
      typeof trigger === 'string'
        ? `northstar.app:entity.${routes.receipt.family}`
        : (trigger as { readonly recordTypeId?: string } | undefined)
            ?.recordTypeId,
    does: !!(grants as { readonly operations?: readonly string[] } | undefined)
      ?.operations?.length,
  }));
  return {
    acted: each([
      ...(acts.size
        ? rowsOf(revision, 'operations').map((one) =>
            acts.has(String(one.operationId))
              ? readsOne.get(target(one.readBack))
              : undefined,
          )
        : []),
      ...starts.map(({ type, does }) => (does ? type : undefined)),
    ]),
    started: each(starts.map(({ type }) => type)),
  };
}

const text = (
  columnId: string,
  label: string,
  empty = true,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  ...(empty && { empty: true as const }),
});
const recordColumns = (
  typeIds: readonly string[],
): readonly EngineColumnDeclaration[] => [
  {
    columnId: WORKFLOW_COLUMN.record,
    label: 'Record',
    value: {
      kind: 'record',
      typeIds,
      title: { columnId: WORKFLOW_COLUMN.title },
    },
  },
  text(WORKFLOW_COLUMN.title, 'Name'),
];

/** The columns of a source, its records being of these types. */
export const workflowColumns = (
  sourceId: string,
  typeIds: readonly string[],
  /** An app asks here too, also for a record that is not there yet. */
  apps = false,
): readonly EngineColumnDeclaration[] =>
  sourceId === WORKFLOW_OPEN_SOURCE
    ? [
        ...recordColumns(typeIds).map((one) =>
          apps ? { ...one, empty: true as const } : one,
        ),
        text(WORKFLOW_COLUMN.act, 'What it would do', false),
        text(
          WORKFLOW_COLUMN.says,
          apps ? 'What it says' : 'What the workflow says',
        ),
        text(
          WORKFLOW_COLUMN.workflow,
          apps ? 'Workflow or app' : 'Workflow',
          false,
        ),
        {
          columnId: WORKFLOW_COLUMN.since,
          label: 'Since',
          value: { kind: 'instant' as const },
        },
      ]
    : [
        ...recordColumns(typeIds),
        text(WORKFLOW_COLUMN.workflow, 'Workflow', false),
        text(WORKFLOW_COLUMN.run, 'Run', false),
        {
          columnId: WORKFLOW_COLUMN.since,
          label: 'When',
          value: { kind: 'instant' as const },
        },
        {
          columnId: WORKFLOW_COLUMN.step,
          label: 'Step',
          value: { kind: 'count' as const, unit: 'steps' },
        },
        text(WORKFLOW_COLUMN.what, 'What', false),
        text(WORKFLOW_COLUMN.who, 'Who'),
        {
          columnId: WORKFLOW_COLUMN.stands,
          label: 'How it stands',
          value: {
            kind: 'choice' as const,
            options: [
              { optionId: WORKFLOW_STANDS.done, label: 'Done' },
              { optionId: WORKFLOW_STANDS.waits, label: 'Waits' },
              { optionId: WORKFLOW_STANDS.agreed, label: 'Agreed' },
              { optionId: WORKFLOW_STANDS.declined, label: 'Declined' },
              {
                optionId: WORKFLOW_STANDS.withdrawn,
                label: 'Taken back',
              },
              {
                optionId: WORKFLOW_STANDS.lapsed,
                label: 'Can no longer be answered',
              },
              { optionId: WORKFLOW_STANDS.ended, label: 'Ended' },
              {
                optionId: WORKFLOW_STANDS.stopped,
                label: 'Stopped by a person',
              },
              {
                optionId: WORKFLOW_STANDS.suspended,
                label: 'Stopped, because your design changed',
              },
              { optionId: WORKFLOW_STANDS.failed, label: 'Failed' },
            ],
          },
        },
      ];

registerEngineSourceProvider({
  provider: P,
  sources(revision): readonly EngineSourceDeclaration[] {
    const apps = askedByApps(revision).length > 0;
    if (!apps && !rowsOf(revision, 'workflows').length) return [];
    const waits = apps
      ? 'Asked by a workflow or an app'
      : 'Proposed by a workflow';
    const listOf = new Map(
      rowsOf(revision, 'queries').flatMap((one) =>
        one.queryType === 'list' && one.lifecycle !== 'retired'
          ? [[target(one.sourceEntity), String(one.queryId)] as const]
          : [],
      ),
    );
    const labels = new Map(
      rowsOf(revision, 'entities').map((one) => [
        String(one.entityId),
        String(one.label),
      ]),
    );
    const types = flowTypes(revision);
    const parts = (of: readonly string[]) =>
      of.flatMap((entityId) => {
        const list = listOf.get(entityId);
        return list
          ? [
              {
                partId: entityId,
                label: labels.get(entityId) ?? entityId,
                rests: { queryIds: [list], fieldIds: [] },
              },
            ]
          : [];
      });
    const acted = parts(types.acted);
    const started = parts(types.started);
    const typeIds = (of: readonly { readonly partId: string }[]) =>
      of.map(({ partId }) => partId);
    const common = {
      standsFor: { columnId: WORKFLOW_COLUMN.record },
      speaksOf: 'now' as const,
      companies: 'one' as const,
      judged: true as const,
      ownStep: true as const,
      narrowedBy: [WORKFLOW_COLUMN.record],
      limits: { rows: WORKFLOW_ROWS_LIMIT },
    };
    return [
      ...(acted.length
        ? [
            {
              ...common,
              sourceId: WORKFLOW_OPEN_SOURCE,
              label: waits,
              row: apps
                ? 'One act that a workflow or an app of your own asks for and that waits for a person.'
                : 'One act that a workflow of your own has prepared and that waits for a person.',
              columns: workflowColumns(
                WORKFLOW_OPEN_SOURCE,
                typeIds(acted),
                apps,
              ),
              parts: acted,
              elsewhere: apps ? WORKFLOW_APP_ELSEWHERE : WORKFLOW_ELSEWHERE,
              order: [
                {
                  columnId: WORKFLOW_COLUMN.since,
                  direction: 'ascending' as const,
                },
              ],
              // BATCH-286: answered beside the row, as on the record's page.
              ready: [
                {
                  label: waits,
                  views: [
                    {
                      label: 'Waiting for an answer',
                      columns: [
                        WORKFLOW_COLUMN.title,
                        WORKFLOW_COLUMN.act,
                        WORKFLOW_COLUMN.says,
                        WORKFLOW_COLUMN.workflow,
                        WORKFLOW_COLUMN.since,
                      ],
                      sort: [
                        {
                          column: WORKFLOW_COLUMN.since,
                          direction: 'ascending' as const,
                        },
                      ],
                    },
                  ],
                  buttons: [
                    { label: 'Say yes', does: 'sayYes' },
                    { label: 'Say no', does: 'sayNo' },
                  ],
                },
              ],
            },
          ]
        : []),
      ...(started.length
        ? [
            {
              ...common,
              sourceId: WORKFLOW_RUNS_SOURCE,
              label: 'What your workflows did',
              row: 'One step of a run of a workflow of your own.',
              columns: workflowColumns(WORKFLOW_RUNS_SOURCE, typeIds(started)),
              parts: started,
              together: { columnId: WORKFLOW_COLUMN.run },
              order: [
                {
                  columnId: WORKFLOW_COLUMN.since,
                  direction: 'descending' as const,
                },
                {
                  columnId: WORKFLOW_COLUMN.step,
                  direction: 'ascending' as const,
                },
              ],
            },
          ]
        : []),
    ];
  },
});

/**
 * The record types of a workflow of which nobody can answer yet what it asks:
 * neither on their own pages, shown there with a button to say yes, nor beside
 * the rows of a list of what is proposed, which tells of all of them.
 */
export function unshownFlowTypes(
  revision: unknown,
  workflow: unknown,
): readonly string[] {
  const { acted } = flowTypes({
    ...(revision as Row),
    workflows: [workflow],
  });
  const surfaces = rowsOf(revision, 'surfaces').filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );
  const says = (page: Row) =>
    rowsOf(page, 'popupActions').some(
      ({ status, target: does }) =>
        status === 'active' &&
        (does as { readonly action?: string }).action === 'sayYes',
    );
  if (
    !acted.length ||
    surfaces.some(
      (page) =>
        (
          page.list as
            { readonly source?: { readonly sourceId?: string } } | undefined
        )?.source?.sourceId === WORKFLOW_OPEN_SOURCE && says(page),
    )
  )
    return [];
  const typeOf = new Map(
    rowsOf(revision, 'queries').map((one) => [
      one.queryId,
      target(one.sourceEntity),
    ]),
  );
  const shown = new Set(
    surfaces.flatMap((page) => {
      const parts = rowsOf(page, 'layouts').flatMap(({ body }) =>
        rowsOf(body, 'parts'),
      );
      const tells = parts.some((part) =>
        rowsOf(part, 'entries').some(
          ({ source }) => source === WORKFLOW_OPEN_SOURCE,
        ),
      );
      const answers = says(page);
      const type = typeOf.get(target(page.dataSource));
      return tells && answers && type ? [type] : [];
    }),
  );
  return acted.filter((type) => !shown.has(type));
}
