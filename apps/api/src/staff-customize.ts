import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  moveApprovalTargets,
  parseCustomizationPatch,
  type CustomizationPatch,
  type CustomizationTargets,
  type DraftingModel,
} from '../../../packages/customization/src/index.js';
import {
  type DraftOutcome,
  type PatchRecord,
  type PostgresCustomizationService,
  type StaffDescribeScope,
} from '@north-star/postgres-provider/customization-service';
import {
  isStaffRequest,
  withReadSnapshot,
  withTrustedRequestRead,
} from '@north-star/postgres-provider/request-context';
import {
  databaseConflict,
  type CustomizeReviewOffer,
  type CustomizeScreenService,
} from '../../web/src/customize-screen.js';
import {
  everyKindOpened,
  isReviewedPart,
  STAFF_ACTS_OPENABLE,
  STAFF_REVIEWABLE,
  treesOnlyAdded,
  type OpenedKinds,
} from '../../../packages/postgres-provider/src/staff-review-kinds.js';
import { AssistantSpendingStop } from '../../../packages/postgres-provider/src/assistant-spending.js';
import { toldTo } from '../../../packages/canonical-model/src/config-told.js';
import { recordReadQuery } from '../../../packages/canonical-model/src/record-read-query.js';
import { PINNED_STAFF_DEFINITION_SQL } from '../../../packages/postgres-provider/src/staff-field-preview.js';
import type { goLiveProbe } from '../../../packages/postgres-provider/src/go-live-probe.js';
import { submitConfirmed } from '../../../packages/postgres-provider/src/staff-refund-draft.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { StaffDrafting } from './staff-drafting.js';
import { check } from './staff-protocol.js';
import { WHOLE_ID } from '../../../packages/canonical-model/src/record-id.js';

/**
 * SIGNIN-PAGE-1: the Customize page for a signed-in person, off unless the
 * deployment sets `STAFF_ERP_CUSTOMIZE=on`. Unset is off; any other value, or
 * the page without the drafting it needs, stops the process at start.
 */
export function staffCustomizeSetting(
  value: string | undefined,
  drafting: boolean,
): boolean {
  check(value === undefined || value === 'on' || value === 'off');
  check(value !== 'on' || drafting);
  return value === 'on';
}

/**
 * `STAFF_ERP_ASSISTANT`: `on` is "Describe a new record with lines" as before;
 * `changes` adds "Describe a change" on the signed-in Customize page, so it
 * needs that page.
 */
export function staffAssistantSetting(
  value: string | undefined,
  customize: boolean,
): { readonly model: boolean; readonly changes: boolean } {
  check(
    value === undefined ||
      value === 'on' ||
      value === 'off' ||
      value === 'changes',
  );
  check(value !== 'changes' || customize);
  return {
    model: value === 'on' || value === 'changes',
    changes: value === 'changes',
  };
}

/** The reads and drafts the page needs beside `StaffDrafting`. */
export interface StaffCustomizeSource {
  readonly status: PostgresCustomizationService['status'];
  readonly targets: PostgresCustomizationService['targets'];
  readonly today: PostgresCustomizationService['today'];
  /** Rebuilds the saved change on the one compile queue. */
  readonly reviewChange: (
    ...args: Parameters<PostgresCustomizationService['reviewChange']>
  ) => Promise<
    | Awaited<ReturnType<PostgresCustomizationService['reviewChange']>>
    | Exclude<DraftOutcome, { status: 'drafted' }>
  >;
  readonly draftFromRequest: PostgresCustomizationService['draftFromRequest'];
  /** GATE-1: what does not fit in a set-up. Absent: nobody is told here. */
  readonly setupFindings?: PostgresCustomizationService['setupFindings'];
  /** CURE-1: fixes for one of them, each tried as a draft of this person. */
  readonly setupCures?: PostgresCustomizationService['setupCures'];
  /** STOP-1: there only with its switch on. */
  readonly versionWaits?: PostgresCustomizationService['versionWaits'];
  readonly versionFindings?: PostgresCustomizationService['versionFindings'];
  /** STOP-FIXES-1: there only with its own switch on. */
  readonly smallFix?: PostgresCustomizationService['smallFix'];
  /** The kinds the installer opened, read for this person. */
  readonly staffOpenedKinds: PostgresCustomizationService['staffOpenedKinds'];
}

/** What a signed-in person may draft and send, by who wrote the change. */
export interface OpenReviewKinds {
  /** Kinds a person's own form may send alone. */
  readonly byPerson: readonly string[];
  /** Kinds the assistant may write; a person still sends them. */
  readonly byAssistant: readonly string[];
  /** Kinds that may be members of a set made on this page. */
  readonly inSet: readonly string[];
}

