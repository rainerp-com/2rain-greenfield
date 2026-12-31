/**
 * AI-SEND-1: one company with two record types that no line of the program
 * names (Barrels with a price, Moorings with none), the list of what is asked of
 * a person, the button for limits, and "Send a message" on a list and on a
 * record of its own. Everything is made as Customize makes it.
 *
 * Ana has an account and the AI; Ben is a colleague of hers who may not see the
 * barrels. Carl and Dora are colleagues with an account and no way in here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type {
  ConversationEntry,
  ModelAdapter,
} from '../../packages/operations-agent/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { aiLimitButtons } from './ai-limit-buttons.js';
import {
  booksAuthored,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import { NO_OTHER_CURRENCIES } from './books-design.js';
import { questionList } from './question-list.js';
import { sendButton } from './send-button.js';

export const N = 'northstar.app:';
export const BARRELS = 'custom_barrels';
export const MOORINGS = 'custom_moorings';
export const PRICE = `${N}field.${BARRELS}_prix`;
export const BARREL_LIST = `${N}query.${BARRELS}_list`;
export const [ANA, BEN, CARL, DORA] = [
  'Ana Birch',
  'Ben Cole',
  'Carl Duff',
  'Dora Ek',
] as const;
export type Actor = 'manager' | 'buyer';
/** Ana owns the business; Ben does not. */
export const ACTORS: Readonly<Record<string, Actor>> = {
  [ANA]: 'manager',
  [BEN]: 'buyer',
};
export const cookie = (actor: Actor) => `northstar-demo-actor=${actor}`;

