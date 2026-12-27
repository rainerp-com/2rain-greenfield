/**
 * LOST-SAYS-1: a list of steps says what really happened. On `LOST_TOLD_STEPS`,
 * over HTTP as a browser sends it, one slow step or one held lock at a time.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { NS } from '../agent/agent-world.js';
import type { LostCase } from './lost-unit-cases.js';
import { lostPages, pageWords } from './lost-unit-pages.js';
import { taxCatalog } from './sales-tax-world.js';
import { taxRules } from './tax-rules-world.js';
import { pages } from './lost-unit-page-cases.js';
import { managerWithout } from './lost-unit-told-cases.js';
import { REPORT, type LostWorld } from './lost-unit-world.js';
import { TYPES } from './three-in-one-setup.js';

const { job: JOB, rental: RENTAL, unit: UNIT } = TYPES;
export const FINISH_JOB = `${NS}:operation.${JOB}_action_finish_job`;
const UNFINISH_JOB = `${NS}:operation.${JOB}_action_take_back_the_job`;
const BILL_JOB = `${NS}:operation.${JOB}_action_bill_the_job`;
const UNBILL_JOB = `${NS}:operation.${JOB}_action_take_back_the_bill`;
const LONG = /This took too long, so nothing was done; try again\./u;
const CHANGED = /Something changed|changed since|changed; check/u;

/** Every journal entry waits so long, or only the first `times` of them: a
 * sequence keeps its count when a review is undone. */
export async function slowly<T>(
  w: LostWorld,
  seconds: number,
  times: number,
  run: () => Promise<T>,
): Promise<T> {
  await w.admin.query(
    `CREATE SEQUENCE public.slow_turns;
     GRANT USAGE ON SEQUENCE public.slow_turns TO PUBLIC;
     CREATE FUNCTION public.slow_step() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
       IF nextval('public.slow_turns')<=${String(times)} THEN PERFORM pg_sleep(${String(seconds)}); END IF; RETURN NEW; END $$;
     CREATE TRIGGER slow_step BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.slow_step()`,
  );
  try {
    return await run();
  } finally {
    await w.admin.query(
      `DROP TRIGGER slow_step ON platform.ledger_entries; DROP FUNCTION public.slow_step(); DROP SEQUENCE public.slow_turns`,
    );
  }
}