/** What “A new record type” writes into one change. */
const NEW_TYPE = [
  'addRecordType',
  'addLink',
  'addLineTable',
  'declareLifecycle',
] as const;
/**
 * The one reader of the open kinds: what a staff review admits with nothing
 * opened, and what the installer opened for this customer (`staffOpenedKinds`,
 * SIGNIN-KINDS-1; empty until then). A set is admitted beside those only in
 * the exact shapes of the ready forms, which this page does not make: so no
 * kind may be a member of a set here, but for the two presses this page has that
 * make several changes of one kind: every part whose buttons a page has
 * (PART-OPEN-1), and the ticked buttons of acts that were opened by their own
 * names (OPEN-FOUR-1 on two types of work and STOCK-REASON-1 on several pages).
 * OPEN-MORE-1 adds a bookable type with its first booking, or a new type
 * with its links, lines and stages. BOOKING-SET-FORM-1 adds a booking set
 * with the calendar that shows it. Each change must be open on its own.
 * A staff role stays with its own form, which counts who would lose something.
 */
export function openReviewKinds(
  opened: OpenedKinds = new Set(),
): OpenReviewKinds {
  const alone = (channel: string) =>
    [...new Set([...(STAFF_REVIEWABLE[channel] ?? []), ...opened])].filter(
      (kind) => kind !== 'changeSet' && kind !== 'saveStaffRole',
    );
  return {
    byPerson: alone('visualBuilder'),
    byAssistant: alone('conversationalAi'),
    inSet: [
      'declareEnginePart',
      ...STAFF_ACTS_OPENABLE,
      'declareBookableResource',
      'declareBookingSlot',
      'addCalendarResourceRowsRevision',
      'declareBookingSet',
      ...NEW_TYPE,
    ].filter((kind) => opened.has(kind)),
  };
}

/** One sentence for a type that is not there and one that may not be read. */
const noSuchType = (): DraftOutcome =>
  Object.freeze({
    status: 'refused',
    code: 'CUSTOMIZE_TARGET_NOT_FOUND',
    message: 'There is no such record type here.',
  });

/**
 * True when a change names something `known` leaves out: a hidden ID at any
 * depth, or a record type that does not exist, so the two answer alike. A set
 * may name the types it adds itself, so there only what is hidden counts.
 *
 * PART-OPEN-1: a part that is added carries the platform's own list of what comes
 * with it. Until it is there nobody can read those pages, so they are no secret of
 * this company; the part and the page the person named are asked as ever. What
 * is taken off is asked whole: its list may be of pages this person may not see.
 */
export function namesUnavailable(
  change: CustomizationPatch,
  known: {
    readonly entities: ReadonlySet<string>;
    readonly hidden: ReadonlySet<string>;
  },
): boolean {
  const single = change.kind !== 'changeSet';
  const unavailable = (value: unknown): boolean =>
    typeof value === 'string'
      ? known.hidden.has(value) ||
        (single && value.includes(':entity.') && !known.entities.has(value))
      : typeof value === 'object' &&
        value !== null &&
        Object.values(value).some(unavailable);
  const { patches, ...ofTheSet } =
    change.kind === 'changeSet' ? change : { patches: [change] };
  return (
    // What a set says of itself: the types it would share, by ID and name.
    unavailable(ofTheSet) ||
    patches.some((one) =>
      unavailable(
        one.kind === 'declareEnginePart' && one.show && one.writes
          ? { ...one, writes: { ...one.writes, things: [] } }
          : one,
      ),
    )
  );
}

const NOT_OPEN = 'This kind of change is not open here yet.';
/** OPEN-MORE-1: what a change that was made by hand reads, or an older page. */
const PARTS_STAY =
  'A tree can be added to a page here, and everything else on that page stays as it is. Open Customize again and use “Put a tree on a page”.';
const notOpen = (message: string = NOT_OPEN): DraftOutcome =>
  Object.freeze({
    status: 'refused',
    code: 'CUSTOMIZE_KIND_NOT_OPEN',
    message,
  });

/** True when every kind the change carries is open to that writer. */
export function changeIsOpen(
  change: CustomizationPatch,
  open: OpenReviewKinds,
  writer: 'byPerson' | 'byAssistant',
): boolean {
  // One question for both lists: a button that starts a workflow is an
  // automation and stays closed with every other opened button.
  if (change.kind !== 'changeSet')
    return everyKindOpened(change, new Set(open[writer]));
  // Sharing rewrites a set's members after this check, so it is not open. (A
  // role, a workflow or a calculation is never a member: the set's own shape.)
  return (
    change.reuse === undefined &&
    change.reuseReport === undefined &&
    everyKindOpened(change, new Set(open.inSet))
  );
}

/**
 * The kinds that can be described with the names of records, fields and
 * stages alone. Any other kind needs more said to the model than may leave.
 */
const DESCRIBABLE: ReadonlySet<string> = new Set([
  'addDateTimeField',
  'addField',
  'addLineTable',
  'addLink',
  'addRecordType',
  'requireApproval',
]);

