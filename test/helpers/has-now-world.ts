/**
 * HAS-NOW-1: the shipped application with two types an owner built.
 * Trailers stand Available, Out or Lost, the last of which nothing leaves. A
 * hire can book one, take one by its own step, and is clocked on; a line of it
 * can book one too. "Drop" ends a hire without giving anything back; "Write
 * off" is the only way on for one that was lent. With a second trailer it
 * stands in Both out, whose two ends give back one each, or in a Convoy, where
 * both come back one after the other.
 * A rental takes a trailer with Start and gives it back with Return; its Close
 * also sets the job it names Done, and Write off ends it directly. On site it
 * ends by a list of steps: Wrap up gives the trailer back and sets the job
 * Done, Sign off also clocks the person out; Abandon does neither.
 * `moneyWorld`: a type with money owed whose records book a trailer.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import pg from 'pg';

import * as customization from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  hasNow,
  type HasNow,
} from '../../packages/postgres-provider/src/who-has.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { patches, rolePatches } from './open-item-fixture.js';
import { edgesWorld, op } from './booking-edges-world.js';
import { manager, type World } from './booking-slot-ui-world.js';
import { timeWorld } from './time-clock-world.js';

type Patch = customization.CustomizationPatch;
export const TRAILER = 'custom_trailers';
export const HIRE = 'custom_hires';
export const LINE = 'custom_hires_lines';
export const RENTAL = 'custom_rentals';
export const JOB = 'custom_jobs';
export const NOTE = 'custom_fee_note';
const entity = (type: string) => `${NS}:entity.${type}`;

/** The booking role "Loader" on a type, for a trailer that is handed over. */
const draftRole = (
  authored: never,
  owner: string,
  resource: ReturnType<typeof customization.draftBookableResource>,
) =>
  customization.draftBookingSlot(
    customization.bookableResourceTargets(authored),
    customization.bookingOwnerTargets(authored),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(owner),
        resourceEntityId: entity(TRAILER),
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [resource],
  );