export const REASON_CASES: readonly LostCase[] = [
  {
    name: 'one slow step ends a review once: it is tried again by itself, and the drafts stand on the page once',
    async run(w) {
      const rental = await w.out('Slow once', await w.unit('Loader S1'), 10);
      await pages(w, async ({ review }) => {
        const before = await w.stock();
        const page = await slowly(w, 6, 1, () => review(rental, 'report_lost'));
        assert.equal(page.status, 200, page.said);
        assert.doesNotMatch(page.said, CHANGED);
        const drafts = [...page.html.matchAll(/data-step-draft="[^"]+"/gu)];
        const again = await review(rental, 'report_lost');
        assert.equal(
          drafts.length,
          [...again.html.matchAll(/data-step-draft="[^"]+"/gu)].length,
        );
        assert.deepEqual(await w.stock(), before);
      });
    },
  },
  {
    name: 'a step that is always too slow is told as that, never as a change, and leaves nothing behind',
    async run(w) {
      const rental = await w.out('Slow', await w.unit('Loader S2'), 10);
      const known = (await w.bills()).length;
      await pages(w, async ({ review }) => {
        const page = await slowly(w, 11, 99, () =>
          review(rental, 'report_lost'),
        );
        assert.equal(page.status, 422, page.said);
        assert.match(page.said, LONG);
        assert.doesNotMatch(page.said, CHANGED);
        assert.equal((await w.bills()).length, known);
        assert.equal(await w.state(RENTAL, rental), 'agreed');
      });
    },
  },
];

/** A job on a machine of our own that is in repair, with a part for each
 * charge. */
export async function jobInRepair(
  w: LostWorld,
  name: string,
  charges: readonly string[] = ['250'],
) {
  const unit = await w.unit(`Truck ${name}`);
  const { recordId: job } = await w.world.create(
    JOB,
    { name, currency: 'CAD' },
    { customer: w.make.customer, location: w.make.kept, fleet_unit: unit },
  );
  for (const [at, charge] of charges.entries())
    await w.world.create(
      `${JOB}_lines`,
      {
        line_number: String(at + 1),
        description: 'Pump',
        quantity: '1',
        charge,
      },
      { parent: job, product: w.make.item },
    );
  await w.world.invoke(`${JOB}_action_open`, {
    recordId: job,
    expectedRevision: await w.revision(JOB, job),
  });
  const taken = `${NS}:operation.${JOB}_action_take_unit_in`;
  await w.confirm(taken, await w.review(taken, job));
  return { job, unit };
}
const notesOf = (done: { readonly capabilityResult?: unknown }) =>
  (done.capabilityResult as { readonly notes?: readonly string[] } | undefined)
    ?.notes ?? [];

export const REPEAT_CASES: readonly LostCase[] = [
  {
    name: 'a press sent twice says the same steps by the same names, for a loss and for a job of the repair shop',
    async run(w) {
      const rental = await w.out('Twice', await w.unit('Loader T1'), 10);
      const { job } = await jobInRepair(w, 'T1');
      const known = new Set((await w.bills()).map(({ id }) => id));
      for (const [action, record, given, steps] of [
        [
          REPORT,
          rental,
          w.lostOn(w.day(-3)),
          [
            'Fleet unit is lost',
            'Write off',
            'Add a line to Losses',
            'Take losses from stock',
            'Take from stock',
            'Generate charges',
            'Bill losses',
            'Set Document date on Customer invoices',
            'Issue',
          ],
        ],
        [
          FINISH_JOB,
          job,
          undefined,
          [
            'Take work lines from stock',
            'Take from stock',
            'Bill lines',
            'Set Document date on Customer invoices',
            'Issue',
          ],
        ],
      ] as const) {
        const reviewed = await w.review(action, record, given);
        assert.ok(reviewed.grant, w.said(reviewed));
        const key = randomUUID();
        const first = notesOf(await w.confirm(action, reviewed, key));
        const stock = await w.stock();
        const journal = await w.journal();
        assert.deepEqual(
          first.flatMap(
            (note) => /^“(.+)” was done with it/u.exec(note)?.[1] ?? [],
          ),
          steps,
        );
        assert.deepEqual(
          notesOf(await w.confirm(action, reviewed, key)),
          first,
        );
        assert.deepEqual(await w.stock(), stock);
        assert.deepEqual(await w.journal(), journal);
      }
      assert.equal((await w.bills(known)).length, 2);
    },
  },
  {
    name: 'an old press sent again after its undo says that it was taken back since, and does nothing',
    async run(w) {
      const rental = await w.out('Old', await w.unit('Loader T2'), 10);
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      const key = randomUUID();
      await w.confirm(REPORT, reviewed, key);
      await w.undo(rental);
      const [stock, journal, bills] = [
        await w.stock(),
        await w.journal(),
        await w.bills(),
      ];
      const [said] = notesOf(await w.confirm(REPORT, reviewed, key));
      assert.match(
        said!,
        /^It was taken back since with “Undo report lost”, on \d{1,2} \w+ \d{4}, \d\d:\d\d\. This press was sent again and did nothing now\.$/u,
      );
      assert.equal(await w.state(RENTAL, rental), 'agreed');
      assert.deepEqual(await w.stock(), stock);
      assert.deepEqual(await w.journal(), journal);
      assert.deepEqual(await w.bills(), bills);
      // Reported a second time, the new press says nothing of the old undo.
      const again = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      const next = randomUUID();
      const first = notesOf(await w.confirm(REPORT, again, next));
      assert.deepEqual(notesOf(await w.confirm(REPORT, again, next)), first);
      assert.doesNotMatch(first.join(' '), /taken back/u);
      assert.match(
        notesOf(await w.confirm(REPORT, reviewed, key))[0]!,
        /^It was taken back since/u,
      );
    },
  },
  {
    name: 'a press that found nothing to bill bills nothing when it is sent again, though there is something by then',
    async run(w) {
      const { job } = await jobInRepair(w, 'T3');
      await drafted(w, JOB, 'Bill lines', job);
      const [bill] = (await w.bills()).slice(-1);
      const reviewed = await w.review(FINISH_JOB, job);
      const key = randomUUID();
      const first = notesOf(await w.confirm(FINISH_JOB, reviewed, key));
      assert.ok(!first.some((note) => note.startsWith('“Bill lines”')));
      // The line is taken off that draft by hand: it could be billed now.
      const line = bill!.lines.find(({ amount }) => Number(amount) === 250)!;
      await w.world.invoke(`${TYPES.invoice}_lines_archive`, {
        recordId: line.id,
        expectedRevision: await w.revision(`${TYPES.invoice}_lines`, line.id),
      });
      const known = [await w.bills(), await w.stock(), await w.journal()];
      assert.deepEqual(
        notesOf(await w.confirm(FINISH_JOB, reviewed, key)),
        first,
      );
      assert.deepEqual(
        [await w.bills(), await w.stock(), await w.journal()],
        known,
      );
    },
  },
  {
    name: 'an undo belongs to the last press of the action: an older one that still stands is not called taken back',
    async run(w) {
      const { job } = await jobInRepair(w, 'T4');
      const finish = async () => {
        const reviewed = await w.review(BILL_JOB, job);
        assert.ok(reviewed.grant, w.said(reviewed));
        const key = randomUUID();
        return { again: () => w.confirm(BILL_JOB, reviewed, key) };
      };
      const known = new Set((await w.bills()).map(({ id }) => id));
      const one = await finish();
      const first = notesOf(await one.again());
      const press = async (action: string) =>
        w.world.invoke(`${JOB}_action_${action}`, {
          recordId: job,
          expectedRevision: await w.revision(JOB, job),
        });
      await press('open_up');
      await w.world.create(
        `${JOB}_lines`,
        {
          line_number: '2',
          description: 'Hose',
          quantity: '1',
          charge: '60',
        },
        { parent: job, product: w.make.item },
      );
      await press('open');
      const taken = `${NS}:operation.${JOB}_action_take_unit_in`;
      await w.confirm(taken, await w.review(taken, job));
      const two = await finish();
      await two.again();
      const undone = await w.review(UNBILL_JOB, job);
      assert.ok(undone.grant, w.said(undone));
      await w.confirm(UNBILL_JOB, undone);
      const bills = await w.bills(known);
      const standing = bills.map(({ total, state }) => `${total} ${state}`);
      assert.deepEqual(
        bills
          .map(({ total, state }) => [Number(total), state] as const)
          .sort(([a], [b]) => a - b),
        [
          [60, 'void'],
          [250, 'open'],
        ],
      );
      // The 250.00 of the first press stands; the 60.00 of the second is void.
      assert.deepEqual(notesOf(await one.again()), first);
      assert.match(
        notesOf(await two.again())[0]!,
        /^It was taken back since with “Take back the bill”/u,
      );
      assert.deepEqual(
        (await w.bills(known)).map(({ total, state }) => `${total} ${state}`),
        standing,
      );
    },
  },
  {
    name: 'an undo that would leave a machine out of its job is refused before the yes, with what to do by hand',
    async run(w) {
      const { job, unit } = await jobInRepair(w, 'T7');
      const known = new Set((await w.bills()).map(({ id }) => id));
      await w.confirm(FINISH_JOB, await w.review(FINISH_JOB, job));
      const before = [await w.bills(known), await w.stock(), await w.journal()];
      const undone = await w.review(UNFINISH_JOB, job);
      assert.equal(undone.grant, undefined);
      assert.match(
        w.said(undone),
        /“Back in service” moved another record with it, and that is not taken back in one press\. Nothing was undone\. Do it by hand: press “Send to repair” on that record, then make the invoice void, then put back what was taken out of stock, then move this record back by another action, if it has one\./u,
      );
      assert.deepEqual(
        [await w.bills(known), await w.stock(), await w.journal()],
        before,
      );
      assert.deepEqual(
        (await w.bills(known)).map(({ total, state }) => [
          Number(total),
          state,
        ]),
        [[250, 'open']],
      );
      assert.equal(await w.state(JOB, job), 'finished');
      assert.equal(await w.state(UNIT, unit), 'available');
    },
  },
  {
    name: 'an undo that cannot take back all of a press takes back nothing, and names what stays',
    async run(w) {
      const { job } = await jobInRepair(w, 'T6');
      const [aside, up] = ['set_aside', 'take_up'].map(
        (action) => `${NS}:operation.${JOB}_action_${action}`,
      ) as [string, string];
      const reviewed = await w.review(aside, job);
      assert.ok(reviewed.grant, w.said(reviewed));
      await w.confirm(aside, reviewed);
      const undone = await w.review(up, job);
      assert.equal(undone.grant, undefined);
      assert.match(
        w.said(undone),
        /“Take work lines from stock” was done with it, and that has no way back in one press\. Nothing was undone\. Undo each part by hand\./u,
      );
      assert.equal(await w.state(JOB, job), 'aside');
    },
  },
];

const GONE = `${NS}:operation.${RENTAL}_action_lost_with_its_visit`;
const TURNED_UP = `${NS}:operation.${RENTAL}_action_it_turned_up`;
const VISIT = 'custom_visits';
const physical = (kind: 'field' | 'relation', id: string) =>
  pg.escapeIdentifier(
    physicalNameFor(
      'column',
      `${NS}:${kind}.${id}${kind === 'relation' ? '/target-record-id' : ''}`,
    ),
  );
type Entry = Readonly<Record<string, unknown>>;
type ListedStep = { stepId: string; operationId: string };
/** FIXTURE: the press `key` is of an older release, whose lists `changed` puts
 * as they were then; `stored` rewrites what its change document says. */
async function pressedInOlder(
  w: LostWorld,
  key: string,
  changed: (list: (operationId: string) => ListedStep[]) => void,
  stored: (entries: readonly Entry[]) => readonly Entry[],
): Promise<void> {
  const client = await w.admin.connect();
  try {
    const { id: now, document } = (
      await client.query<{ id: string; document: string }>(
        'SELECT release_id::text AS id,change_document_id::text AS document FROM platform.semantic_operation_receipts WHERE idempotency_key=$1',
        [key],
      )
    ).rows[0]!;
    const older = randomUUID();
    const { rows } = await client.query<{ hash: string; text: string }>(
      `SELECT b.content_hash AS hash,convert_from(b.canonical_bytes,'UTF8') AS text
         FROM platform.tenant_release_chunk_links c JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
         JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
        WHERE c.release_id=$1 AND p.projection_family_id='northstar.compiler:projection-family.operation-catalog'`,
      [now],
    );
    assert.equal(rows.length, 1);
    const catalog = JSON.parse(rows[0]!.text) as {
      operations: {
        operationId: string;
        effect: { linkedSteps?: ListedStep[] };
      }[];
    };
    changed(
      (id) =>
        catalog.operations.find(({ operationId }) => operationId === id)!.effect
          .linkedSteps!,
    );
    const {
      rows: [said],
    } = await client.query<{ entries: Entry[] }>(
      'SELECT changes AS entries FROM platform.trust_business_change_documents WHERE change_document_id=$1',
      [document],
    );
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role=replica');
    const { hash } = (
      await client.query<{ hash: string }>(
        `INSERT INTO platform.release_artifact_blobs SELECT (jsonb_populate_record(b,to_jsonb(b)||jsonb_build_object('content_hash',encode(sha256(convert_to($2,'UTF8')),'hex'),'canonical_bytes',convert_to($2,'UTF8')::text,'byte_length',octet_length(convert_to($2,'UTF8'))))).*
           FROM platform.release_artifact_blobs b WHERE b.content_hash=$1 AND b.artifact_kind='projectionChunk' RETURNING content_hash AS hash`,
        [rows[0]!.hash, JSON.stringify(catalog)],
      )
    ).rows[0]!;
    for (const [table, more, given] of [
      ['tenant_release_projection_links', '', []],
      [
        'tenant_release_chunk_links',
        "||jsonb_build_object('chunk_hash',$3::text)",
        [hash],
      ],
    ] as const)
      await client.query(
        `INSERT INTO platform.${table} SELECT (jsonb_populate_record(l,to_jsonb(l)||jsonb_build_object('release_id',$2::text)${more})).*
           FROM platform.${table} l WHERE l.release_id=$1`,
        [now, older, ...given],
      );
    await client.query(
      'UPDATE platform.trust_business_change_documents SET release_id=$2,changes=$3 WHERE change_document_id=$1',
      [document, older, JSON.stringify(stored(said!.entries))],
    );
    await client.query(
      'UPDATE platform.semantic_operation_receipts SET release_id=$2 WHERE idempotency_key=$1',
      [key, older],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}
/** What an undo does with a step that moved a record of its own. */
export const UNDO_CASES: readonly LostCase[] = [
  ...(
    [
      [
        'Y2',
        'a loss whose press also called off a visit is taken back, and the visit that stays is named before the yes',
      ],
      [
        'Y4',
        'a loss is taken back also where the step that called off its visit was taken off the list since, and the visit is named all the same',
      ],
      [
        'Y5',
        'BATCH-278: the visit that press called off is named, though the link of the loss names another one since',
      ],
    ] as const
  ).map(([at, name]): LostCase => ({
    name,
    async run(w) {
      const { recordId: visit } = await w.world.create(VISIT, {
        name: `Visit ${at}`,
      });
      const unit = await w.unit(`Loader ${at}`);
      const rental = await w.out(
        `Visited ${at}`,
        unit,
        10,
        5,
        'CAD',
        undefined,
        '09:00',
        {},
        async (id) => {
          // FIXTURE: as if the visit had been chosen when the order was made.
          await w.admin.query(
            `UPDATE ${await w.table(RENTAL)} SET ${physical('relation', `${RENTAL}_visit`)}=$2 WHERE record_id=$1`,
            [id, visit],
          );
        },
      );
      const stock = await w.stock();
      const known = new Set((await w.bills()).map(({ id }) => id));
      const reviewed = await w.review(GONE, rental, w.lostOn(w.day(-3)));
      assert.ok(reviewed.grant, w.said(reviewed));
      const key = randomUUID();
      await w.confirm(GONE, reviewed, key);
      if (at !== 'Y2') {
        // As if “Call off” had been another step of that list, gone since.
        const was = (list: (id: string) => ListedStep[]) =>
          list(GONE).find(({ operationId }) =>
            operationId.endsWith('_action_call_off'),
          )!;
        let today = '';
        await pressedInOlder(
          w,
          key,
          (list) => {
            today = was(list).stepId;
            was(list).stepId = `${today}_gone_${at.toLowerCase()}`;
          },
          (stored) =>
            stored.map((entry) =>
              entry.fieldId === auditFieldId(today)
                ? {
                    ...entry,
                    fieldId: auditFieldId(`${today}_gone_${at.toLowerCase()}`),
                  }
                : entry,
            ),
        );
      }
      const { recordId: other } = await w.world.create(VISIT, {
        name: `Other visit ${at}`,
      });
      // LINK-SET-LATER S3: once no step goes by it, the link may be changed.
      if (at === 'Y5')
        await w.admin.query(
          `UPDATE ${await w.table(RENTAL)} SET ${physical('relation', `${RENTAL}_visit`)}=$2 WHERE record_id=$1`,
          [rental, other],
        );
      assert.equal(await w.state(VISIT, visit), 'not_needed');
      assert.equal(await w.state(UNIT, unit), 'lost');
      const undone = await w.review(TURNED_UP, rental);
      assert.ok(undone.grant, w.said(undone));
      assert.ok(
        w
          .said(undone)
          .includes(
            `‹${NS}:entity.${VISIT} ${visit}› stays as it is: “Call off” moved it with that press, and this does not move it back. If it has to go back, press “Plan again” on it.`,
          ),
        w.said(undone),
      );
      await w.confirm(TURNED_UP, undone);
      assert.equal(await w.state(RENTAL, rental), 'agreed');
      assert.notEqual(await w.state(UNIT, unit), 'lost');
      assert.deepEqual(await w.stock(), stock);
      assert.deepEqual(
        (await w.bills(known)).map(({ total, state }) => [
          Number(total),
          state,
        ]),
        [[11300, 'void']],
      );
      assert.equal(await w.state(VISIT, visit), 'not_needed');
      assert.equal(await w.state(VISIT, other), 'planned');
    },
  })),
  {
    name: 'a step that moved a machine and was taken off the list since the press stops the undo, and nothing is made void',
    async run(w) {
      const { job, unit } = await jobInRepair(w, 'Y3');
      const known = new Set((await w.bills()).map(({ id }) => id));
      const reviewed = await w.review(BILL_JOB, job);
      const key = randomUUID();
      await w.confirm(BILL_JOB, reviewed, key);
      // As if the owner had taken “Back in service” off that list since: the
      // press is of a release whose list had it too, and its own change
      // document says that it moved the machine.
      const step = `${NS}:linkedstep.${JOB}_bill_the_job.back`;
      await pressedInOlder(
        w,
        key,
        (list) => {
          const moved = list(FINISH_JOB).find(({ operationId }) =>
            operationId.endsWith('_back_in_service'),
          )!;
          list(BILL_JOB).unshift({ ...moved, stepId: step });
        },
        (stored) => [
          ...stored,
          {
            classification: 'INTERNAL',
            fieldId: auditFieldId(step),
            oldState: { state: 'ABSENT' },
            newState: {
              state: 'VALUE',
              value: { targetRecordId: unit, outcome: 'moved' },
            },
          },
        ],
      );
      const undone = await w.review(UNBILL_JOB, job);
      assert.equal(undone.grant, undefined, w.said(undone));
      assert.match(w.said(undone), /changed in Customize since it was/u);
      assert.deepEqual(
        (await w.bills(known)).map(({ total, state }) => [
          Number(total),
          state,
        ]),
        [[250, 'open']],
      );
      assert.equal(await w.state(JOB, job), 'billed');
    },
  },
];

/** Where a week is billed before the loss is reported (`LOST_BARE_STEPS`). */
export const READER_CASES: readonly LostCase[] = [
  {
    name: 'who may not read invoices any more reads the plain words of a press sent again, without its number and amount',
    async run(w) {
      const rental = await w.out('Rights', await w.unit('Loader T5'), 10);
      const known = new Set<unknown>((await w.bills()).map(({ id }) => id));
      await w.generate(rental);
      await w.generate(rental);
      const early = (await w.bills(known)).find(
        ({ lines }) => Number(lines[0]!.amount) === 400,
      )!;
      await w.date(early.id);
      await w.post(TYPES.invoice, early.id);
      const number = await w.numberOf(TYPES.invoice, early.id);
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-8)));
      assert.ok(reviewed.grant, w.said(reviewed));
      const key = randomUUID();
      const first = notesOf(await w.confirm(REPORT, reviewed, key)).join(' ');
      assert.ok(first.includes(`${number}, `), first);
      assert.match(first, /100\.00 too much/u);
      await managerWithout(w, `${TYPES.invoice}_lines_read`, async () => {
        const again = notesOf(await w.confirm(REPORT, reviewed, key)).join(' ');
        assert.match(again, /More is billed than the time costs so far/u);
        assert.ok(!again.includes(number), again);
        assert.doesNotMatch(again, /100\.00/u);
      });
      assert.equal(
        notesOf(await w.confirm(REPORT, reviewed, key)).join(' '),
        first,
      );
    },
  },
];

const AGO = /on \w+ \d+, \d{4}, .+, a moment ago/u;
export const SECOND_CASES: readonly LostCase[] = [
  {
    name: 'who comes second reads what became of the machine and who did it, by its name only where they may read it: a loss and a finished job',
    async run(w) {
      const rental = await w.out('Second', await w.unit('Loader U1'), 10);
      const { job } = await jobInRepair(w, 'U2');
      await pages(w, async ({ p, review }) => {
        for (const [type, record, name, stage, ask] of [
          [
            RENTAL,
            rental,
            'Loader U1',
            '“Lost”',
            (actor: string) => review(rental, 'report_lost', actor),
          ],
          [
            JOB,
            job,
            'Truck U2',
            '“Available”',
            (actor: string) => p.ask(JOB, job, 'finish_job', {}, actor),
          ],
        ] as const) {
          const [mona, bo] = [await ask('manager'), await ask('buyer')];
          const first = await p.yes(type, record, bo, 'buyer');
          assert.equal(first.status, 200, first.said);
          const second = await p.yes(type, record, mona, 'manager');
          assert.equal(second.status, 409, second.said);
          assert.match(second.said, /Bo Buyer did “.+” here already/u);
          assert.match(second.said, AGO);
          assert.ok(
            second.said.includes(`${name} is ${stage} since then.`),
            second.said,
          );
          await managerWithout(w, `${UNIT}_read`, async () => {
            const told = await p.yes(type, record, mona, 'manager');
            assert.match(told.said, /did “.+” here already/u);
            assert.ok(!told.said.includes(name), told.said);
          });
        }
      });
    },
  },
  {
    name: 'who comes second after the first took it back, or moved it on, reads that and no stage that is over: a loss and a billed job',
    async run(w) {
      const rental = await w.out('Back', await w.unit('Loader U5'), 10);
      const { job, unit } = await jobInRepair(w, 'U6');
      const known = await w.bills();
      await pages(w, async ({ p, review }) => {
        for (const [type, record, name, action, undo, ask] of [
          [
            RENTAL,
            rental,
            'Loader U5',
            'Report lost',
            () => review(rental, 'undo_report_lost', 'buyer'),
            (actor: string) => review(rental, 'report_lost', actor),
          ],
          [
            JOB,
            job,
            'Truck U6',
            'Bill the job',
            () => p.ask(JOB, job, 'take_back_the_bill', {}, 'buyer'),
            (actor: string) => p.ask(JOB, job, 'bill_the_job', {}, actor),
          ],
        ] as const) {
          const [ann, ben] = [await ask('manager'), await ask('buyer')];
          assert.equal((await p.yes(type, record, ben, 'buyer')).status, 200);
          const back = await undo();
          assert.equal(back.status, 200, back.said);
          assert.equal((await p.yes(type, record, back, 'buyer')).status, 200);
          const told = await p.yes(type, record, ann, 'manager');
          assert.equal(told.status, 409, told.said);
          assert.match(
            told.said,
            new RegExp(
              `Bo Buyer did “${action}” here on .+, a moment ago, and Bo Buyer took it back since with “.+”, on .+, a moment ago\\. Your own press did nothing\\. .*“${action}” can be done there again\\.`,
              'u',
            ),
          );
          assert.doesNotMatch(told.said, /done already|since then|done once/u);
          assert.ok(!told.said.includes(`${name} is`), told.said);
          // And it can be: the new review has its yes.
          const again = await ask('manager');
          assert.equal(again.status, 200, again.said);
          assert.ok(again.form.confirmationGrant, again.said);
        }
        // Moved on by an action that takes nothing back: that one is told.
        const [ann, ben] = [
          await p.ask(JOB, job, 'finish_job', {}, 'manager'),
          await p.ask(JOB, job, 'finish_job', {}, 'buyer'),
        ];
        assert.equal((await p.yes(JOB, job, ben, 'buyer')).status, 200);
        await w.world.invoke(
          `${JOB}_action_reopen`,
          { recordId: job, expectedRevision: await w.revision(JOB, job) },
          { actor: 'buyer' },
        );
        const told = await p.yes(JOB, job, ann, 'manager');
        assert.equal(told.status, 409, told.said);
        assert.match(told.said, /Bo Buyer did “Reopen” on this record/u);
        assert.doesNotMatch(told.said, /done already|since then|done once/u);
        assert.equal(await w.state(UNIT, unit), 'available');
      });
      assert.ok((await w.bills()).length > known.length);
    },
  },
  {
    name: 'a machine that somebody else changed between the review and the yes is told by who did it, and nothing of the job is done',
    async run(w) {
      const { job, unit } = await jobInRepair(w, 'U3');
      const known = (await w.bills()).length;
      await pages(w, async ({ p }) => {
        const mona = await p.ask(JOB, job, 'finish_job', {}, 'manager');
        assert.equal(mona.status, 200, mona.said);
        await w.world.invoke(
          `${UNIT}_update`,
          {
            recordId: unit,
            expectedRevision: await w.revision(UNIT, unit),
            patch: { [`${NS}:field.${UNIT}_name`]: 'Truck U3 red' },
          },
          { actor: 'buyer' },
        );
        const told = await p.yes(JOB, job, mona, 'manager');
        // The new review is there to be confirmed; the old yes did nothing.
        assert.equal(told.status, 200, told.said);
        assert.match(told.said, /Confirm Finish job/u);
        assert.match(
          told.said,
          /Bo Buyer changed Fleet units Truck U3 red on .+, a moment ago, after you read this, so nothing was done\./u,
        );
        assert.doesNotMatch(told.said, LONG);
        assert.equal((await w.bills()).length, known);
        assert.equal(await w.state(JOB, job), 'unit_in_repair');
      });
    },
  },
  {
    name: 'a lock that somebody else keeps is told as that, and not as a change',
    async run(w) {
      const unit = await w.unit('Loader U4');
      const rental = await w.out('Locked', unit, 10);
      const holder = await w.admin.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(
          `SELECT FROM ${await w.table(UNIT)} WHERE record_id=$1 FOR UPDATE`,
          [unit],
        );
        await pages(w, async ({ review }) => {
          const page = await review(rental, 'report_lost');
          assert.equal(page.status, 422, page.said);
          assert.match(
            page.said,
            /Somebody else is working on the same records at this moment, so nothing was done; try again\./u,
          );
          assert.doesNotMatch(page.said, CHANGED);
        });
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
    },
  },
];

const EXISTS =
  /A draft \S[^.]* exists already, and these lines go onto it\. Everything on it is issued with it\./u;
/** A record's lines billed by the button of that label, onto a draft. */
async function drafted(w: LostWorld, type: string, label: string, id: string) {
  const button = await w.world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      Promise.resolve(
        parsePinnedOperationCatalog(view.projections.operation.payload).find(
          (one) => one.label === label && one.operationId.includes(type),
        )!.operationId,
      ),
  );
  await w.world.invoke(button.split('.').at(-1)!, {
    recordId: id,
    expectedRevision: await w.revision(type, id),
  });
}
export const DRAFT_CASES: readonly LostCase[] = [
  {
    name: 'what stands on a draft invoice already is not billed again, and the page does not promise to issue it',
    async run(w) {
      const { job } = await jobInRepair(w, 'V1');
      const { job: fresh } = await jobInRepair(w, 'V2');
      await drafted(w, JOB, 'Bill lines', job);
      const known = await w.bills();
      await pages(w, async ({ p }) => {
        const whole = await p.ask(JOB, job, 'finish_job');
        assert.equal(whole.status, 200, whole.said);
        assert.match(
          whole.said,
          /A draft invoice exists already with what Bill lines would bill for this jobs, so nothing is billed here, and that draft is not issued by this action\./u,
        );
        assert.match(whole.said, /No customer invoices is issued here/u);
        assert.doesNotMatch(whole.said, /It gets its number when you confirm/u);
        const done = await p.yes(JOB, job, whole);
        assert.equal(done.status, 200, done.said);
        assert.deepEqual(await w.bills(), known);
        const own = await p.ask(JOB, fresh, 'finish_job');
        assert.equal(own.status, 200, own.said);
        assert.doesNotMatch(own.said, /exists already/u);
        assert.match(own.said, /It gets its number when you confirm/u);
      });
    },
  },
  {
    name: 'a draft invoice that the lines go onto is said before the yes, and all that stands on it is in the total',
    async run(w) {
      const { job } = await jobInRepair(w, 'V3', ['250', '60']);
      const known = new Set((await w.bills()).map(({ id }) => id));
      await drafted(w, JOB, 'Bill lines', job);
      const [bill] = (await w.bills(known)).filter(({ lines }) =>
        lines.some(({ amount }) => Number(amount) === 60),
      );
      // One line is taken off the draft by hand; the other one stays on it.
      const line = bill!.lines.find(({ amount }) => Number(amount) === 60)!;
      await w.world.invoke(`${TYPES.invoice}_lines_archive`, {
        recordId: line.id,
        expectedRevision: await w.revision(`${TYPES.invoice}_lines`, line.id),
      });
      await pages(w, async ({ p }) => {
        const told = await p.ask(JOB, job, 'finish_job');
        assert.equal(told.status, 200, told.said);
        assert.match(told.said, EXISTS);
        assert.match(told.said, /Total CAD 310\.00/u);
      });
    },
  },
];