type Definition = ReturnType<typeof parseNormalizedApplicationPackageJson>;

/** Every ID that names, or belongs to, a record type in `hidden`. */
export function hiddenIds(
  definition: Definition,
  hidden: ReadonlySet<string>,
): ReadonlySet<string> {
  const ids = new Set(hidden);
  const target = (value: unknown) =>
    (value as { readonly targetId?: string } | undefined)?.targetId;
  type Row = Readonly<Record<string, unknown>>;
  const rows = (value: unknown) => (value ?? []) as readonly Row[];
  const add = (row: Row, key: string) => ids.add(String(row[key]));
  for (const row of rows(definition.fields))
    if (hidden.has(target(row.entity) ?? '')) add(row, 'fieldId');
  for (const row of rows(definition.queries))
    if (hidden.has(target(row.sourceEntity) ?? '')) add(row, 'queryId');
  for (const row of rows(definition.operations))
    if (hidden.has(target((row.effect as Row | undefined)?.entity) ?? ''))
      add(row, 'operationId');
  for (const row of rows(definition.relations))
    if (hidden.has(target(row.sourceEntity) ?? '')) add(row, 'relationId');
  for (const row of rows(definition.surfaces))
    if (ids.has(target(row.dataSource) ?? '')) add(row, 'surfaceId');
  // BOOKING-SET-FORM-1: a booking of or by such a type, and a set it is in.
  const bookings = rows(definition.operations).flatMap(({ booking }) =>
    booking ? [booking as Row] : [],
  );
  for (const row of bookings)
    if (
      row.slotId &&
      [row.ownerEntity, row.resourceEntity].some((one) =>
        hidden.has(String(one)),
      )
    )
      add(row, 'slotId');
  for (const row of bookings)
    if (
      row.setId &&
      [row.ownerEntity, ...((row.slots ?? []) as readonly unknown[])].some(
        (one) => ids.has(String(one)),
      )
    )
      add(row, 'setId');
  return ids;
}

/** Drops every listed item that names a hidden ID, at any depth. */
export function withoutHidden<T>(value: T, hidden: ReadonlySet<string>): T {
  const names = (item: unknown): boolean =>
    typeof item === 'string'
      ? hidden.has(item)
      : typeof item === 'object' &&
        item !== null &&
        !Array.isArray(item) &&
        Object.values(item).some(names);
  const clean = (item: unknown): unknown =>
    Array.isArray(item)
      ? item.filter((one) => !names(one)).map(clean)
      : typeof item === 'object' && item !== null
        ? Object.fromEntries(
            Object.entries(item).map(([key, one]) => [key, clean(one)]),
          )
        : item;
  return clean(value) as T;
}

/** Only names: record types, and the moves and stages of each. */
export function describedNames(
  targets: CustomizationTargets,
  definition: Definition,
): CustomizationTargets {
  const machines = (definition.stateMachines ?? []) as unknown as readonly {
    readonly entity: { readonly targetId: string };
    readonly states: readonly { readonly label: string }[];
  }[];
  const listed = new Set(targets.recordTypes.map(({ entityId }) => entityId));
  return {
    recordTypes: targets.recordTypes.map(
      ({ entityId, label, tenantAuthored, parent }) => ({
        entityId,
        label,
        tenantAuthored,
        ...(parent && { parent }),
      }),
    ),
    linkTargets: (targets.linkTargets ?? []).map(
      ({ entityId, label, companyOwned }) => ({
        entityId,
        label,
        companyOwned,
      }),
    ),
    namedMoves: moveApprovalTargets(definition)
      .filter(({ entity }) => listed.has(entity))
      .map(({ entity, label, moves }) => ({
        entityId: entity,
        label,
        moves: moves.map(({ action }) => action),
        stages:
          machines
            .find((machine) => machine.entity.targetId === entity)
            ?.states.map((state) => state.label) ?? [],
      })),
    choiceFields: [],
    lists: [],
  };
}

/** The longest request "Describe a change" passes on, as on the Builder. */
const DESCRIBE_LIMIT = 2000;
const MADE_IN_FORMS: ReadonlySet<string> = new Set([
  'changeSet',
  'saveStaffRole',
]);
const MADE_ELSEWHERE =
  'This change was made with a form of its own. Open that form in Customize on a record to send it for review.';

type NotDrafted = Exclude<DraftOutcome, { status: 'drafted' }>;
const DOES_NOT_FIT =
  'This change does not fit the rest of the application. Nothing was saved. Ask the owner to make it.';
/**
 * BATCH-267: a refusal is written with the names of the record types it is
 * about (PAIRS-FIX-1). One that names a type this person may not read, by its
 * label or an ID, reaches them as one general sentence and nothing else.
 */
