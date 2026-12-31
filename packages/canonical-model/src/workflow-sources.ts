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
import type { Condition } from './condition.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { columnIs } from './clock-source.js';
import routes from './stock-accounting-routes.json' with { type: 'json' };

const P = 'northstar.workflow';
export const WORKFLOW_SOURCE_PROVIDER = P;
export const WORKFLOW_OPEN_SOURCE = `${P}:source.open`;
export const WORKFLOW_RUNS_SOURCE = `${P}:source.runs`;
/** START-1: a row is one run that failed. */
export const WORKFLOW_FAILED_SOURCE = `${P}:source.failed`;
/** ASK-PERSON-1: the part of `open` with the questions to the person looking.
 * They are of no record type, and nobody else is told of them. */
export const WORKFLOW_ASKS_PART = `${P}:part.asks`;
/** AI-SEND-1: the part of `open` with the messages to the person looking, by
 * the step `send`. They wait for no answer but that they were read. */
export const WORKFLOW_TELLS_PART = `${P}:part.messages`;
export const WORKFLOW_COLUMN = {
  record: `${P}:column.record`,
  sort: `${P}:column.sort`,
  title: `${P}:column.title`,
  act: `${P}:column.act`,
  says: `${P}:column.says`,
  workflow: `${P}:column.workflow`,
  asker: `${P}:column.asker`,
  since: `${P}:column.since`,
  run: `${P}:column.run`,
  step: `${P}:column.step`,
  what: `${P}:column.what`,
  who: `${P}:column.who`,
  stands: `${P}:column.stands`,
  yours: `${P}:column.yours`,
  owner: `${P}:column.owner`,
  goesOn: `${P}:column.goes_on`,
} as const;
/** AI-SEND-1: what a row of `open` is, by the option of the column. */
export const WORKFLOW_SORTS = {
  act: `${P}:sort.act`,
  question: `${P}:sort.question`,
  message: `${P}:sort.message`,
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
/** START-1: the runs that a clock began without a record. */
export const WORKFLOW_CLOCK_PART = `${P}:part.clock`;
/** Said of the person looking, as in `clock-source.ts`. */
export const WORKFLOW_YOURS = {
  yours: `${P}:yours.yours`,
  others: `${P}:yours.others`,
} as const;
/** SOURCES-MORE-1: what waits for this person and is no row of the list. */
export const WORKFLOW_ELSEWHERE = {
  one: 'more thing waits for you outside this list, such as in another company',
  many: 'more things wait for you outside this list, such as in another company',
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
/** The record type an act is pressed on, where it reads back another: a slip is
 * made on the record whose lines it takes. */
export const actedElsewhere = (operation: unknown): string | null => {
  const { lineStock } = operation as {
    readonly lineStock?: { readonly host?: { readonly entity?: string } };
  };
  return lineStock?.host?.entity ?? null;
};
/** STANDING-YES-1: an act of an engine is about the types that have it, and the
 * catalogue knows them. It reads this file, so it says so when it loads. */
let typesOfActs: (
  revision: unknown,
  acts: ReadonlySet<string>,
) => readonly string[] = () => [];
export const engineActTypes = (say: typeof typesOfActs): void => {
  typesOfActs = say;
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
        : ((trigger as { readonly each?: { readonly recordTypeId?: string } })
            ?.each?.recordTypeId ??
          (trigger as { readonly recordTypeId?: string } | undefined)
            ?.recordTypeId),
    does: !!(grants as { readonly operations?: readonly string[] } | undefined)
      ?.operations?.length,
  }));
  return {
    acted: each([
      ...(acts.size
        ? rowsOf(revision, 'operations').map((one) =>
            acts.has(String(one.operationId))
              ? (actedElsewhere(one) ?? readsOne.get(target(one.readBack)))
              : undefined,
          )
        : []),
      ...typesOfActs(revision, acts),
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

/** What a source of rows about records says of them. */
const RECORDS = {
  standsFor: { columnId: WORKFLOW_COLUMN.record },
  narrowedBy: [WORKFLOW_COLUMN.record],
};

/** The columns of a source, its records being of these types. */
export const workflowColumns = (
  sourceId: string,
  typeIds: readonly string[],
  /** Of what waits: whether a workflow may propose something here. One that the
   * clock starts may do so about no record type (START-1). */
  flows = typeIds.length > 0,
  /** An app asks here too, also for a record that is not there yet. */
  apps = false,
): readonly EngineColumnDeclaration[] =>
  sourceId === WORKFLOW_FAILED_SOURCE
    ? [
        ...recordColumns(typeIds),
        text(WORKFLOW_COLUMN.workflow, 'Workflow', false),
        {
          columnId: WORKFLOW_COLUMN.since,
          label: 'Began',
          value: { kind: 'instant' as const },
        },
        text(WORKFLOW_COLUMN.what, 'Why', false),
        {
          columnId: WORKFLOW_COLUMN.step,
          label: 'Steps done',
          value: { kind: 'count' as const, unit: 'steps' },
        },
        {
          columnId: WORKFLOW_COLUMN.goesOn,
          label: 'Can go on',
          value: { kind: 'yesNo' as const },
        },
        {
          columnId: WORKFLOW_COLUMN.yours,
          label: 'Is it yours',
          value: {
            kind: 'choice' as const,
            options: [
              {
                optionId: WORKFLOW_YOURS.yours,
                label: 'Yours',
                ofViewer: true as const,
              },
              { optionId: WORKFLOW_YOURS.others, label: 'Somebody else’s' },
            ],
          },
        },
        text(WORKFLOW_COLUMN.owner, 'Who looks after it'),
      ]
    : sourceId === WORKFLOW_OPEN_SOURCE
      ? [
          // A question is about no record.
          ...(flows
            ? recordColumns(typeIds).map((one) => ({
                ...one,
                empty: true as const,
              }))
            : []),
          text(
            WORKFLOW_COLUMN.act,
            flows ? 'What it would do' : 'What to do',
            false,
          ),
          // Of an act, a question and a message alike.
          text(WORKFLOW_COLUMN.says, 'What it says'),
          {
            columnId: WORKFLOW_COLUMN.sort,
            label: 'Kind',
            value: {
              kind: 'choice' as const,
              options: [
                ...(flows
                  ? [{ optionId: WORKFLOW_SORTS.act, label: 'Yes or no' }]
                  : []),
                { optionId: WORKFLOW_SORTS.question, label: 'Question' },
                {
                  optionId: WORKFLOW_SORTS.message,
                  label: 'Message',
                  opens: 'Open',
                },
              ],
            },
          },
          // Every kind of asker by its name; a question has no workflow.
          text(WORKFLOW_COLUMN.asker, 'Asked by', false),
          ...(flows
            ? [
                text(
                  WORKFLOW_COLUMN.workflow,
                  apps ? 'Workflow or app' : 'Workflow',
                ),
              ]
            : []),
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

const oldestFirst = [
  { column: WORKFLOW_COLUMN.since, direction: 'ascending' as const },
];
/** Whether a row is a message, which waits for no answer. */
const messages = (operator: 'equal' | 'notEqual'): Condition => ({
  schemaVersion: 'v6',
  kind: 'comparison',
  operator,
  left: {
    kind: 'engine',
    schemaVersion: 'v6',
    valueId: WORKFLOW_COLUMN.sort,
  },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value: WORKFLOW_SORTS.message },
  },
});

registerEngineSourceProvider({
  provider: P,
  sources(revision): readonly EngineSourceDeclaration[] {
    const apps = askedByApps(revision).length > 0;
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
    const bare = rowsOf(revision, 'workflows').filter(({ trigger }) => {
      const { kind, each } = (trigger ?? {}) as {
        readonly kind?: string;
        readonly each?: unknown;
      };
      return (kind === 'clock' && !each) || kind === 'mail' || kind === 'file';
    });
    // Who may be told of each is asked by the engine, as for every row.
    const byClock = (of: readonly Row[]) =>
      of.length
        ? [
            {
              partId: WORKFLOW_CLOCK_PART,
              label: 'Started by the clock, an email or a file',
              rests: { queryIds: [], fieldIds: [] },
            },
          ]
        : [];
    const acted = [
      ...parts(types.acted),
      // One that does something itself may ask a yes for it first.
      ...byClock(
        bare.filter(
          ({ grants }) =>
            (grants as { readonly operations?: readonly string[] } | undefined)
              ?.operations?.length,
        ),
      ),
    ];
    const started = [...parts(types.started), ...byClock(bare)];
    // Whoever looks after a workflow learns that a run failed also where they
    // may not read the type it is about: that may be the very reason.
    const failed = started.some(({ partId }) => partId === WORKFLOW_CLOCK_PART)
      ? started
      : [
          ...started,
          {
            partId: WORKFLOW_CLOCK_PART,
            label: 'Without a record that is shown to you',
            rests: { queryIds: [], fieldIds: [] },
          },
        ];
    const typeIds = (of: readonly { readonly partId: string }[]) =>
      of.flatMap(({ partId }) =>
        partId === WORKFLOW_CLOCK_PART ? [] : [partId],
      );
    // The lists by which a page can say in which company it is.
    const companyBy = rowsOf(revision, 'queries')
      .filter(
        (one) =>
          one.queryType === 'list' &&
          one.lifecycle !== 'retired' &&
          (one.legalEntityScope as Row | undefined)?.cardinality ===
            'exactlyOne',
      )
      .map(({ queryId }) => String(queryId))
      .sort();
    // A design without any has no page for a question to stand on.
    if (!acted.length && !companyBy.length) return [];
    // The design's own workflows may propose nothing, and a person still be asked.
    const label = !acted.length
      ? 'Asked of you'
      : apps
        ? 'Asked by a workflow or an app'
        : 'Proposed by a workflow';
    const common = {
      speaksOf: 'now' as const,
      companies: 'one' as const,
      judged: true as const,
      ownStep: true as const,
      limits: { rows: WORKFLOW_ROWS_LIMIT },
    };
    return [
      ...[
        {
          ...common,
          ...(acted.length > 0 && RECORDS),
          sourceId: WORKFLOW_OPEN_SOURCE,
          label,
          row: !acted.length
            ? 'One question that waits for your answer, or one message that you have not read.'
            : apps
              ? 'One act that a workflow or an app of your own asks for and that waits for a person, one question that waits for your answer, or one message that you have not read.'
              : 'One act that a workflow of your own has prepared and that waits for a person, one question that waits for your answer, or one message that you have not read.',
          columns: workflowColumns(
            WORKFLOW_OPEN_SOURCE,
            typeIds(acted),
            acted.length > 0,
            apps,
          ),
          parts: [
            ...acted,
            {
              partId: WORKFLOW_ASKS_PART,
              label: 'Questions to you',
              rests: { queryIds: [], fieldIds: [] },
              toViewer: true as const,
            },
            {
              partId: WORKFLOW_TELLS_PART,
              label: 'Messages to you',
              rests: { queryIds: [], fieldIds: [] },
              toViewer: true as const,
            },
          ],
          companyBy,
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
              label,
              views: [
                {
                  label: 'Waiting for an answer',
                  columns: [
                    ...(acted.length ? [WORKFLOW_COLUMN.title] : []),
                    WORKFLOW_COLUMN.act,
                    WORKFLOW_COLUMN.says,
                    WORKFLOW_COLUMN.asker,
                    WORKFLOW_COLUMN.since,
                  ],
                  sort: oldestFirst,
                  conditions: messages('notEqual'),
                },
                // AI-SEND-1: its count is that of any view of a list.
                {
                  label: 'Not read',
                  columns: [
                    ...(acted.length ? [WORKFLOW_COLUMN.title] : []),
                    WORKFLOW_COLUMN.act,
                    WORKFLOW_COLUMN.says,
                    WORKFLOW_COLUMN.asker,
                    WORKFLOW_COLUMN.since,
                  ],
                  sort: oldestFirst,
                  conditions: messages('equal'),
                },
              ],
              buttons: [
                { label: 'Answer', does: 'answerAsk' },
                { label: 'Say yes', does: 'sayYes' },
                { label: 'Say no', does: 'sayNo' },
              ],
            },
          ],
        },
      ],
      ...(started.length
        ? [
            {
              ...common,
              ...RECORDS,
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
            {
              ...common,
              sourceId: WORKFLOW_FAILED_SOURCE,
              label: 'Runs that failed',
              row: 'One run of a workflow of your own that failed.',
              explains:
                'Whoever may stop a run sees all of them; anybody else sees the ones that are theirs. A run whose record you may not open is told by the name of its workflow alone.',
              columns: workflowColumns(
                WORKFLOW_FAILED_SOURCE,
                typeIds(started),
              ),
              parts: failed,
              order: [
                {
                  columnId: WORKFLOW_COLUMN.since,
                  direction: 'descending' as const,
                },
              ],
              ready: [
                {
                  label: 'Runs that failed',
                  views: [
                    {
                      label: 'Yours',
                      columns: [
                        WORKFLOW_COLUMN.workflow,
                        WORKFLOW_COLUMN.title,
                        WORKFLOW_COLUMN.what,
                        WORKFLOW_COLUMN.since,
                      ],
                      conditions: columnIs(
                        WORKFLOW_COLUMN.yours,
                        WORKFLOW_YOURS.yours,
                      ),
                      tells: 'A workflow you look after has failed.',
                    },
                    {
                      label: 'All',
                      columns: [
                        WORKFLOW_COLUMN.workflow,
                        WORKFLOW_COLUMN.title,
                        WORKFLOW_COLUMN.what,
                        WORKFLOW_COLUMN.since,
                        WORKFLOW_COLUMN.owner,
                      ],
                    },
                  ],
                  buttons: [
                    { label: 'Go on or put away', does: 'answerFailed' },
                  ],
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
