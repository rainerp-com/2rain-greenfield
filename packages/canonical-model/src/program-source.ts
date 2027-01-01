/**
 * DOOR-1: what the door for a company's own programs lets others LIST: the apps
 * that are connected, and the calls that were refused. Ordinary sources of
 * `engine-sources.ts`: a company makes its lists of them in Customize and puts
 * the acts of `step-catalog.ts` on them. Who is told is the engine's to say, for
 * every row: the owner, and of the apps also whoever may turn one off.
 */
import {
  designRows,
  designTarget,
  listedTypes,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { PROGRAM_PROVIDER, PROGRAM_SOURCES } from './program-source-ids.js';

export { PROGRAM_PROVIDER, PROGRAM_SOURCES } from './program-source-ids.js';

const P = PROGRAM_PROVIDER;
export const APP = {
  name: `${P}:column.name`,
  stands: `${P}:column.stands`,
  since: `${P}:column.since`,
  keyMade: `${P}:column.key_made`,
  keyUsed: `${P}:column.key_used`,
  oldKeyEnds: `${P}:column.old_key_ends`,
  madeBy: `${P}:column.made_by`,
  dataGoes: `${P}:column.data_goes`,
  reads: `${P}:column.reads`,
  does: `${P}:column.does`,
  asks: `${P}:column.asks`,
  waits: `${P}:column.waits`,
  aDay: `${P}:column.a_day`,
} as const;
export const REFUSED_CALL = {
  app: `${P}:column.app`,
  why: `${P}:column.why`,
  times: `${P}:column.times`,
  last: `${P}:column.last`,
  asked: `${P}:column.asked`,
} as const;
export const DID = {
  app: `${P}:column.did_app`,
  when: `${P}:column.did_when`,
  act: `${P}:column.did_act`,
  record: `${P}:column.did_record`,
  title: `${P}:column.did_title`,
  what: `${P}:column.did_what`,
} as const;
/** The most changes one list holds; of more, the newest. */
export const A_LIST_OF_CHANGES = 50_000;
export const UNUSUAL = {
  app: `${P}:column.unusual_app`,
  today: `${P}:column.unusual_today`,
  ordinary: `${P}:column.unusual_ordinary`,
} as const;
export const KIT = {
  app: `${P}:column.kit_app`,
  list: `${P}:column.kit_list`,
  address: `${P}:column.kit_address`,
  send: `${P}:column.kit_send`,
  gives: `${P}:column.kit_gives`,
  notGiven: `${P}:column.kit_not_given`,
} as const;
export const NO_MEANS = {
  status: `${P}:column.no_status`,
  says: `${P}:column.no_says`,
  means: `${P}:column.no_means`,
} as const;
/** STANDING-YES-1: what a program may do by itself, and what it did today. */
export const YES = {
  program: `${P}:column.yes_program`,
  mayDo: `${P}:column.yes_may_do`,
  upTo: `${P}:column.yes_up_to`,
  stands: `${P}:column.yes_stands`,
  used: `${P}:column.yes_used`,
  cameTo: `${P}:column.yes_came_to`,
  ordinary: `${P}:column.yes_ordinary`,
  waiting: `${P}:column.yes_waiting`,
  signedBy: `${P}:column.yes_signed_by`,
  signedAt: `${P}:column.yes_signed_at`,
  lastDay: `${P}:column.yes_last_day`,
  changed: `${P}:column.yes_changed`,
} as const;
/** How a standing yes stands, by the word of the database. */
export const YES_STANDS = {
  on: 'On',
  unsigned: 'It waits for your passkey',
  program: 'Stopped: the program changed. Sign it again',
  act: 'Stopped: the act changed. Sign it again',
  crosses:
    'Everything under it waits: another standing yes counts by what this one fills in, or the other way round. End one of the two',
  paused: 'The app is paused. It goes on when the app is on again',
  suspended: 'Stopped: whoever signed it lost the right',
  calendar: 'Stopped: the company has no calendar',
  stopped: 'Stopped with all programs',
  over: 'Its last day is over',
  ended: 'Ended',
} as const;
export type YesStands = keyof typeof YES_STANDS;
export const yesState = (stands: YesStands): string =>
  `${P}:yes_stands.${stands.toLowerCase()}`;
/** How an app stands, by the word of the database. */
export const APP_STANDS = {
  needsPasskey: 'It waits for the owner’s passkey',
  needsKey: 'It has no key yet',
  on: 'On',
  off: 'Turned off',
  ended: 'Ended',
} as const;
export type AppStands = keyof typeof APP_STANDS;
export const appState = (stands: AppStands): string =>
  `${P}:stands.${stands.toLowerCase()}`;
/** Why a call was refused, by the code of the database. */
export const CALL_REFUSED = {
  wrongKey: 'It came with a key that does not count',
  off: 'The app is turned off, or its key ended',
  tooMany: 'More calls at once than an app may make',
  tooManyToday: 'More changes in one day than you allowed it',
  tooManyAsks:
    'More questions to people than an app may have open or ask in a day',
  tooLarge: 'It sent more than a call may hold',
  origin: 'It came from the page of a browser',
  malformed: 'It asked in a form that is not understood',
  notAllowed: 'It asked for something this app may not use',
  failed: 'It did not work on our side',
} as const;
export type CallRefused = keyof typeof CALL_REFUSED;
export const callRefused = (why: CallRefused): string =>
  `${P}:why.${why.toLowerCase()}`;

const options = <K extends string>(
  words: Readonly<Record<K, string>>,
  id: (key: K) => string,
): EngineColumnDeclaration['value'] => ({
  kind: 'choice',
  options: (Object.entries(words) as [K, string][]).map(([key, label]) => ({
    optionId: id(key),
    label,
  })),
});
const column = (
  columnId: string,
  label: string,
  value: EngineColumnDeclaration['value'],
  empty = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value,
  ...(empty && { empty: true as const }),
});
const TEXT = { kind: 'text' } as const;
const INSTANT = { kind: 'instant' } as const;