/** On `LOST_TAXED_STEPS`, where the company's rules name the code of a line. */
export const CODE_CASES: readonly LostCase[] = [
  {
    name: 'the review shows on each line the tax code that the company’s rule gives it, as the issued invoice then has it',
    async run(w) {
      const {
        rows: [scope],
      } = await w.admin.query<{ t: string; e: string }>(
        'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers LIMIT 1',
      );
      // The case before it in the same company may have entered them.
      if (!(await w.admin.query('SELECT FROM platform.tax_places')).rowCount) {
        await taxCatalog(w.admin, [scope!.t, scope!.e, w.company]);
        const rules = taxRules({
          app: w.world,
          pool: w.admin,
          world: w.world,
        } as never);
        for (const [kind, code] of [
          ['Rent', 'BOTH'],
          ['Delivery', 'ONLY-A'],
          ['Replacement', 'NONE'],
        ] as const)
          await rules.enter(kind, code);
      }
      const known = new Set((await w.bills()).map(({ id }) => id));
      const rental = await w.out(
        'Codes',
        await w.unit('Loader W1'),
        10,
        5,
        'CAD',
        undefined,
        '09:00',
        { used_at: 'Place 1' },
      );
      const p = await lostPages(w);
      try {
        const told = await p.ask(RENTAL, rental, 'report_lost', {
          [`value:${NS}:field.${RENTAL}_lost_on`]: w.day(-3),
        });
        assert.equal(told.status, 200, told.said);
        const codes = (html: string) =>
          [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
            .map(([, row]) => pageWords(row!).trim())
            .flatMap(
              (row) =>
                /(11,?300\.00|(?<![\d,.])500\.00|(?<![\d,.])25\.00)[\s\S]*?\b(BOTH|ONLY-A|NONE)\b/u
                  .exec(row)
                  ?.slice(1, 3)
                  .join(' ') ?? [],
            )
            .sort();
        const expected = ['11300.00 NONE', '25.00 ONLY-A', '500.00 BOTH'];
        assert.deepEqual(
          codes(told.html).map((one) => one.replace(',', '')),
          expected,
          told.said,
        );
        const done = await p.yes(RENTAL, rental, told);
        assert.equal(done.status, 200, done.said);
        // What Issue kept beside the invoice is what was read.
        const { rows: kept } = await w.admin.query<{ code: string }>(
          'SELECT rule_code AS code FROM platform.document_tax_line_rules WHERE line_id=ANY($1::uuid[]) ORDER BY 1',
          [
            (await w.bills(known)).flatMap(({ lines }) =>
              lines.map((l) => l.id),
            ),
          ],
        );
        assert.deepEqual(
          kept.map(({ code }) => code),
          ['BOTH', 'NONE', 'ONLY-A'],
        );
        assert.doesNotMatch(told.said, /\d{4}-\d{2}-\d{2}T\d{2}|UTC/u);
      } finally {
        await p.close();
      }
    },
  },
];

export const PLACE_CASES: readonly LostCase[] = [
  {
    name: 'the place of a lost machine is refused because it is lost, with the day, and opens again once the report is taken back',
    async run(w) {
      const unit = await w.unit('Loader Y1');
      const rental = await w.out('Place', unit, 10);
      await w.report(rental, w.day(-3));
      const yard = randomUUID();
      await w.world.invoke('location_create', {
        recordId: yard,
        relations: {},
        values: {
          [`${NS}:field.location_code`]: `YARD-${unit.slice(0, 6)}`,
          [`${NS}:field.location_name`]: 'Second yard',
          [`${NS}:field.location_type`]: `${NS}:option.warehouse`,
        },
      });
      const p = await lostPages(w);
      const place = async () => {
        const form = {
          expectedRevision: String(await w.revision(UNIT, unit)),
          newPlace: yard,
        };
        const asked = await p.send(UNIT, unit, {
          ...form,
          placeAction: 'review',
        });
        return asked.form.confirmationGrant
          ? p.send(UNIT, unit, {
              ...form,
              placeAction: 'confirm',
              confirmationGrant: asked.form.confirmationGrant,
            })
          : asked;
      };
      const day = new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(w.day(-3)));
      try {
        const lost = await place();
        const words = `This was reported lost on ${day}, so it lies nowhere and its place cannot change. Nothing was changed. Take that report back where it was made; its place can then be changed again.`;
        assert.ok(lost.said.includes(words), lost.said);
        // The company's own calendar is far ahead of the booking's: it was
        // lost on the day the page of the booking says.
        const calendar = randomUUID();
        const { rows } = await w.admin.query<{ t: string }>(
          `INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id)
           SELECT $1,tenant_id,environment_id,$2 FROM platform.active_release_pointers LIMIT 1 RETURNING tenant_id::text AS t`,
          [calendar, w.company],
        );
        await w.admin.query(
          `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
           VALUES ($1,$2,1,'2020-01-01','Pacific/Auckland','00:00')`,
          [rows[0]!.t, calendar],
        );
        const abroad = await place();
        assert.ok(abroad.said.includes(words), abroad.said);
        await w.undo(rental);
        // It is out again: the reason is another one, and a true one.
        const out = await place();
        assert.match(out.said, /This is out on a booking/u);
        assert.doesNotMatch(out.said, /reported lost/u);
      } finally {
        await p.close();
      }
    },
  },
];
