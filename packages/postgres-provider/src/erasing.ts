/**
 * OUTSIDE-1, piece E1 (migration `erasing_rules`): a rule that says how long the
 * words and files of a record are kept, its yes, and the list in which every
 * record stands before its day. SQL decides all of it. NOTHING here erases, and
 * nothing here can widen what was signed.
 */
import type { Pool, PoolClient } from 'pg';

import {
  erasingFieldsOf,
  erasingNoteOf,
  type ErasingField,
} from '../../canonical-model/src/erasing.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { liveDesignIdsOf, designsOf } from './former-starting-values.js';
import {
  withActivationVerifierTransaction,
  withoutReadSnapshot,
  withTrustedRequestTransaction,
} from './request-context.js';

/** The signed decision's kind (0092's registry). */
export const ERASING_DECISION = 'eraseByRule';

/** Why something was refused, in the words of the migration. */
export const ERASING_REFUSALS = [
  'companies',
  'holdTheRecord',
  'mayNotHold',
  'noBackupDays',
  'noRestoreNumber',
  'notChecked',
  'notOpenedHere',
  'ownerOnly',
  'read',
  'ruleUnreadable',
  'sayWhy',
  'unavailable',
] as const;
export type ErasingRefusal = (typeof ERASING_REFUSALS)[number];
export const erasingRefusalOf = (error: unknown): ErasingRefusal => {
  const found = ERASING_REFUSALS.find(
    (one) => error instanceof Error && error.message === `erasing.${one}`,
  );
  if (!found) throw error;
  return found;
};

/** A field an earlier design had: nobody sees it, and what was typed is kept. */
export interface ErasingLeft {
  readonly entityId: string;
  readonly fieldId: string;
  readonly type: string;
  readonly label: string;
  readonly kind: 'field' | 'files';
  readonly typeGone: boolean;
  readonly filled: number;
}
interface SignedPart {
  readonly kind: string;
  readonly label: string;
  readonly noProof?: true;
}
export interface ErasingRuleShown {
  readonly entityId: string;
  readonly type: string;
  readonly title: string;
  readonly parts: Readonly<Record<string, SignedPart>>;
  readonly after: { readonly kind: string; readonly label: string };
  readonly days: number;
  readonly atLeast?: number;
  readonly stages?: string | readonly string[];
  readonly stagesSaid?: string;
}
export interface ErasingSigned {
  readonly id: string;
  readonly state: 'draft' | 'half' | 'live' | 'stopped';
  readonly companies: readonly string[];
  readonly shared: boolean;
  readonly signed: {
    readonly rule: ErasingRuleShown;
    readonly gone: readonly ErasingLeft[];
    readonly left: readonly ErasingLeft[];
    readonly due: number;
    readonly soon: number;
  };
  /** The design says more than was signed: that waits. */
  readonly waits: boolean;
  readonly atYes: number;
  readonly holdsNow: ErasingRuleShown | null;
  readonly draftedBy: string | null;
  readonly draftedAt: string;
  readonly mine: boolean;
  readonly firstBy: string | null;
  readonly secondBy: string | null;
  readonly liveAt: string | null;
  readonly alone: boolean;
  readonly departures: readonly unknown[] | null;
  readonly stoppedAt: string | null;
  readonly stoppedBy: string | null;
  readonly stopReason:
    'design' | 'many' | 'person' | 'read' | 'replaced' | 'restored' | null;
  readonly stopSaid: string | null;
  readonly listed: number;
  readonly ready: number;
}
export interface ErasingShown {
  readonly checked: boolean;
  readonly readBy: string | null;
  readonly shared: boolean;
  readonly settings: { readonly backupDays: number } | null;
  readonly clock: { readonly ranAt: string } | null;
  readonly lastNight: {
    readonly on: string;
    readonly outcome: 'clock' | 'ran' | 'unanswered';
    readonly said: string | null;
  } | null;
  /** What holds the whole type, also when no rule holds. */
  readonly holds: readonly ErasingHeldBy[];
  readonly rules: readonly ErasingSigned[];
}
export interface ErasingPreview {
  readonly due: number;
  readonly soon: number;
  readonly left: readonly ErasingLeft[];
  readonly unanswered: readonly string[];
  readonly wholeFiles: boolean;
  readonly records: readonly {
    readonly record: string;
    readonly company: string | null;
    readonly due: string;
    readonly waits: string | null;
    readonly rests: string | null;
  }[];
}
export interface ErasingListed {
  readonly item: string;
  readonly kind: 'file' | 'message' | 'record';
  readonly entity: string;
  readonly company: string | null;
  readonly rule: string;
  readonly design_rule: string;
  readonly due_at: Date;
  readonly nights: number;
  readonly ready_on: string | null;
  readonly waits: string | null;
  readonly rests: string | null;
  readonly hold: string | null;
  readonly why: string | null;
  /** Null: no hold. False: not yet kept outside. */
  readonly outside: boolean | null;
  readonly may_hold: boolean;
}
/** One "Do not erase". Without `hold`: only that there is one is told. */
export interface ErasingHeldBy {
  readonly hold?: string;
  readonly type?: boolean;
  readonly reason: string;
  readonly at?: string;
  readonly by?: string | null;
  readonly keptOutside?: boolean;
}
export interface ErasingOfRecord {
  readonly owner: boolean;
  readonly mayHold: boolean;
  /** It is a line of another record, which is held in its place. */
  readonly line: boolean;
  /** Its type is in no design any more, so no page names it. */
  readonly gone: boolean;
  readonly holds: readonly ErasingHeldBy[];
}
export interface ErasingNews {
  readonly owner: boolean;
  readonly brakes: readonly {
    readonly what: 'clock' | 'many';
    readonly rule?: string;
    readonly type?: string;
    readonly said?: string;
    readonly at?: string;
  }[];
  readonly told: readonly {
    readonly at: string;
    readonly what:
      | 'changed'
      | 'clock'
      | 'confirm'
      | 'live'
      | 'many'
      | 'stopped'
      | 'unanswered';
    readonly number: number | null;
    readonly said: string | null;
    readonly type: string | null;
    readonly rule: string | null;
  }[];
}