registerEngineSourceProvider({
  provider: P,
  sources(revision): readonly EngineSourceDeclaration[] {
    // A page over it stands on a list of the company's own; whoever may not open
    // that one is told nothing either.
    const [stands] = listedTypes(
      revision,
      designRows(revision, 'queries').map(({ sourceEntity }) =>
        designTarget(sourceEntity),
      ),
    );
    if (!stands) return [];
    // Those of which an app can do something: the lists of one company.
    const types = [
      ...new Set(
        designRows(revision, 'queries').flatMap((query) =>
          query.legalEntityScope === undefined
            ? []
            : [designTarget(query.sourceEntity)],
        ),
      ),
    ].sort();
    const base = {
      speaksOf: 'now' as const,
      companies: 'one' as const,
      judged: true as const,
      parts: [
        {
          partId: `${P}:part.own`,
          label: 'Apps',
          rests: {
            queryIds: [stands.queryId],
            wholeQueryIds: [stands.queryId],
            fieldIds: [],
          },
        },
      ],
    };
    const newest = (columnId: string) => ({
      order: [{ columnId, direction: 'descending' as const }],
      sort: [{ column: columnId, direction: 'descending' as const }],
    });
    return [
      {
        ...base,
        sourceId: PROGRAM_SOURCES.apps,
        label: 'Connected apps',
        row: 'One app that reads lists of your company through a door of its own.',
        explains:
          'Only the owner connects an app and gives it a key. Whoever manages connections sees them and can turn one off.',
        columns: [
          column(APP.name, 'App', TEXT),
          column(APP.stands, 'How it stands', options(APP_STANDS, appState)),
          column(APP.since, 'Since', INSTANT),
          column(APP.keyMade, 'Key made', INSTANT, true),
          column(APP.keyUsed, 'Key last used', INSTANT, true),
          column(APP.oldKeyEnds, 'Old key works until', INSTANT, true),
          column(APP.madeBy, 'Made by', TEXT),
          column(APP.dataGoes, 'What it reads goes to', TEXT),
          column(APP.reads, 'It may read', TEXT),
          column(APP.does, 'It does by itself', TEXT, true),
          column(APP.aDay, 'How many changes a day', TEXT, true),
          column(APP.asks, 'It asks a person for', TEXT, true),
          column(APP.waits, 'It waits for', TEXT, true),
        ],
        limits: { rows: 1_000 },
        order: newest(APP.since).order,
        ready: [
          {
            label: 'Connected apps',
            views: [
              {
                label: 'All',
                columns: [
                  APP.name,
                  APP.stands,
                  APP.reads,
                  APP.waits,
                  APP.since,
                  APP.keyUsed,
                ],
                sort: newest(APP.since).sort,
              },
              {
                label: 'Keys and where it goes',
                columns: Object.values(APP),
                sort: newest(APP.since).sort,
              },
            ],
            buttons: [
              { label: 'Connect an app', does: 'connectApp' },
              { label: 'What it may read', does: 'chooseAppRole' },
              { label: 'New key', does: 'newAppKey' },
              { label: 'End its keys', does: 'endAppKeys' },
              { label: 'Turn off', does: 'turnAppOff' },
              { label: 'Turn on again', does: 'turnAppOn' },
              { label: 'End', does: 'endApp' },
            ],
          },
        ],
      },
      {
        ...base,
        sourceId: PROGRAM_SOURCES.unusual,
        label: 'Apps that do far more than usual',
        row: 'One app that made far more changes today than on its ordinary day.',
        explains:
          'An app stands here while it made more than 50 changes today by itself, and more than five times as many as on its ordinary day (the middle one of the last four weeks). A new app has no ordinary day yet, so for it 50 is enough. It goes on until somebody pauses it. The owner sees it, and whoever manages connections.',
        columns: [
          column(UNUSUAL.app, 'App', TEXT),
          column(UNUSUAL.today, 'Changes today', { kind: 'count', unit: '' }),
          column(UNUSUAL.ordinary, 'On an ordinary day', {
            kind: 'count',
            unit: '',
          }),
        ],
        calls: true,
        limits: { rows: 1_000 },
        order: newest(UNUSUAL.today).order,
        ready: [
          {
            label: 'Apps that do far more than usual',
            views: [
              {
                label: 'Today',
                columns: Object.values(UNUSUAL),
                sort: newest(UNUSUAL.today).sort,
              },
            ],
            buttons: [{ label: 'Pause', does: 'pauseApp' }],
          },
        ],
      },
      {
        ...base,
        sourceId: PROGRAM_SOURCES.did,
        label: 'What apps did',
        row: 'One change that an app made by itself.',
        explains:
          'The last seven days, or as many as you choose for this list in Customize, up to 90; also of an app that is ended. Of more than 50,000 changes the newest are here. Only the owner sees it. Undo puts a new record away, or puts the values back that stood there before.',
        columns: [
          column(DID.when, 'When', INSTANT),
          column(DID.app, 'App', TEXT),
          column(DID.act, 'What it did', TEXT),
          {
            columnId: DID.record,
            label: 'Opens',
            value: {
              kind: 'record',
              typeIds: types,
              title: { columnId: DID.title },
            },
          },
          column(DID.title, 'Record', TEXT),
          column(DID.what, 'What it wrote', TEXT),
        ],
        standsFor: { columnId: DID.record },
        reaches: { column: { columnId: DID.when }, days: 7, most: 90 },
        limits: { rows: A_LIST_OF_CHANGES },
        order: newest(DID.when).order,
        ready: [
          {
            label: 'What apps did',
            views: [
              {
                label: 'All',
                columns: [DID.when, DID.app, DID.act, DID.title, DID.what],
                sort: newest(DID.when).sort,
              },
            ],
            buttons: [
              { label: 'Undo', does: 'undoAppAct' },
              {
                label: 'Undo the ticked ones',
                does: 'undoAppAct',
                together: 'each',
              },
            ],
          },
        ],
      },
      {
        ...base,
        sourceId: PROGRAM_SOURCES.refused,
        label: 'Refused calls of apps',
        row: 'The calls of one app that were refused for one reason in one hour.',
        explains:
          'The last 90 days. What was in a call is not kept, and no key ever is.',
        columns: [
          column(REFUSED_CALL.app, 'App', TEXT),
          column(REFUSED_CALL.why, 'Why', options(CALL_REFUSED, callRefused)),
          column(REFUSED_CALL.times, 'Times', { kind: 'count', unit: '' }),
          column(REFUSED_CALL.last, 'Last one', INSTANT),
          column(REFUSED_CALL.asked, 'List it asked for last', TEXT, true),
        ],
        limits: { rows: 50_000 },
        order: newest(REFUSED_CALL.last).order,
        ready: [
          {
            label: 'Refused calls of apps',
            views: [
              {
                label: 'All',
                columns: Object.values(REFUSED_CALL),
                sort: newest(REFUSED_CALL.last).sort,
              },
            ],
          },
        ],
      },
      {
        ...base,
        sourceId: PROGRAM_SOURCES.kit,
        label: 'What apps can ask',
        row: 'One list that one app may ask, or one act that it does by itself or asks a person for, with an example of the call.',
        explains:
          'For the programmer of an app. It follows your design and what you signed, so it is always as it is now. Only the owner sees it.',
        columns: [
          column(KIT.app, 'App', TEXT),
          column(KIT.list, 'List or act', TEXT),
          column(KIT.address, 'Address', TEXT),
          column(KIT.send, 'Send this', TEXT),
          column(KIT.gives, 'What it has', TEXT),
          column(KIT.notGiven, 'Not given', TEXT, true),
        ],
        limits: { rows: 10_000 },
        order: [
          { columnId: KIT.app, direction: 'ascending' },
          { columnId: KIT.list, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'What apps can ask',
            views: [
              {
                label: 'All',
                columns: Object.values(KIT),
                sort: [
                  { column: KIT.app, direction: 'ascending' },
                  { column: KIT.list, direction: 'ascending' },
                ],
              },
            ],
          },
        ],
      },
      {
        ...base,
        sourceId: PROGRAM_SOURCES.answers,
        label: 'When an app is refused',
        row: 'One way in which a call of an app is refused.',
        explains:
          'For the programmer of an app: what the answer says, and what to do.',
        columns: [
          column(NO_MEANS.status, 'Status', { kind: 'count', unit: '' }),
          column(NO_MEANS.says, 'The answer says', TEXT),
          column(NO_MEANS.means, 'What it means', TEXT),
        ],
        limits: { rows: 100 },
        order: [{ columnId: NO_MEANS.status, direction: 'ascending' }],
        ready: [
          {
            label: 'When an app is refused',
            views: [
              {
                label: 'All',
                columns: Object.values(NO_MEANS),
                sort: [{ column: NO_MEANS.status, direction: 'ascending' }],
              },
            ],
          },
        ],
      },
      ...[PROGRAM_SOURCES.yeses, PROGRAM_SOURCES.yesesNeed].map((sourceId) => {
        const all = sourceId === PROGRAM_SOURCES.yeses;
        const label = all
          ? 'What programs do by themselves'
          : 'Programs that need you';
        return {
          ...base,
          sourceId,
          label,
          row: all
            ? 'One thing that one program of your company may do by itself, up to a limit that an owner signed.'
            : 'One standing yes that stopped by itself, or by which a program does far more than usual.',
          explains: all
            ? 'Without a yes here a person is asked, every time. What is above the limit waits for a person as well. Only owners see it and sign it. “Stop all of them” stops every program of the company that acts by itself; to let them go on is signed in Decisions.'
            : 'A yes stops when its program or its act changes, or when whoever signed it loses the seat, the right or the account. Then everything waits for people until an owner signs again or ends it, in “What programs do by themselves”. It stands here also while a program did more than 50 today and more than five times its ordinary day (the middle one of the last four weeks). Only owners see it.',
          columns: [
            column(YES.program, 'Program', TEXT),
            column(YES.mayDo, 'What it does', TEXT),
            column(YES.upTo, 'Up to', TEXT),
            column(YES.stands, 'How it stands', options(YES_STANDS, yesState)),
            column(YES.used, 'Done today', { kind: 'count', unit: '' }),
            column(YES.cameTo, 'What that came to', TEXT, true),
            column(YES.ordinary, 'On an ordinary day', {
              kind: 'count',
              unit: '',
            }),
            column(YES.waiting, 'Waits for a person', {
              kind: 'count',
              unit: '',
            }),
            column(YES.signedBy, 'Who answers for it', TEXT),
            column(YES.signedAt, 'Signed', INSTANT, true),
            column(YES.lastDay, 'Last day', { kind: 'date' }, true),
            column(YES.changed, 'What changed', TEXT, true),
          ],
          ...(!all && { calls: true as const }),
          limits: { rows: 1_000 },
          order: newest(YES.signedAt).order,
          ready: [
            {
              label,
              views: [
                {
                  label: 'All',
                  columns: Object.values(YES),
                  sort: newest(YES.signedAt).sort,
                },
              ],
              buttons: [
                ...(all
                  ? [
                      {
                        label: 'Let a program do something by itself',
                        does: 'letProgramAct' as const,
                      },
                      {
                        label: 'Stop all of them',
                        does: 'stopPrograms' as const,
                      },
                      { label: 'End it', does: 'endStandingYes' as const },
                    ]
                  : []),
              ],
            },
          ],
        };
      }),
    ];
  },
});