/** The design, and what was put on it. */
export function tellDesign() {
  const asks = questionList(booksAuthored([]));
  const limits = aiLimitButtons(booksAuthored([]));
  const plain = [
    NO_OTHER_CURRENCIES,
    ...asks.patches,
    ...limits,
    {
      kind: 'addRecordType',
      label: 'Barrels',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        {
          label: 'Prix',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Moorings',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ] as unknown as readonly Json[];
  const authored = booksAuthored(plain) as Json;
  const onList = sendButton(
    authored,
    `${N}surface.${MOORINGS}_list`,
    'Tell somebody',
  );
  const onRecord = sendButton(
    authored,
    `${N}surface.${BARRELS}_detail`,
    'Send a message',
  );
  /** A second button to answer, which the company worded itself. */
  const worded = sendButton(authored, asks.page, 'See to it', 'answerAsk');
  return {
    chain: [...plain, onList, onRecord, worded],
    asks,
    addLimit: String((limits[0] as unknown as Json).actionId),
    onList: onList.actionId,
    onRecord: onRecord.actionId,
  };
}

export const listPage = (local: string, company = COMPANY) =>
  `/?${new URLSearchParams({
    surface: `${N}surface.${local}_list`,
    [`${N}parameter.${local}_list_legal_entity_scope`]: company,
  }).toString()}`;
export const recordPage = (
  local: string,
  recordId: string,
  company = COMPANY,
) =>
  `/?${new URLSearchParams({
    surface: `${N}surface.${local}_detail`,
    record: recordId,
    [`${N}parameter.${local}_get_legal_entity_scope`]: company,
  }).toString()}`;

export async function tellWorld(w: MonthlyBooksWorld) {
  const { runtime } = w.app;
  const { scope } = runtime.agentRuns!;
  const as = <T>(
    actor: Actor,
    work: (view: RequestRuntimeView) => Promise<T>,
  ) => runtime.entry.run({ headers: { cookie: cookie(actor) } }, work);
  const principalOf = (actor: Actor) =>
    as(actor, (view) => Promise.resolve(view.principalId));
  const account = (principal: string, name: string) =>
    w.pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES ($1,$2,$3,sha256(convert_to($4,'UTF8')),$4,'none','active')`,
      [scope.tenant_id, scope.environment_id, principal, name],
    );
  const people: Record<string, string> = {};
  for (const [name, actor] of Object.entries(ACTORS)) {
    people[name] = await principalOf(actor);
    await account(people[name], name);
  }
  const role = (
    await w.pool.query<{ role: string }>(
      'SELECT role_id AS role FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL LIMIT 1',
      [people[BEN]],
    )
  ).rows[0]!.role;
  /** Another one with an account; `company` null: in every company. */
  const hire = async (name: string, company: string | null = null) => {
    const principal = (people[name] = randomUUID());
    await account(principal, name);
    await w.pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [scope.tenant_id, scope.environment_id, principal, role, company],
    );
    return principal;
  };
  await hire(CARL);
  await hire(DORA);
  const standing = (name: string, status: 'active' | 'inactive') =>
    w.pool.query(
      'UPDATE platform.staff_accounts SET status=$2 WHERE display_name=$1',
      [name, status],
    );
  const { rowCount } = await w.pool.query(
    `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
       FROM platform.current_policy_memberships m
      WHERE m.principal_id=$1 AND m.role_id=g.role_id AND g.revoked_at IS NULL AND g.permission_id LIKE $2
        AND NOT EXISTS (SELECT FROM platform.current_policy_memberships o WHERE o.principal_id=$3 AND o.role_id=g.role_id)`,
    [people[BEN], `%${BARRELS}%`, people[ANA]],
  );
  assert.ok(rowCount, 'Ben could not see the barrels anyway');

  const world = worldOver(runtime, 'tell', w.databaseUrl, 'tell');
  const made = async (local: string, input: object) => {
    const recordId = randomUUID();
    const done = await world.invoke(`${local}_create`, {
      recordId,
      relations: {},
      ...input,
    } as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  const barrel = await made(BARRELS, {
    legalEntityId: COMPANY,
    values: { [`${N}field.${BARRELS}_name`]: 'Barrel 7', [PRICE]: '118.75' },
  });
  const mooring = await made(MOORINGS, {
    legalEntityId: COMPANY,
    values: { [`${N}field.${MOORINGS}_name`]: 'Mooring 3' },
  });
  const second = await made('legal_entity', {
    values: {
      [`${N}field.legal_entity_name`]: 'Second company',
      [`${N}field.legal_entity_code`]: 'SECD',
      [`${N}field.legal_entity_is_default`]: false,
      [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
    },
  });
  interface Told {
    readonly id: string;
    readonly by: string;
    readonly to: string;
    readonly words: string;
    readonly chat: string | null;
    readonly status: string;
    readonly about: string | null;
  }
  /** Every message that there is, or those with these words. */
  const told = async (words: string | null = null) =>
    (
      await w.pool.query<Told>(
        `SELECT q.proposal_id AS id,b.display_name AS by,t.display_name AS to,q.ask_body->>'words' AS words,q.ask_body->>'chat' AS chat,q.status,q.record_id AS about
           FROM platform.workflow_proposals q JOIN platform.staff_accounts b ON b.principal_id=q.told_by JOIN platform.staff_accounts t ON t.principal_id=q.asked_of
          WHERE q.asked_by='tells' AND ($1::text IS NULL OR strpos(q.ask_body->>'words',$1)>0) ORDER BY q.proposed_at,q.proposal_id`,
        [words],
      )
    ).rows;
  return {
    ...{ runtime, scope, as, people, hire, standing, told },
    ...{ barrel, mooring, second },
  };
}

// ------------------------------------------------------------ the made-up model
export interface Call {
  readonly name: string;
  readonly input: unknown;
}
export const tell = (
  to: string,
  words: string,
  on?: { readonly type: string; readonly recordId: string },
) => ({ act: 'send', answers: { to, words }, ...(on && { on }) });
const plan = (...intents: readonly unknown[]): Call => ({
  name: 'erp_plan',
  input: { intents },
});
/**
 * It does what is written, one line a step:
 * - `plan <json>`: a plan with these intents, once more where it was told first
 *   what somebody may not see;
 * - `look`: reads the barrels;
 * - `question <json>`: asks a colleague.
 * `<price>` in what is written becomes the price it read, in its own words.
 * Then it says what its last tool answered. Anything else: "heard".
 */
export function scripted(): ModelAdapter & { readonly read: string[] } {
  const read: string[] = [];
  const think = (text: string, results: readonly string[]): Call | string => {
    const calls = [...text.matchAll(/^(plan|look|question)(?: (.*))?$/gmu)].map(
      ([, what, json]): Call =>
        what === 'look'
          ? {
              name: 'erp_query',
              input: { queryId: BARREL_LIST },
            }
          : what === 'question'
            ? { name: 'person_ask', input: JSON.parse(json!) as unknown }
            : plan(
                ...(JSON.parse(
                  json!.replaceAll('<price>', '118.75 CAD'),
                ) as unknown[]),
              ),
    );
    if (calls.length === 0) return 'heard';
    const again = results.filter((one) =>
      /not (?:sent|asked) yet/u.test(one),
    ).length;
    return (
      (again > 4 ? undefined : calls[results.length - again]) ??
      `then: ${results.join('\n')}`
    );
  };
  return {
    read,
    modelId: 'made-up',
    next({
      conversation,
    }: {
      readonly conversation: readonly ConversationEntry[];
    }) {
      const at = conversation.findLastIndex(({ role }) => role === 'user');
      const { text } = conversation[at] as { text: string };
      const results = conversation
        .slice(at)
        .flatMap((entry) =>
          entry.role === 'tool'
            ? entry.results.map(({ content }) => content)
            : [],
        );
      read.push(...results.slice(-1));
      const said = think(text, results);
      return Promise.resolve({
        text: typeof said === 'string' ? said : '',
        toolCalls:
          typeof said === 'string' ? [] : [{ ...said, id: randomUUID() }],
        stop: typeof said === 'string' ? ('end' as const) : ('tools' as const),
        usage: {
          inputTokens: 100,
          outputTokens: 10,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      });
    },
  };
}