export interface ErasingGateway {
  /** Null: not opened here, or not an owner. */
  shown(view: never, rule: string): Promise<ErasingShown | null>;
  preview(
    view: never,
    rule: string,
    companies: readonly string[],
  ): Promise<ErasingPreview | ErasingRefusal>;
  /** Written down for the yes on Decisions; no record stands in a list by it. */
  prepare(
    view: never,
    rule: string,
    companies: readonly string[],
    oldFields: readonly string[],
  ): Promise<ErasingRefusal | null>;
  stop(view: never, id: string): Promise<ErasingRefusal | null>;
  look(view: never): Promise<ErasingRefusal | null>;
  listed(
    view: never,
    company: string | null,
    rule: string | null,
    /** So many from the first on are passed over, and so many are read. */
    page: { readonly skip: number; readonly most: number },
  ): Promise<readonly ErasingListed[]>;
  ofRecord(
    view: never,
    entity: string,
    record: string,
  ): Promise<ErasingOfRecord | null>;
  hold(
    view: never,
    entity: string,
    record: string | null,
    reason: string,
  ): Promise<ErasingRefusal | null>;
  holdOff(
    view: never,
    hold: string,
    reason: string,
  ): Promise<ErasingRefusal | null>;
  /** Null: nothing to be told. */
  news(view: never): Promise<ErasingNews | null>;
}

