/**
 * DOOR-1: the engine half of the acts on a company's own programs
 * (`step-catalog.ts`). The owner writes an app down, gives it a key and ends it;
 * whoever manages connections may turn it off. Every right and state is the
 * database's (0469), asked under its locks at the yes; what stands here reads
 * the row for the review and says a refusal in words.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

import {
  APP_STANDS,
  type AppStands,
} from '../../canonical-model/src/program-source.js';
import type { StepEngineKind } from '../../canonical-model/src/step-catalog.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { programsHereOf, whereProgramsAre } from './programs-here.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import type {
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const HOUR = 3_600_000;
const OLD_KEY = [
  { id: 'now', label: 'It ends now', hours: 0 },
  { id: 'day', label: 'One more day', hours: 24 },
  { id: 'week', label: 'Seven more days', hours: 7 * 24 },
] as const;
/** What the database refuses, as a reason of the catalogue and in words. */
const REFUSED: Readonly<Record<string, readonly [string, string?]>> = {
  '55P03': [
    'unavailable',
    'The app is in the middle of something that does not end. End its keys: that works at once.',
  ],
  'connection.ownerOnly': ['notAllowed'],
  'connection.denied': ['notAllowed'],
  'connection.notFound': ['notFound'],
  'connection.staleRevision': ['changed'],
  'connection.transitionRefused': ['changed'],
  'connection.notActive': ['changed', 'This app is ended.'],
  'connection.roleNotForApps': [
    'changed',
    'This role is no longer there for apps. Choose again.',
  ],
  'connection.companyUnknown': ['unavailable'],
  'connection.notOpen': [
    'unavailable',
    'Connecting an app is not open yet. Nothing was changed.',
  ],
  'connection.nameTaken': [
    'input',
    'Your company has an app of this name already. Give this one another name.',
  ],
  'connection.tooManyApps': [
    'unavailable',
    'Your company has 20 apps. End one that is not used any more first.',
  ],
};

interface App {
  readonly connection_id: string;
  readonly revision: string;
  readonly name: string;
  readonly made_by: string;
  readonly data_goes: string;
  readonly stands: AppStands;
  readonly since: string;
  readonly key_made_at: string | null;
  readonly key_used_at: string | null;
  readonly old_key_ends_at: string | null;
  readonly reads: string;
  readonly does: string | null;
  readonly asks: string | null;
  readonly waits: string | null;
  readonly a_day: number | null;
}