function changes(base: Readonly<Record<string, unknown>>): Patch[] {
  const more: Patch[] = [];
  const add = (...patches: unknown[]) => more.push(...(patches as Patch[]));
  const now = () => {
    const applied = customization.applyCustomizationPatches(base, more);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const type = (
    label: string,
    local: string,
    stages: readonly string[],
    moves: readonly (readonly [string, string, string, true?])[],
  ) =>
    add(
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to, cancels]) => ({
          label: action,
          from,
          to,
          ...(cancels ? { cancels } : {}),
        })),
      },
    );
  type(
    'Trailers',
    TRAILER,
    ['Available', 'Out', 'Lost'],
    [
      ['Hand out', 'Available', 'Out'],
      ['Lend out', 'Available', 'Out'],
      ['Take back', 'Out', 'Available'],
      ['Miss', 'Available', 'Lost'],
    ],
  );
  type(
    'Hires',
    HIRE,
    [
      'Open',
      'On hire',
      'Lent',
      'Closed',
      'Dropped',
      'Called off',
      'Both out',
      'Convoy',
      'Loader left',
    ],
    [
      ['Close', 'Open', 'Closed'],
      ['Call off', 'Open', 'Called off', true],
      ['Start', 'Open', 'On hire'],
      ['End', 'On hire', 'Closed'],
      ['Drop', 'On hire', 'Dropped'],
      ['Lend', 'Open', 'Lent'],
      ['Write off', 'Lent', 'Dropped'],
      ['Add trailer', 'On hire', 'Both out'],
      ['End with loader', 'Both out', 'Closed'],
      ['End with trailer', 'Both out', 'Closed'],
      ['Add escort', 'On hire', 'Convoy'],
      ['Unhitch', 'Convoy', 'Loader left'],
      ['Finish', 'Loader left', 'Closed'],
      ['Give up', 'Convoy', 'Dropped'],
    ],
  );
  type('Jobs', JOB, ['Planned', 'Done'], [['Finish', 'Planned', 'Done']]);
  type(
    'Rentals',
    RENTAL,
    ['Open', 'On hire', 'Returned', 'Closed', 'Written off', 'On site'],
    [
      ['Start', 'Open', 'On hire'],
      ['Return', 'On hire', 'Returned'],
      ['Close', 'Returned', 'Closed'],
      ['Write off', 'On hire', 'Written off'],
      ['Go to site', 'On hire', 'On site'],
      ['Wrap up', 'On site', 'Closed'],
      ['Sign off', 'On site', 'Closed'],
      ['Abandon', 'On site', 'Written off'],
    ],
  );
  for (const [owner, label, target] of [
    [HIRE, 'Loader', TRAILER],
    [HIRE, 'Trailer', TRAILER],
    [RENTAL, 'Loader', TRAILER],
    [RENTAL, 'Job', JOB],
  ] as const)
    add({
      kind: 'addLink',
      entity: entity(owner),
      label,
      target: entity(target),
      required: false,
    });
  add({
    kind: 'addLineTable',
    entity: entity(HIRE),
    label: 'Lines',
    fields: [{ label: 'Note', type: 'text' }],
  });
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    },
  );
  const [slot, lineSlot] = [HIRE, LINE].map((owner) =>
    draftRole(now(), owner, resource),
  );
  add(resource, slot, lineSlot);
  // After the role: a type with a clock has two rights to change it, and the
  // role's form then asks which one is meant (BLOCK-GAPS, section 2).
  const time = customization.draftTimeEntries(
    now(),
    { entityId: entity(HIRE) },
    more,
  );
  add(...time);
  // BATCH-263: a rental is clocked on too, and its Sign off stops the clock.
  add(
    ...customization.draftTimeEntries(
      now(),
      { entityId: entity(RENTAL) },
      more,
    ),
  );
  add(
    customization.draftResourceBlock(bookingRuleTargets(now()), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(TRAILER),
        fieldId: `${NS}:derived_state_field.machine.${TRAILER}`,
        values: [`${NS}:state.${TRAILER}_out`, `${NS}:state.${TRAILER}_lost`],
      },
    }),
  );
  add(
    draftSlotExchange(slotExchangeTargets(now()), {
      action: 'allowExchange',
      slotId: (slot as { slotId: string }).slotId,
    }),
    ...(
      [
        ['Start', 'hand_out', 'loader'],
        ['End', 'take_back', 'loader'],
        ['Lend', 'lend_out', 'loader'],
        ['Add trailer', 'hand_out', 'trailer'],
        ['End with loader', 'take_back', 'loader'],
        ['End with trailer', 'take_back', 'trailer'],
        ['Add escort', 'lend_out', 'trailer'],
        ['Unhitch', 'take_back', 'trailer'],
        ['Finish', 'take_back', 'loader'],
        ['Start', 'hand_out', 'loader', RENTAL],
        ['Return', 'take_back', 'loader', RENTAL],
        ['Close', 'finish', 'job', RENTAL, JOB],
        ['Wrap up', 'take_back', 'loader', RENTAL],
        ['Wrap up', 'finish', 'job', RENTAL, JOB],
        ['Sign off', 'take_back', 'loader', RENTAL],
        ['Sign off', 'finish', 'job', RENTAL, JOB],
      ] as const
    ).map(([action, move, link, owner = HIRE, moved = TRAILER]) => ({
      kind: 'addLinkedStep',
      entity: entity(owner),
      action,
      link: `${NS}:relation.${owner}_${link}`,
      operation: op(`${moved}_action_${move}`),
    })),
    {
      kind: 'addLinkedStep',
      entity: entity(RENTAL),
      action: 'Sign off',
      operation: op(`${RENTAL}_clock_out`),
    },
  );
  return more;
}

