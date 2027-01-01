import type pg from 'pg';
import type {
  AssistantPart,
  BusinessCalendar,
} from '@north-star/operations-agent';
import { assistantCompany } from '@north-star/web/app-server';
import { assistantChatStanding } from '../../../packages/postgres-provider/src/assistant-spending.js';
import type { ComposedApplicationRuntime } from '../../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestRead } from '../../../packages/postgres-provider/src/request-context.js';
import { AuthenticationRequiredError } from '../../../packages/runtime/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { LiveDoor } from '../../web/src/side-place.js';
import {
  createAssistantEndpoint,
  type AssistantEndpoint,
} from './assistant-endpoint.js';
import type { StaffAssistant } from './staff-assistant.js';
import { cookieValue, digest, type StaffRealm } from './staff-protocol.js';
import { sessionCookie } from './staff-erp-transport.js';

/** How often a conversation's sign-in is asked about while nobody types. */
const SIGN_IN_CHECK_MILLISECONDS = 60_000;

/** What the panel says before anybody types. It names files whether or not they
 * are read here now: words that were read once are still found when the reader
 * is off again. */
const NOTICE =
  'What you write here, and the records the assistant reads for you, with the words it finds in their files, are sent to the AI provider this company uses. It asks you before every change.';

/**
 * What the assistant does behind the real sign-in, from the first day: the
 * owner's yes of 30 December 2026 to the first three (on 31 December: money on
 * papers both ways, bills and customers' invoices), and of 31 December 2026 to
 * the search over everything and the other lists that answer typed words, asked
 * as the person who talks to it (FILE-SEARCH-1). To these four and no others. A
 * person's yes stands before every change, and each answer and act leaves its
 * proof. This is the one place: `false` closes a part.
 */
const OPEN_PARTS: Readonly<Record<AssistantPart, boolean>> = {
  answers: true,
  moneyOnPapers: true,
  moneyAccount: true,
  findAnything: true,
};

/**
 * SIGNIN-KEY-1 (A2): the assistant's panel for signed-in people. It is the
 * demo's endpoint with what the demo may do and a company may not taken away:
 * every change waits for the person's press, there are no AI employees and no
 * handoff that drafts an application change, the calendar is the company's
 * own, it exists only for people who may change the application, the company's
 * written agreement is asked for in the database at every model call, which is
 * counted against the company's limit as the person who asked, and a conversation belongs to one sign-in and ends with it.
 */
export function staffChat(
  realm: StaffRealm,
  pool: pg.Pool,
  runtime: Pick<
    ComposedApplicationRuntime,
    | 'agentTrail'
    | 'entry'
    | 'operationGateway'
    | 'operationMediation'
    | 'queryGateway'
    | 'readyBefore'
  >,
  assistant: Pick<StaffAssistant, 'chatModel' | 'prices'>,
): {
  readonly mount: LiveDoor;
  readonly signedOut: AssistantEndpoint['signedOut'];
  close(): void;
} {
  const as = <T>(
    cookie: string,
    work: Parameters<typeof runtime.entry.run<T>>[1],
  ) => runtime.entry.run<T>({ headers: { cookie } }, work);
  const signIn = (cookie: string | undefined) => {
    const handle = cookieValue(cookie, sessionCookie);
    return handle ? digest(handle).toString('hex') : null;
  };
  const standing = (cookie: string) =>
    as(cookie, (view) =>
      assistantChatStanding(pool, trustedContextForRequestRuntimeView(view)),
    );
  const endpoint = createAssistantEndpoint({
    // The platform's own code reads the built-in types, and what it reads is
    // not in the release: so no Undo is promised on them. An owner's own types
    // follow the release's declaration. Every change asks first either way.
    immediateEdits: (cookie) =>
      as(cookie, (view) => {
        const { queries } = view.projections.query.payload as {
          readonly queries: readonly { readonly sourceEntityId: string }[];
        };
        return Promise.resolve([
          {
            owner: 'built-in',
            ownedEntityIds: [
              ...new Set(
                queries
                  .map(({ sourceEntityId }) => sourceEntityId)
                  .filter((id) => !id.includes(':entity.custom_')),
              ),
            ],
            immediateFields: [],
          },
        ]);
      }),
    runtime,
    parts: OPEN_PARTS,
    company: ({ cookie, surfaceId, search }) =>
      as(cookie, (view) =>
        assistantCompany(view, runtime.queryGateway, { surfaceId, search }),
      ),
    companyCalendar: (cookie, companyId) =>
      as(cookie, (view) =>
        withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) => readCompanyCalendar(client, companyId),
        ),
      ),
    // Each call is counted, and the sign-in asked about again, as it is made.
    model: (_request, cookie) =>
      as(cookie, (view) => {
        const { modelId } = assistant.chatModel(
          trustedContextForRequestRuntimeView(view),
          'chat',
        );
        return Promise.resolve({
          modelId,
          next: async (request) =>
            (
              await as(cookie, (now) =>
                Promise.resolve(
                  assistant.chatModel(
                    trustedContextForRequestRuntimeView(now),
                    'chat',
                  ),
                ),
              )
            ).next(request),
        });
      }),
    prices: assistant.prices,
    authorities: () => [new URL(realm.erpOrigin).host.toLowerCase()],
    signedIn: {
      signIn,
      allowed: async (cookie) => (await standing(cookie)) !== 'notHeld',
      live: (cookie) =>
        as(cookie, () => Promise.resolve(true)).catch(
          // Only a sign-in that is over ends its chat, not a busy database.
          (error: unknown) => !(error instanceof AuthenticationRequiredError),
        ),
    },
  });
  const checking = setInterval(() => {
    void endpoint.dropSignedOut();
  }, SIGN_IN_CHECK_MILLISECONDS);
  checking.unref();
  return {
    mount: {
      name: endpoint.name,
      sideOnly: true as const,
      forms: endpoint.forms,
      handle: endpoint.handle,
      notice: NOTICE,
      /** The panel is drawn only where the chat is open, for whom it is. */
      offered: async (cookie: string | undefined) =>
        (await standing(cookie ?? '').catch(() => 'closed')) === 'open',
    },
    /** The person pressed Sign out: the conversation goes now. */
    signedOut: (handle: string, everywhere: boolean) =>
      endpoint.signedOut(digest(handle).toString('hex'), everywhere),
    close() {
      clearInterval(checking);
      endpoint.close();
    },
  };
}

async function readCompanyCalendar(
  client: pg.PoolClient,
  companyId: string,
): Promise<BusinessCalendar | null> {
  const { rows } = await client.query<{ zone: string; boundary: string }>(
    `SELECT time_zone AS zone, to_char(business_day_boundary, 'HH24:MI:SS') AS boundary
       FROM platform.business_calendar_read($1)`,
    [companyId],
  );
  return rows[0]
    ? { timeZone: rows[0].zone, businessDayBoundary: rows[0].boundary }
    : null;
}