export function refusedWithoutNames(
  outcome: NotDrafted,
  read: HiddenNames,
): NotDrafted {
  return namesHidden(outcome, read)
    ? {
        status: 'refused',
        code: 'CUSTOMIZE_CHANGE_DOES_NOT_FIT',
        message: DOES_NOT_FIT,
      }
    : outcome;
}
/** BOOKING-SET-FORM-1: and what is thrown where a change is worked out of the
 * whole design, which this person may not read all of. */
export function workedWithoutNames<T>(work: () => T, read: HiddenNames): T {
  try {
    return work();
  } catch (error) {
    if (!namesHidden(error instanceof Error ? error.message : error, read))
      throw error;
    throw new Error(DOES_NOT_FIT);
  }
}

interface HiddenNames {
  readonly hidden: ReadonlySet<string>;
  readonly hiddenLabels: readonly string[];
}
/** True where something names a type this person may not read. */
function namesHidden(what: unknown, read: HiddenNames): boolean {
  const said = JSON.stringify(what).toLowerCase();
  const names = (text: string) => {
    const escaped = JSON.stringify(text)
      .slice(1, -1)
      .toLowerCase()
      .replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
    return new RegExp(
      String.raw`(?<![\p{L}\p{N}_])${escaped}(?![\p{L}\p{N}_])`,
      'u',
    ).test(said);
  };
  return [...read.hidden, ...read.hiddenLabels].some(names);
}
/** ROAD-SIGNED-2: nobody answers for what they may not read. */
const NOT_YOURS_TO_ANSWER =
  'A new version of the application needs answers from your company, and one of them is about something that you may not open. Somebody who may read all of it answers, such as the owner.';
export const questionsFor = <T>(
  questions: T | null,
  read: HiddenNames,
): T | { readonly withheld: string } | null =>
  questions && namesHidden(questions, read)
    ? { withheld: NOT_YOURS_TO_ANSWER }
    : questions;
/** ROAD-SIGNED-1: such a sentence is said without the name. */
const NOT_YOURS_TO_READ =
  'It also changes something that you may not open. Whoever approves it reads what.';

/**
 * A provider's failure reads as one plain sentence; its own words, which may
 * carry anything, never reach the page. A call the company's spending limit
 * does not allow was never sent, and says so.
 */
export function plainlyFailing(model: DraftingModel): DraftingModel {
  return {
    modelId: model.modelId,
    next: async (turn) => {
      try {
        return await model.next(turn);
      } catch (error) {
        // SIGNIN-KEY-1: the company's limit allowed no call; its own sentence.
        if (error instanceof AssistantSpendingStop)
          throw Object.assign(new Error(error.message), {
            code: 'CUSTOMIZE_ASSISTANT_LIMIT',
          });
        console.error('STAFF_ASSISTANT_UNAVAILABLE');
        throw Object.assign(
          new Error(
            'The assistant is not available right now. Nothing was saved. Use a form, or try again later.',
          ),
          { code: 'CUSTOMIZE_AI_UNAVAILABLE' },
        );
      }
    },
  };
}

const DESCRIBE_NOTE =
  'What you type here, and the names of your record types, fields and stages, are sent to the AI provider this company uses. No record is sent. You read the change and send it for review yourself.';

/** The page's service: nothing on it approves, activates, recovers or rolls back. */
export type StaffCustomizeScreenService = Omit<
  CustomizeScreenService,
  'activate' | 'approve' | 'recover' | 'rollback' | 'review'
> & {
  readonly activate?: never;
  readonly approve?: never;
  readonly recover?: never;
  readonly rollback?: never;
  readonly review: NonNullable<CustomizeScreenService['review']>;
};

/**
 * SIGNIN-PAGE-1: one signed-in request's Customize service. It is made for
 * the view of that request, so every draft carries that person and is saved
 * only against the release, fence and policy epoch the page was read from.
 * Null: the person may not author changes for the whole environment.
 */