export async function hasNowWorld(name: string) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const applied = customization.applyCustomizationPatches(base, changes(base));
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  // Installed as the application's own release, as the time clock's world is.
  authored.package = base.package;
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as never,
    authored,
    customization.customPermissionBindings(authored),
  );
  const w = await edgesWorld(name, release);
  // The container of the edges world closes the database; the clock's hook
  // would come after it.
  const time = await timeWorld(name, release, {
    ...w.world,
    close: () => Promise.resolve(),
  } as World);
  await time.link(time.ana);
  await time.link(time.ben);
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  // The database's own hook runs first and ends these connections.
  for (const pool of [admin, time.admin]) pool.on('error', () => undefined);
  let next = 0;
  return {
    ...w,
    time,
    admin,
    trailer: async () =>
      (
        await w.world.create(
          TRAILER,
          { name: `Loader ${String((next += 1))}` },
          {},
        )
      ).recordId,
    hire: async (unit?: string, trailer?: string) =>
      (
        await w.world.create(
          HIRE,
          { name: `Hire ${String((next += 1))}` },
          { ...(unit && { loader: unit }), ...(trailer && { trailer }) },
        )
      ).recordId,
    /** A rental of this trailer, for a job that is planned, if one is named. */
    rental: async (unit: string, named = true) => {
      const name = `Rental ${String((next += 1))}`;
      const job = (await w.world.create(JOB, { name }, {})).recordId;
      const { recordId } = await w.world.create(
        RENTAL,
        { name },
        { loader: unit, ...(named && { job }) },
      );
      return { id: recordId, job };
    },
    line: async (hire: string) =>
      (
        await w.world.create(
          LINE,
          { line_number: String((next += 1)), note: 'Extra' },
          { parent: hire },
        )
      ).recordId,
    archive: async (type: string, recordId: string) =>
      w.world.invoke(`${type}_archive`, {
        recordId,
        expectedRevision: (await w.world.read(type, recordId)).revision,
      }),
    /** What the one reader says of a record, as the serving login. */
    now: (type: string, recordId: string): Promise<HasNow> =>
      time.asRuntime('manager', (client, view) =>
        hasNow(client, view.release.releaseId, {
          entityId: entity(type),
          recordId,
        }),
      ),
    /** One of a hire's own actions that also moves the trailer. */
    step: async (hire: string, action: string) =>
      w.confirm(HIRE, action, await w.review(HIRE, hire, action)),
    /** The record's own page, as the manager opens it. */
    page: (type: string, recordId: string) =>
      w.world.runtime.entry.run(manager, async (view) => {
        const { queryGateway, operationGateway, operationMediation, whoHas } =
          w.world.runtime;
        const scope = `${NS}:parameter.${type}_get_legal_entity_scope`;
        const page = await renderSurfaceRuntimeWithData(
          view,
          `/?surface=${encodeURIComponent(`${NS}:surface.${type}_detail`)}&record=${recordId}&${encodeURIComponent(scope)}=${COMPANY}`,
          { queryGateway, operationGateway, operationMediation, whoHas },
        );
        return page.html;
      }),
    async close() {
      await admin.end();
      await time.close();
      await w.world.close();
    },
  };
}
export type HasNowWorld = Awaited<ReturnType<typeof hasNowWorld>>;
/** Who has it, as short words: which block, and which record. */
export const holders = (now: HasNow) =>
  now.who.map((one) => [one.source, one.holder.recordId]);

/** Fee notes with lines, receipts and their applications, as Customize builds
 * them (`open-item-fixture.ts`); a note books a trailer. */
export async function moneyWorld(name: string) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const more = [...patches, ...rolePatches] as unknown as Patch[];
  const now = () => {
    const applied = customization.applyCustomizationPatches(
      base,
      more.map((one) => customization.CustomizationPatchSchema.parse(one)),
    );
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as Record<string, unknown>;
  };
  more.push({
    kind: 'addRecordType',
    label: 'Trailers',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  } as Patch);
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now() as never),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    },
  );
  const slot = draftRole(now() as never, NOTE, resource);
  more.push(resource, slot);
  const authored = now();
  authored.package = base.package;
  const w = await edgesWorld(
    name,
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled') as never,
      authored,
      customization.customPermissionBindings(authored),
    ),
  );
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  admin.on('error', () => undefined);
  // Every company shares the accounts, so one is created for none.
  const party = randomUUID();
  await w.world.invoke('custom_account_create', {
    recordId: party,
    values: { [`${NS}:field.custom_account_name`]: 'Harbour' },
    relations: {},
  });
  const press = async (
    operation: string,
    recordId: string,
    type: string,
    args: Record<string, ImmutableJsonValue>,
  ) => {
    const done = await w.world.invoke(operation, {
      recordId,
      expectedRevision: (await w.world.read(type, recordId)).revision,
      arguments: args,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  return {
    ...w,
    admin,
    trailer: async () =>
      (await w.world.create(TRAILER, { name: 'Loader' }, {})).recordId,
    /** A draft over 100.00 with one line. */
    note: async () => {
      const { recordId } = await w.world.create(
        NOTE,
        { name: 'Hire billed', currency: 'CAD' },
        { account: party },
      );
      const line = await w.world.create(
        `${NOTE}_lines`,
        { line_number: '1', item: 'Hire', amount: '100' },
        { parent: recordId },
      );
      return {
        id: recordId,
        issue: () =>
          press(`${NOTE}_action_issue`, recordId, NOTE, {
            total: '100.00',
            lineSetDigest: openItemLineSetDigest([
              { recordId: line.recordId, revision: line.revision },
            ]),
          }),
        void: () => press(`${NOTE}_action_void`, recordId, NOTE, {}),
      };
    },
    /** What the customer pays on it: a receipt, issued and applied. */
    pay: async (note: string, amount: string) => {
      const type = 'custom_receipt';
      const { recordId } = await w.world.create(
        type,
        { name: 'Bank transfer', currency: 'CAD', amount },
        { account: party },
      );
      await press(`${type}_action_issue`, recordId, type, {
        total: `${amount}.00`,
      });
      await press(`${type}_application_create`, recordId, type, {
        lines: [
          {
            applicationId: randomUUID(),
            target: note,
            amount: `${amount}.00`,
          },
        ],
      });
    },
    async close() {
      await admin.end();
      await w.world.close();
    },
  };
}