export function createErasingGateway(pool: Pool): ErasingGateway {
  const inTurn = <T>(
    view: never,
    work: (client: Pick<PoolClient, 'query'>) => Promise<T>,
  ) =>
    withoutReadSnapshot(() =>
      withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        work,
      ),
    );
  const ask = <T>(view: never, does: string, ...values: readonly unknown[]) =>
    inTurn(
      view,
      async (client) =>
        (
          await client.query<{ answer: T }>(
            `SELECT platform.erasing_${does}(${values.map((_, at) => `$${String(at + 1)}`).join(',')}) AS answer`,
            [...values],
          )
        ).rows[0]!.answer,
    );
  const press = (view: never, does: string, ...values: readonly unknown[]) =>
    ask(view, does, ...values).then(() => null, erasingRefusalOf);
  return {
    shown: (view, rule) => ask(view, 'shown', rule),
    preview: (view, rule, companies) =>
      ask<ErasingPreview>(view, 'preview', rule, companies).catch(
        erasingRefusalOf,
      ),
    prepare: (view, rule, companies, oldFields) =>
      press(view, 'rule_prepare', rule, companies, oldFields),
    stop: (view, id) => press(view, 'rule_stop', id),
    look: (view) => press(view, 'look'),
    listed: (view, company, rule, { skip, most }) =>
      inTurn(
        view,
        async (client) =>
          (
            await client.query<ErasingListed>(
              'SELECT * FROM platform.erasing_listed($1,$2,$3,$4)',
              [company, rule, skip, most],
            )
          ).rows,
      ),
    ofRecord: (view, entity, record) => ask(view, 'of_record', entity, record),
    hold: (view, entity, record, reason) =>
      press(view, 'hold', entity, record, reason),
    holdOff: (view, hold, reason) => press(view, 'hold_off', hold, reason),
    news: (view) => ask(view, 'news'),
  };
}

/** Whole releases are read; the rest comes in the next pass. */
const NOTES_PER_PASS = 20;

/** What designs that were live once had and this one has not, each with the last
 * design that had it: its name and its place are read from that one. */
export function leftBehind(
  now: unknown,
  earlier: readonly { readonly id: string; readonly design: unknown }[],
): readonly (ErasingField & { readonly design: string })[] {
  const keyOf = (one: ErasingField) => `${one.entityId} ${one.fieldId}`;
  const here = new Set(erasingFieldsOf(now).map(keyOf));
  const found = new Map<string, ErasingField & { readonly design: string }>();
  for (const { id, design } of earlier)
    for (const field of erasingFieldsOf(design))
      if (!here.has(keyOf(field)))
        found.set(keyOf(field), { ...field, design: id });
  return [...found.values()];
}

/**
 * Staff worker: writes the note of each release that went live, in turn, and
 * with it what of each signed rule still holds. Nothing where the installer's
 * word is not stored. Every rule stands still until its release is noted.
 */
export async function writeErasingNotes(
  verifier: Pool,
  runtime: Pool,
  context: TrustedRequestContext,
): Promise<number> {
  const scope = [context.tenantId, context.environmentId];
  for (let written = 0; written < NOTES_PER_PASS; written += 1) {
    const [due] = await withActivationVerifierTransaction(
      verifier,
      context,
      async (client) =>
        (
          await client.query<{ fence: string; design: string }>(
            'SELECT fence, design FROM platform.erasing_note_due($1, $2)',
            scope,
          )
        ).rows,
    );
    if (!due) return written;
    const { now, left } = await withTrustedRequestTransaction(
      runtime,
      context,
      async (client) => {
        const ids = await liveDesignIdsOf(client, context, due.fence);
        // One after the other, and only what is asked of each is kept.
        let now: unknown;
        const earlier: { id: string; design: unknown }[] = [];
        for await (const { id, design } of designsOf(client, context, ids)) {
          if (id === due.design) now = design;
          else earlier.push({ id, design: fieldsOnly(design) });
        }
        if (now === undefined)
          throw new Error(`release revision ${due.design} cannot be read`);
        return { now, left: leftBehind(now, earlier) };
      },
    );
    await withActivationVerifierTransaction(verifier, context, (client) =>
      client.query('SELECT platform.erasing_note_write($1, $2, $3, $4, $5)', [
        ...scope,
        due.fence,
        JSON.stringify(erasingNoteOf(now)),
        JSON.stringify(left),
      ]),
    );
  }
  return NOTES_PER_PASS;
}
const fieldsOnly = (design: unknown) => {
  const { entities, fields, documentFields } = design as Record<
    string,
    unknown
  >;
  return { entities, fields, documentFields };
};

/** One look of the worker's own login at the night of each tenant. The database
 * says whether tonight ran already, and by its own clock. */
export async function erasingNight(
  workflowWorker: Pick<Pool, 'query'>,
): Promise<readonly { readonly environment: string; readonly went: string }[]> {
  return (
    await workflowWorker.query<{ environment: string; went: string }>(
      'SELECT environment, went FROM platform.erasing_night()',
    )
  ).rows;
}