export function staffCustomize(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafting: StaffDrafting,
  source: StaffCustomizeSource,
  options: {
    readonly key: Buffer;
    /** Absent, "Describe a change" is not offered and nothing is sent. */
    readonly describe?: (
      person: TrustedRequestContext,
    ) => Promise<DraftingModel>;
    /** Writes the real reason to the log; true while the app is updated. */
    readonly failed?: ReturnType<typeof goLiveProbe>;
    /** Absent, `openReviewKinds`. Asked once per request, for its person. */
    readonly openKinds?: (
      person: TrustedRequestContext,
    ) => Promise<OpenReviewKinds>;
  },
) {
  return async (
    view: RequestRuntimeView,
  ): Promise<StaffCustomizeScreenService | null> => {
    const person = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(person)) return null;
    const read = await withReadSnapshot(pool, async () => {
      const found = await withTrustedRequestRead(
        pool,
        person,
        async (client, snapshot) => {
          if (!snapshot) return null;
          // The statement itself requires the environment-wide author right.
          const { rows } = await client.query<{ desired_state: Buffer }>(
            PINNED_STAFF_DEFINITION_SQL,
            [
              person.tenantId,
              person.environmentId,
              view.release.releaseId,
              view.release.contentHash,
            ],
          );
          return rows.length === 1
            ? {
                bytes: rows[0]!.desired_state,
                policyEpoch: snapshot.policyVersion,
              }
            : null;
        },
      );
      if (!found) return null;
      const definition = parseNormalizedApplicationPackageJson(found.bytes);
      // A type this author may not read is not named to them, here or to a
      // model. A line table is read with its record.
      const parents = new Map(
        definition.relations
          .filter((relation) => relation.ownership === 'parentScopedChild')
          .map((relation) => [
            relation.sourceEntity.targetId as string,
            relation.targetEntity.targetId as string,
          ]),
      );
      const hidden = new Set<string>();
      for (const { entityId } of definition.entities) {
        const query = recordReadQuery(
          definition,
          parents.get(entityId) ?? entityId,
        );
        if (
          !query ||
          (await queries.previewEligibility(view, query.queryId, null)) !==
            'eligible'
        )
          hidden.add(entityId);
      }
      return {
        definition,
        policyEpoch: found.policyEpoch,
        hidden: hiddenIds(definition, hidden),
        hiddenLabels: definition.entities
          .filter(({ entityId }) => hidden.has(entityId))
          .map(({ label }) => String(label)),
        entities: new Set<string>(
          definition.entities.map(({ entityId }) => entityId),
        ),
      };
    });
    if (!read) return null;
    const open = options.openKinds
      ? await options.openKinds(person)
      : openReviewKinds(await source.staffOpenedKinds(person));
    const generation = {
      policyEpoch: read.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    /** Only this request's own person; a draft without one is refused. */
    const required = (actor: unknown) => {
      if (actor !== person)
        throw Object.assign(new Error('Sign in again to change this.'), {
          code: 'CUSTOMIZE_AUTHOR_REQUIRED',
        });
      return person;
    };
    const signature = (patchId: string) =>
      createHmac('sha256', options.key)
        .update('northstar.staff-customize-review/v1\0')
        .update(
          JSON.stringify([
            person.tenantId,
            person.environmentId,
            person.principalId,
            generation,
            patchId,
          ]),
        )
        .digest();
    const own = (patchId?: string) =>
      withTrustedRequestRead(pool, person, async (client) => {
        const { rows } = await client.query<{
          patch_id: string;
          channel: PatchRecord['channel'];
          patch_kind: string;
          payload: Buffer;
        }>(
          `SELECT patch_id::text, channel, patch_kind, payload
             FROM platform.customization_patches
            WHERE tenant_id=$1 AND environment_id=$2 AND authored_by=$3
              AND ($4::uuid IS NULL OR patch_id=$4)
            ORDER BY created_at DESC, patch_id LIMIT 50`,
          [
            person.tenantId,
            person.environmentId,
            person.principalId,
            patchId ?? null,
          ],
        );
        return rows;
      });
    /** The person's own saved change, and whether its kind is open now. */
    const saved = async (patchId: string) => {
      const row = WHOLE_ID.test(patchId) ? (await own(patchId))[0] : undefined;
      if (!row) return null;
      const change: unknown = JSON.parse(row.payload.toString('utf8'));
      const parsed = parseCustomizationPatch(change);
      // Saved while its type could still be read: neither opened nor sent.
      if (parsed.status !== 'parsed' || namesUnavailable(parsed.patch, read))
        return null;
      return {
        change,
        kind: row.patch_kind,
        byAssistant: row.channel === 'conversationalAi',
        open: changeIsOpen(
          parsed.patch,
          open,
          row.channel === 'conversationalAi' ? 'byAssistant' : 'byPerson',
        ),
      };
    };
    /** The person's own changes, without those on a type they may not read. */
    const readable = async () =>
      new Set(
        (await own())
          .filter(({ payload }) => {
            const parsed = parseCustomizationPatch(
              JSON.parse(payload.toString('utf8')),
            );
            return (
              parsed.status === 'parsed' &&
              !namesUnavailable(parsed.patch, read)
            );
          })
          .map(({ patch_id }) => patch_id),
      );
    /** Whether a change of anybody's names only what this person may read. */
    const readableChange = (patchId: string) =>
      withTrustedRequestRead(pool, person, async (client) => {
        const { rows } = await client.query<{ payload: Buffer }>(
          `SELECT payload FROM platform.customization_patches
            WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
          [person.tenantId, person.environmentId, patchId],
        );
        const parsed =
          rows[0] &&
          parseCustomizationPatch(JSON.parse(rows[0].payload.toString('utf8')));
        return (
          parsed?.status === 'parsed' && !namesUnavailable(parsed.patch, read)
        );
      });
    /** Adds what may follow to a change this person is being shown. */
    const offered = async <
      T extends { readonly status: 'drafted'; readonly patchId: string },
    >(
      outcome: T | Exclude<DraftOutcome, { status: 'drafted' }>,
    ) => {
      if (outcome.status !== 'drafted')
        return refusedWithoutNames(outcome, read);
      const { patchId } = outcome;
      const row = await saved(patchId);
      // Its words were worked out only now, and name something this person may
      // not read (PART-OPEN-1: what goes with a part that is taken off).
      if (!row) return noSuchType();
      const withheld = row.open
        ? await drafting.staffReviewWithheld(patchId, person)
        : MADE_IN_FORMS.has(row.kind)
          ? MADE_ELSEWHERE
          : NOT_OPEN;
      const review: CustomizeReviewOffer = withheld
        ? { withheld }
        : { token: patchId + '.' + signature(patchId).toString('hex') };
      return { ...outcome, review };
    };
    const plain = (sentence: string) =>
      namesHidden(sentence, read) ? NOT_YOURS_TO_READ : sentence;
    const policyEpoch = () =>
      withReadSnapshot(pool, () =>
        withTrustedRequestRead(pool, person, (_client, snapshot) =>
          Promise.resolve(snapshot?.policyVersion),
        ),
      );
    const targets = async () => {
      const seen = withoutHidden(await source.targets(person), read.hidden);
      // PART-OPEN-1: a part nobody reviewed for the real sign-in is not offered,
      // OPEN-MORE-1: nor to keep what was asked for and was not to be had.
      return {
        ...seen,
        ...(seen.changeHistoryOffers && {
          changeHistoryOffers: seen.changeHistoryOffers.filter(({ of }) => !of),
        }),
        ...(seen.enginePartOffers && {
          enginePartOffers: seen.enginePartOffers.filter(({ part }) =>
            isReviewedPart(part),
          ),
        }),
      };
    };
    /** What is asked of a new version; a sentence where it names what this person
     * may not read; null where nothing is asked, or answering is shut. */
    const asked = async () =>
      questionsFor(await drafting.upgradeQuestions(person), read);
    /** CURE-1: a fix that this person may draft here, by all a draft is asked. */
    const mayFix = {
      by: [...open.byPerson].sort().join(),
      drafts: (change: unknown) => {
        const parsed = parseCustomizationPatch(change);
        return (
          parsed.status === 'parsed' &&
          changeIsOpen(parsed.patch, open, 'byPerson') &&
          !namesUnavailable(parsed.patch, read) &&
          treesOnlyAdded(parsed.patch, new Set(open.byPerson), read.definition)
        );
      },
    };
    /** CURE-1: by the same measure as the list it was pressed in: of a fault that
     * is not shown to this person it says no more than of none at all. */
    const faultShown = async (
      patchId: string | null,
      fault: string,
      author: TrustedRequestContext,
    ) => {
      const shown = await source.setupFindings!(patchId, author, generation);
      const listed = shown && toldTo(shown, (one) => namesHidden(one, read));
      return (
        !namesHidden(fault, read) &&
        (listed?.state !== 'checked' ||
          [...listed.brings, ...listed.stood].some(({ key }) => key === fault))
      );
    };
    const describe = options.describe;
    const describable = open.byAssistant.filter((kind) =>
      DESCRIBABLE.has(kind),
    ) as StaffDescribeScope['kinds'];
    const page: StaffCustomizeScreenService = {
      review: {
        kinds: open.byPerson,
        describeNote: DESCRIBE_NOTE,
        async requests() {
          const lines = await drafting.staffReviewRequestLines(person);
          if (!lines) return null;
          const shown = await readable();
          return lines.filter(({ patchId }) => shown.has(patchId));
        },
        async send(token) {
          const parts = /^([0-9a-f-]{36})\.([a-f0-9]{64})$/u.exec(token);
          if (
            !parts ||
            !timingSafeEqual(
              Buffer.from(parts[2]!, 'hex'),
              signature(parts[1]!),
            )
          )
            throw Object.assign(
              new Error(
                'The application or your access changed. Open the change again, read it, and send it from there.',
              ),
              { code: 'CUSTOMIZE_DRAFT_STALE' },
            );
          const patchId = parts[1]!;
          const row = await saved(patchId);
          if (!row?.open)
            throw Object.assign(new Error(NOT_OPEN), {
              code: 'CUSTOMIZE_KIND_NOT_OPEN',
            });
          // What the assistant wrote needs the confirmation of the person who
          // was shown it: the token above is that person's, for this change.
          if (row.byAssistant)
            await submitConfirmed(
              drafting.requestStaffReview,
              patchId,
              person,
              generation,
              row.change,
            );
          else await drafting.requestStaffReview(patchId, person, generation);
        },
      },
      stepBack: {
        async state() {
          const back = await drafting.staffStepBack(person);
          return (
            back && {
              ...back,
              refused: back.refused && plain(back.refused),
              mine: back.mine && {
                ...back.mine,
                sentence: plain(back.mine.sentence),
              },
            }
          );
        },
        async ask(releaseId, fence) {
          if (
            releaseId !== generation.releaseId ||
            fence !== String(generation.fence)
          )
            throw Object.assign(
              new Error(
                'Something else went live meanwhile. Open Customize again and read what one step back takes away now.',
              ),
              { code: 'CUSTOMIZE_DRAFT_STALE' },
            );
          await drafting.requestStepBack(person, generation);
        },
        withdraw: async (requestId) =>
          WHOLE_ID.test(requestId) &&
          (await drafting.withdrawStaffReview(requestId, person)),
      },
      upgradeAnswers: {
        async state() {
          const state = await drafting.staffUpgradeAnswers(person);
          return (
            state && {
              ...state,
              mine: state.mine && {
                ...state.mine,
                sentence: plain(state.mine.sentence),
              },
            }
          );
        },
        questions: asked,
        withdraw: async (requestId) =>
          WHOLE_ID.test(requestId) &&
          (await drafting.withdrawStaffReview(requestId, person)),
      },
      async upgradeQuestions(actor, instead) {
        required(actor);
        const questions = instead ? null : await asked();
        return questions && !('withheld' in questions) ? questions : null;
      },
      async answerUpgrade(input, actor) {
        const author = required(actor);
        const questions = await asked();
        if (questions && 'withheld' in questions)
          return {
            status: 'refused',
            code: 'CUSTOMIZE_AUTHOR_REQUIRED',
            message: questions.withheld,
          };
        const outcome = await drafting.sendUpgradeAnswers(
          input,
          author,
          generation,
        );
        if (outcome.status === 'sent' || !('message' in outcome))
          return outcome;
        return { ...outcome, message: plain(outcome.message) };
      },
      async draft(input, _channel, signal, actor) {
        const author = required(actor);
        const parsed = parseCustomizationPatch(input);
        if (
          parsed.status === 'parsed' &&
          !changeIsOpen(parsed.patch, open, 'byPerson')
        )
          return notOpen();
        if (parsed.status === 'parsed' && namesUnavailable(parsed.patch, read))
          return noSuchType();
        // Asked of the whole design, where the page this person reads shows less.
        if (
          parsed.status === 'parsed' &&
          !treesOnlyAdded(parsed.patch, new Set(open.byPerson), read.definition)
        )
          return notOpen(PARTS_STAY);
        return offered(
          await drafting.draftStaffPreview(input, author, generation, signal),
        );
      },
      async outOfDesign(work, actor) {
        required(actor);
        return workedWithoutNames(
          () =>
            work(
              read.definition as unknown as Readonly<Record<string, unknown>>,
            ),
          read,
        );
      },
      async reviewChange(patchId, actor) {
        const author = required(actor);
        if (!(await saved(patchId)))
          return {
            status: 'refused',
            code: 'CUSTOMIZE_CHANGE_NOT_FOUND',
            message: 'This saved change is unavailable.',
          };
        return offered(await source.reviewChange(patchId, author));
      },
      // GATE-1: whoever may open a change here reads what was found in it, by
      // the same measure: nothing that names what they may not read.
      ...(source.setupFindings && {
        async setupFindings(patchId, actor) {
          const author = required(actor);
          if (patchId !== null && !(await saved(patchId))) return null;
          const said = await source.setupFindings!(patchId, author, generation);
          return said && toldTo(said, (one) => namesHidden(one, read));
        },
      }),
      // CURE-1: only what this person may draft here, and may read all of. The
      // press goes the way of every draft (`draft` above), which asks it again.
      ...(source.setupFindings &&
        source.setupCures && {
          async setupCures(patchId, fault, actor) {
            const author = required(actor);
            if (patchId !== null && !(await saved(patchId))) return null;
            if (!(await faultShown(patchId, fault, author)))
              return { state: 'gone' };
            const said = await source.setupCures!(
              patchId,
              fault,
              author,
              generation,
              mayFix,
            );
            if (said?.state !== 'found') return said;
            if (namesHidden(said.fault, read)) return null;
            const cures = said.cures.filter(
              (one) => mayFix.drafts(one.change) && !namesHidden(one, read),
            );
            // That there is another way is said, and nothing else of it.
            return {
              ...said,
              cures,
              cut: said.cut || cures.length < said.cures.length,
            };
          },
        }),
      // STOP-FIXES-1: by the same measure, and the draft goes the same way.
      ...(source.setupFindings &&
        source.smallFix && {
          smallFixes: true,
          async smallFix(patchId, fault, actor, waitMs) {
            const author = required(actor);
            if (
              !(await saved(patchId)) ||
              !(await faultShown(patchId, fault, author))
            )
              return null;
            const fix = await source.smallFix!(
              patchId,
              fault,
              author,
              waitMs,
              generation,
              mayFix,
            );
            return fix && mayFix.drafts(fix.change) && !namesHidden(fix, read)
              ? fix
              : null;
          },
        }),
      // STOP-1: what stops a new version of ours, by the same measure.
      ...(source.versionFindings &&
        source.versionWaits && {
          versionWaits: () => source.versionWaits!(person, generation),
          async versionFindings(_actor, _pin, upgradeId) {
            const said = await source.versionFindings!(
              person,
              generation,
              upgradeId,
            );
            return said && toldTo(said, (one) => namesHidden(one, read));
          },
        }),
      ...(describe &&
        describable.length && {
          async draftFromRequest(request, signal, actor) {
            const author = required(actor);
            if (!request.trim() || request.length > DESCRIBE_LIMIT)
              return {
                status: 'refused',
                code: 'CUSTOMIZE_REQUEST_LENGTH',
                message: `Describe the change in 1 to ${String(DESCRIBE_LIMIT)} characters.`,
              };
            return offered(
              await source.draftFromRequest(
                request,
                signal,
                author,
                undefined,
                {
                  model: async () => plainlyFailing(await describe(author)),
                  kinds: describable,
                  targets: (listed) =>
                    describedNames(
                      withoutHidden(listed, read.hidden),
                      read.definition,
                    ),
                  draft: async (change) => {
                    if (
                      !changeIsOpen(
                        change,
                        // No kind of a set is offered to the assistant.
                        { ...open, byAssistant: describable, inSet: [] },
                        'byAssistant',
                      )
                    )
                      return notOpen();
                    if (namesUnavailable(change, read)) return noSuchType();
                    // A right that ended while the model answered.
                    return (await policyEpoch()) === read.policyEpoch
                      ? drafting.draftByAi(change, author)
                      : {
                          status: 'refused',
                          code: 'CUSTOMIZE_DRAFT_STALE',
                          message:
                            'Your access changed while the assistant answered. Nothing was saved. Ask again.',
                        };
                  },
                },
              ),
            );
          },
        }),
      today: () => source.today(person),
      targets,
      async status() {
        const [status, ids] = await Promise.all([
          source.status(person),
          readable(),
        ]);
        // Recovery, roll back and upgrades belong to the staff worker; that a
        // new version is there, and who does the next step, is told. A step back is
        // asked for (`stepBack`), and what it leaves open is said before that.
        const last = status.activeChain.at(-1);
        const latest = last && (await readableChange(last.patchId)) && last;
        return {
          activeChain: status.activeChain,
          activeFence: status.activeFence,
          activeReleaseId: status.activeReleaseId,
          ...(status.historyUnavailable && { historyUnavailable: true }),
          patches: status.patches.filter(({ patchId }) => ids.has(patchId)),
          rollbackAvailable: false,
          ...(status.rollbackHides && {
            rollbackHides: plain(status.rollbackHides),
          }),
          ...(status.rollbackLeaves && {
            rollbackLeaves: [...new Set(status.rollbackLeaves.map(plain))],
          }),
          ...(latest && { latest }),
          upgradeRefusal: null,
          ...(status.upgradeStands && { upgradeStands: status.upgradeStands }),
          upgrades: [],
        };
      },
    };
    return speakingPlainly(page, async (error) => {
      const updating = await options.failed?.({
        error,
        where: 'customize',
        fence: view.pointer.fence,
      });
      return updating
        ? 'This app is being updated. Try again in a moment.'
        : 'This did not work just now. Open Customize again to see where your change stands, then try again.';
    });
  };
}

/** The service's refusals are written for the person; a conflict has its own. */
const speaks = (error: unknown) =>
  databaseConflict(error) ||
  (error instanceof Error &&
    String((error as { code?: unknown }).code).startsWith('CUSTOMIZE_'));

/**
 * Review N1: any other failure may hold the database's own words, so the page
 * gets `said`'s sentence instead, and the reason goes to the log.
 */
export function speakingPlainly<T extends object>(
  page: T,
  said: (error: unknown) => Promise<string>,
): T {
  return Object.fromEntries(
    Object.entries(page).map(([name, part]) => [
      name,
      typeof part === 'function'
        ? async (...args: unknown[]) => {
            try {
              return await (part as (...all: unknown[]) => unknown)(...args);
            } catch (error) {
              if (speaks(error)) throw error;
              throw Object.assign(new Error(await said(error)), {
                code: 'CUSTOMIZE_FAILED',
              });
            }
          }
        : part && typeof part === 'object' && !Array.isArray(part)
          ? speakingPlainly(part, said)
          : part,
    ]),
  ) as T;
}
