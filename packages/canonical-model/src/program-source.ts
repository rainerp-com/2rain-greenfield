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
} as const;
export const REFUSED_CALL = {
  app: `${P}:column.app`,
  why: `${P}:column.why`,
  times: `${P}:column.times`,
  last: `${P}:column.last`,
  asked: `${P}:column.asked`,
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
        row: 'One list that one app may ask, or one act that it does by itself, with an example of the call.',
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
    ];
  },
});