export function programAppEngines({
  pool,
}: {
  readonly pool: Pool;
}): readonly StepEngine[] {
  const reading = <T extends object>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(
          client,
          async () => (await client.query<T>(text, [...values])).rows,
        ),
    );
  const rights = async (view: RequestRuntimeView, company: string | null) =>
    (company
      ? (
          await reading<{ owner: boolean; manages: boolean }>(
            view,
            'SELECT owner, manages FROM north_star_internal.program_app_rights($1)',
            [company],
          )
        )[0]
      : undefined) ?? { owner: false, manages: false };
  const moment = (column: string) =>
    `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS ${column}`;
  const appOf = async (
    view: RequestRuntimeView,
    { company, rowId }: StepThing,
  ): Promise<App | null> =>
    company && rowId && UUID.test(rowId)
      ? ((
          await reading<App>(
            view,
            `SELECT connection_id::text, revision::text, name, made_by, data_goes, stands, reads, does, asks, waits, a_day, ${['since', 'key_made_at', 'key_used_at', 'old_key_ends_at'].map(moment).join(', ')}
               FROM north_star_internal.program_apps_read($1) WHERE connection_id = $2`,
            [company, rowId],
          )
        )[0] ?? null)
      : null;
  const write = async <T>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
    done: (said: T) => StepDone | StepRefused,
  ): Promise<StepDone | StepRefused> => {
    try {
      return done(
        await withTrustedRequestTransaction(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client) =>
            (
              await client.query<{ said: T }>(`SELECT ${text} AS said`, [
                ...values,
              ])
            ).rows[0]!.said,
          'read committed',
        ),
      );
    } catch (error) {
      const { code, message } = error as Error & { readonly code?: string };
      const known = REFUSED[code === '55P03' ? code : message];
      if (!known) throw error;
      const [reason, sentence] = known;
      return { kind: 'refused', reason, ...(sentence && { sentence }) };
    }
  };
  const said = (...says: readonly string[]): StepDone => ({
    kind: 'done',
    says,
  });
  const follows = (...sentences: readonly string[]): StepPart => ({
    kind: 'follows',
    sentences,
  });
  const facts = (
    rows: readonly (readonly [string, string | null])[],
  ): StepPart => ({
    kind: 'facts',
    rows: rows.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
  });
  const utc = (value: string | null) => value && `${value} (UTC)`;
  const ofApp = (app: App): StepPart =>
    facts([
      ['App', app.name],
      ['Made by', app.made_by],
      ['What it reads goes to', app.data_goes],
      ['How it stands', APP_STANDS[app.stands]],
      ['It may read', app.reads],
      ['It does by itself', app.does],
      ['How many changes a day', app.does && aDayWords(app.a_day)],
      ['It asks a person for', app.asks],
      ['It waits for', app.waits],
      ['Since', utc(app.since)],
      ['Key last used', utc(app.key_used_at) ?? 'Never'],
      ['Old key works until', utc(app.old_key_ends_at)],
    ]);
  const engine = (
    kind: StepEngineKind,
    half: Pick<StepEngine, 'may' | 'read'> & Partial<StepEngine>,
  ): StepEngine =>
    // Any press finds the app as it is by now, and does nothing twice.
    Object.freeze({ kind, did: () => Promise.resolve(null), ...half });
  /** An act on one app that is not ended. */
  const onApp = (
    kind: StepEngineKind,
    who: 'owner' | 'manages',
    read: (
      view: RequestRuntimeView,
      app: App,
      company: string,
      asked: Parameters<StepEngine['read']>[2],
      filled: boolean,
    ) => ReturnType<StepEngine['read']>,
    more: Partial<StepEngine> = {},
  ) =>
    engine(kind, {
      may: async (view, thing) => {
        const { owner, manages } = await rights(view, thing.company);
        return (
          (owner || (who === 'manages' && manages)) &&
          (thing.rowId === null || (await appOf(view, thing)) !== null)
        );
      },
      read: async (view, thing, given, { filled }) => {
        const app = await appOf(view, thing);
        if (!app) return { kind: 'refused', reason: 'notFound' };
        if (app.stands === 'ended')
          return { kind: 'nothing', says: 'This app was ended.' };
        return read(view, app, thing.company!, given, filled);
      },
      ...more,
    });
  const turning = (
    kind: 'pauseApp' | 'turnAppOff' | 'turnAppOn' | 'endApp',
    who: 'owner' | 'manages',
    next: 'paused' | 'active' | 'revoked',
    {
      already,
      tells,
      done,
    }: {
      readonly already: (app: App) => string | null;
      readonly tells: string;
      readonly done: string;
    },
  ) =>
    onApp(kind, who, (view, app, company) => {
      const nothing = already(app);
      return Promise.resolve(
        nothing
          ? { kind: 'nothing', says: nothing }
          : {
              kind: 'review',
              parts: [ofApp(app), follows(tells)],
              agreed: { app: app.connection_id, revision: app.revision, next },
              locks: null,
              run: () =>
                write(
                  view,
                  'platform.connection_set_status($1,$2,$3,$4)',
                  [company, app.connection_id, next, app.revision],
                  () => said(done),
                ),
            },
      );
    });
  const SIGN =
    'Then open Decisions, choose “Connect a provider account” and sign it with your passkey. Nothing new is read before that.';

  const all: readonly StepEngine[] = [
    engine('connectApp', {
      may: async (view, { company }) => (await rights(view, company)).owner,
      read: (view, { company }, given, { filled }) => {
        const [name = '', madeBy = '', dataGoes = ''] = [
          given.name,
          given.madeBy,
          given.dataGoes,
        ].map((one) => one?.trim());
        if (!company)
          return Promise.resolve({ kind: 'refused', reason: 'unavailable' });
        if (!filled || !name || !madeBy || !dataGoes)
          return Promise.resolve({
            kind: 'ask',
            parts: [
              follows(
                '2rain does not look after this app. Connect only what you or somebody you trust made.',
              ),
            ],
            starts: {},
            problem: filled ? 'Fill in all three.' : null,
          });
        return Promise.resolve({
          kind: 'review',
          parts: [
            facts([
              ['App', name],
              ['Made by', madeBy],
              ['What it reads goes to', dataGoes],
            ]),
            follows(
              SIGN,
              'It reads only the lists of a role that you make for apps in Customize. Choose that role with “What it may read” before you sign, then make its key.',
            ),
          ],
          agreed: { company, name, madeBy, dataGoes },
          locks: null,
          run: ({ requestKey }) =>
            write<boolean>(
              view,
              'platform.program_app_put($1,$2,$3,$4,$5)',
              [
                company,
                openedRecordKey(requestKey, 'connected app'),
                name,
                madeBy,
                dataGoes,
              ],
              () => said(`${name} is written down.`, SIGN),
            ),
        });
      },
    }),
    onApp(
      'chooseAppRole',
      'owner',
      async (view, app, company, given, filled) => {
        const roles = await reading<{
          version: string;
          label: string;
          reads: string;
        }>(
          view,
          'SELECT version::text, label, reads FROM north_star_internal.program_app_roles($1)',
          [company],
        );
        if (!roles.length)
          return {
            kind: 'nothing',
            says: 'There is no role for apps yet. Make one in Customize: give it “This role is for an app, not for a person” and the lists it may read.',
          };
        const chosen = roles.find(({ version }) => version === given.role);
        const aDay = given.aDay?.trim() ? wholeOf(given.aDay.trim()) : null;
        if (!filled || !chosen || aDay === undefined)
          return {
            kind: 'ask',
            parts: [ofApp(app)],
            // An app that nobody signed for starts with a number; whoever emptied it
            // finds it empty.
            starts: {
              aDay: String(
                (app.stands === 'needsPasskey' ? A_DAY : app.a_day) ?? '',
              ),
            },
            choices: {
              role: roles.map(({ version, label }) => ({ id: version, label })),
            },
            hints: [
              'A new app starts with 1,000 changes a day. Change the number, or leave it empty for no limit: then one key can make up to about 170,000 changes a day. A burst far above what the app usually does is told to you either way.',
            ],
            problem: !filled
              ? null
              : !chosen
                ? 'Choose a role.'
                : 'The number of changes a day is a whole number of 1 or more, or empty.',
          };
        return {
          kind: 'review',
          parts: [
            ofApp(app),
            facts([
              ['Role for the app', chosen.label],
              ['It lets the app read', chosen.reads],
              ['How many changes a day by itself', aDayWords(aDay)],
            ]),
            follows(
              'What it asks a person for stands in the list of what a workflow or an app asks. If your company has no such list yet, make it in Customize.',
              'What is no more than you signed before holds at once. Anything more, a list or a confidential field, gives nothing until you sign it with your passkey.',
            ),
          ],
          agreed: {
            app: app.connection_id,
            revision: app.revision,
            role: chosen.version,
            reads: chosen.reads,
            aDay,
          },
          locks: null,
          run: () =>
            write<string>(
              view,
              'platform.program_app_role_put($1,$2,$3,$4)',
              [company, app.connection_id, chosen.version, aDay],
              (how) =>
                how === 'holds'
                  ? said(`${app.name} reads by the role ${chosen.label} now.`)
                  : said(`${chosen.label} is chosen for ${app.name}.`, SIGN),
            ),
        };
      },
    ),
    onApp(
      'newAppKey',
      'owner',
      (view, app, company, given, filled) => {
        const chosen = OLD_KEY.find(({ id }) => id === given.oldKey);
        if (!filled || (app.key_made_at && !chosen))
          return Promise.resolve({
            kind: 'ask',
            parts: [ofApp(app)],
            starts: { oldKey: 'now' },
            choices: {
              oldKey: OLD_KEY.map(({ id, label }) => ({ id, label })),
            },
            problem: filled ? 'Say how long the old key still works.' : null,
          });
        const hours = app.key_made_at ? (chosen?.hours ?? 0) : 0;
        return Promise.resolve({
          kind: 'review',
          parts: [
            ofApp(app),
            follows(
              'The key is shown once, on the next page. Have the place open where you put it.',
              ...(app.key_made_at
                ? [
                    hours
                      ? `The key it has now works for ${String(hours / 24)} more ${hours === 24 ? 'day' : 'days'}, then it ends by itself.`
                      : 'The key it has now ends at once.',
                  ]
                : []),
              ...(app.old_key_ends_at
                ? ['The older key that was still ending ends at once.']
                : []),
              'Whoever has the key reads and does what you signed for this app, until you end it.',
            ),
          ],
          agreed: {
            app: app.connection_id,
            revision: app.revision,
            key: app.key_made_at,
            old: app.old_key_ends_at,
            hours,
          },
          locks: null,
          run: ({ requestKey }) => {
            const key = randomBytes(32).toString('base64url');
            return write<string | null>(
              view,
              'platform.connection_key_put($1,$2,$3,$4,$5)',
              [
                company,
                app.connection_id,
                createHash('sha256').update(key).digest(),
                hours ? new Date(Date.now() + hours * HOUR) : null,
                openedRecordKey(requestKey, 'key of an app'),
              ],
              (made) =>
                made === null
                  ? said(KEY_MADE)
                  : {
                      ...said(`${app.name} has a new key.`),
                      once: {
                        shown: [
                          { label: 'Key', value: key },
                          {
                            label: 'Address of this app',
                            value: app.connection_id,
                          },
                        ],
                        says: 'Copy the key now. It is shown this once and kept nowhere: if it is lost, make a new one.',
                      },
                    },
            );
          },
        });
      },
      {
        did: async (view, thing, requestKey) => {
          const app = await appOf(view, thing);
          if (!app) return null;
          const [found] = await reading<{ made: boolean }>(
            view,
            'SELECT north_star_internal.program_key_made($1,$2,$3) AS made',
            [
              thing.company,
              app.connection_id,
              openedRecordKey(requestKey, 'key of an app'),
            ],
          );
          return found?.made ? said(KEY_MADE) : null;
        },
      },
    ),
    onApp('endAppKeys', 'owner', (view, app, company) =>
      Promise.resolve(
        app.key_made_at || app.old_key_ends_at
          ? {
              kind: 'review',
              parts: [
                ofApp(app),
                follows(
                  'Its next call is refused. What it has read already stays where it is.',
                ),
              ],
              agreed: {
                app: app.connection_id,
                key: app.key_made_at,
                old: app.old_key_ends_at,
              },
              locks: null,
              run: () =>
                write(
                  view,
                  'platform.connection_key_end_all($1,$2)',
                  [company, app.connection_id],
                  () => said(`${app.name} has no key any more.`),
                ),
            }
          : { kind: 'nothing', says: 'This app has no key.' },
      ),
    ),
    ...(['turnAppOff', 'pauseApp'] as const).map((kind) =>
      turning(kind, 'manages', 'paused', {
        already: ({ stands }) =>
          stands === 'off'
            ? 'It is turned off already.'
            : stands === 'needsPasskey'
              ? 'It was never turned on.'
              : null,
        tells:
          'It reads and does nothing from now on, also in the middle of a call. Its key stays; only the owner turns it on again.',
        done: 'It is turned off.',
      }),
    ),
    turning('turnAppOn', 'owner', 'active', {
      already: ({ stands }) =>
        stands === 'off'
          ? null
          : stands === 'needsPasskey'
            ? 'It waits for your passkey. Open Decisions and choose “Connect a provider account”.'
            : 'It is on already.',
      tells:
        'It reads and does again what you signed for it, and no more. What was ticked for it since then waits for your passkey.',
      done: 'It is on again.',
    }),
    turning('endApp', 'owner', 'revoked', {
      already: () => null,
      tells: 'It is ended for good, and its keys with it.',
      done: 'It is ended.',
    }),
  ];
  // Where programs are closed nothing is given to an app, and the page says so.
  // What takes away stays: an owner can always turn one off and end it.
  const here = programsHereOf(pool);
  return all.flatMap((one) =>
    GIVES.has(one.kind) ? whereProgramsAre(here, [one]) : [one],
  );
}
/** The acts by which an app comes to something. */
const GIVES: ReadonlySet<string> = new Set<StepEngineKind>([
  'connectApp',
  'chooseAppRole',
  'newAppKey',
  'turnAppOn',
]);
/** What a new app starts with; the owner reads it, and may change or empty it. */
const A_DAY = 1_000;
const aDayWords = (most: number | null): string =>
  most === null ? 'No limit' : `At most ${String(most)}`;
/** A whole number above nothing; undefined for anything else. */
const wholeOf = (text: string): number | undefined =>
  /^[1-9]\d{0,8}(?:\.0+)?$/u.test(text) ? Number(text) : undefined;
const KEY_MADE =
  'The key was made already. It was shown once and is kept nowhere: if you did not copy it, make a new one.';
