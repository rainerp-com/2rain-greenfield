// postgres-suite: postgres-475 (estimate 27 s)
/**
 * OUTSIDE-1, E (migration `erasing_rules`): how long something is kept: the rule
 * written down, what it shows before the yes, the yes of one or of two people,
 * and what a later design does to it. On the real logins, with made-up types.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  BOX,
  daysFrom,
  DONE,
  entity,
  erasingShop,
  erasingWorld,
  field,
  JOB,
  jobRule,
  laterShop,
  MACHINE,
  makeErasingTables,
  NAME,
  NICKNAME,
  OPEN,
  outcomeOf,
  PAPER,
  PHONE,
  PHOTO,
  PLACE,
  REMARK,
  RULES,
  shopThat,
  STAGE,
  type ErasingWorld,
} from '../helpers/erasing-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('erasing-rule', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
        await makeErasingTables(client);
      } finally {
        client.release();
      }
      resolve(opened);
      await new Promise<void>((done) => {
        finish = done;
      });
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

const AGO = (days: number) => daysFrom(new Date(), -days);
const worldTest = (
  name: string,
  run: (w: ErasingWorld) => Promise<void>,
  { open = true } = {},
) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await erasingWorld(pool, connection);
    try {
      if (open) {
        await w.word(true);
        await w.settings('/var/empty/erasing-test');
        await w.goLive();
      }
      await run(w);
    } finally {
      await w.end();
    }
  });
/** Ana alone: nobody else has an owner's seat or may approve. */
const alone = (w: ErasingWorld) =>
  w.policy(
    `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
    w.ben.principalId,
  );

worldTest(
  'closed: without the installer’s word, and without his two settings, no rule is written down',
  async (w) => {
    await w.live(erasingShop.design);
    assert.equal(await w.note(), 0);
    assert.equal(await w.shownRule(), null);
    assert.equal(await w.news(), null);
    const kinds = async () =>
      (await w.eraseDesk.identity.decisionKinds()).map(({ kind }) => kind);
    assert.equal((await kinds()).includes('eraseByRule'), false);
    assert.equal(
      await outcomeOf(w.prepare()),
      'erasing.notOpenedHere',
      'without the installer’s word',
    );
    const job = await w.doneJob(AGO(100));
    assert.equal(await outcomeOf(w.hold(w.ana, job)), 'erasing.notOpenedHere');
    await w.word(true);
    assert.equal((await kinds()).includes('eraseByRule'), true);
    assert.equal(await outcomeOf(w.prepare()), 'erasing.noBackupDays');
    await w.settings('/var/empty/erasing-test');
    assert.equal(await outcomeOf(w.prepare()), 'erasing.notChecked');
    assert.equal(await w.note(), 1);
    assert.equal(await outcomeOf(w.prepare()), 'ok');
    // Taken back between the yes and the worker: nothing holds.
    const id = await w.prepare();
    const proof = await w.eraseDesk.issue(w.ana, w.west, id);
    await w.word(false);
    assert.equal(
      await outcomeOf(w.eraseDesk.apply(proof, w.west)),
      'decision target unavailable',
    );
    assert.equal((await w.ruleRow(id)).state, 'draft');
  },
  { open: false },
);

worldTest(
  'the preview says how many are due, which are held and why, and what is left of an older design',
  async (w) => {
    const old = await w.doneJob(AGO(100));
    const soon = await w.doneJob(AGO(20));
    await w.doneJob(AGO(100), { [STAGE]: OPEN });
    await w.doneJob(AGO(100), {}, w.east);
    const billed = await w.doneJob(AGO(90));
    await w.engineRow('open_item_issued_numbers', {
      legal_entity_id: w.west,
      record_id: billed,
      number: 'A1',
    });
    const seen = await w.preview();
    assert.deepEqual([seen.due, seen.soon], [2, 1]);
    assert.deepEqual(
      seen.records.map((one) => [one.record, one.waits, one.rests]),
      [
        [old, null, null],
        [billed, null, 'a bill'],
        [soon, null, null],
      ],
    );
    assert.deepEqual(seen.left, []);
    assert.deepEqual(seen.unanswered, []);
    // Another company of the rule, and one that is not there.
    assert.equal((await w.preview(w.ana, RULES.jobs, [w.east])).due, 1);
    assert.equal(
      await outcomeOf(w.preview(w.ana, RULES.places, [w.west])),
      'erasing.companies',
    );
    assert.equal(
      await outcomeOf(w.prepare(w.ana, RULES.jobs, [])),
      'erasing.companies',
    );
    assert.equal(await outcomeOf(w.preview(w.staff)), 'erasing.ownerOnly');
    assert.equal(await outcomeOf(w.prepare(w.staff)), 'erasing.ownerOnly');
  },
);

worldTest(
  'a field and a type that a rollback left behind are named, stay until somebody chose them, and can be chosen',
  async (w) => {
    await w.goLive(laterShop);
    const job = await w.doneJob(AGO(100), { [NICKNAME]: 'Shorty' });
    await w.doneJob(AGO(100));
    await w.make(BOX, { [field(`${BOX}_name`)]: 'Aunt May' }, AGO(100));
    await w.goLive(erasingShop);
    const seen = await w.preview();
    assert.deepEqual(
      seen.left.map((one) => [one.type, one.label, one.typeGone, one.filled]),
      [
        ['Jobs', 'Nickname', false, 1],
        ['Boxes', 'Name', true, 1],
      ],
    );
    // Not chosen: the yes says that they stay.
    const kept = await w.prepare();
    const said = async (id: string) =>
      (
        (await w.eraseDesk.review(w.ana, w.west, id)).terms as {
          targets: Record<string, string>[];
        }
      ).targets[0]!;
    assert.equal((await said(kept)).fieldsNoLongerInTheDesign, 'none');
    assert.equal(
      (await said(kept)).thoseThatStay,
      'Boxes: Name, Jobs: Nickname',
    );
    const both = [
      `${entity(JOB)} ${NICKNAME}`,
      `${entity(BOX)} ${field(`${BOX}_name`)}`,
    ];
    const id = await w.holds(RULES.jobs, [w.west], both);
    // The box is due by the rule as well, from the day it was made.
    await w.nights(new Date(Date.now() + 1000), 1);
    const { rows } = await w.admin.query<{ entity_id: string; n: string }>(
      'SELECT entity_id, count(*) AS n FROM platform.erasing_list WHERE rule_id=$1 GROUP BY 1 ORDER BY 1',
      [id],
    );
    assert.deepEqual(rows, [
      { entity_id: entity(BOX), n: '1' },
      { entity_id: entity(JOB), n: '2' },
    ]);
    assert.ok(await w.row(id, job));
    // What is not left behind cannot be named.
    assert.equal(
      await outcomeOf(
        w.prepare(w.ana, RULES.jobs, [w.west], [`${entity(JOB)} ${PHONE}`]),
      ),
      'erasing.unavailable',
    );
    // It is in the design again: the rule stops until it is signed anew.
    await w.goLive(laterShop);
    assert.equal((await w.ruleRow(id)).stop_reason, 'design');
  },
);

worldTest(
  'what the passkey signs says what goes, when, and that nothing is erased by it',
  async (w) => {
    const id = await w.prepare();
    const {
      targets: [said],
    } = (await w.eraseDesk.review(w.ana, w.west, id)).terms as {
      targets: Record<string, unknown>[];
    };
    assert.match(String(said!.whatThisYesDoes), /Nothing is erased by it/u);
    assert.equal(
      said!.when,
      '30 days after it last came into the stage “Done”',
    );
    assert.equal(said!.stages, 'Done');
    assert.equal(said!.words, 'Phone, Tasks: What');
    assert.equal(
      said!.files,
      'Identity paper (not a proof for the books: also after a bill was issued), Photo (stays for good once a bill was issued)',
    );
    assert.equal(said!.backups, 'keep a copy for 35 days');
    // By name, for who signs may not open the page of the rule.
    assert.equal(said!.whose, 'West Yard');
    const both = await w.prepare(w.ana, RULES.jobs, [w.west, w.east]);
    assert.equal(
      (
        (
          await w.eraseDesk.review(
            w.ana,
            w.west < w.east ? w.west : w.east,
            both,
          )
        ).terms as { targets: Record<string, unknown>[] }
      ).targets[0]!.whose,
      'East Yard, West Yard',
    );
    assert.match(String(said!.secondPerson), /somebody else can approve/u);
    // Another person's draft cannot be signed in their place.
    assert.equal(
      await outcomeOf(w.sign(w.ben, id)),
      'decision target unavailable',
    );
  },
);

worldTest('signed by one of two it stays a draft', async (w) => {
  await w.doneJob(AGO(100));
  const id = await w.prepare();
  await w.sign(w.ana, id);
  assert.equal((await w.ruleRow(id)).state, 'half', 'one yes of two');
  assert.equal(await w.night(new Date()), 'nothing');
  assert.equal((await w.listed(w.ana)).length, 0);
  // Not by the same person again, and not by somebody who cannot approve.
  for (const who of [w.ana, w.staff])
    assert.notEqual(await outcomeOf(w.sign(who, id)), 'ok');
  assert.equal((await w.ruleRow(id)).state, 'half');
  await w.sign(w.ben, id);
  const rule = await w.ruleRow(id);
  assert.deepEqual([rule.state, rule.departures], ['live', null]);
  // Both are told, and so is nobody who may do nothing.
  assert.deepEqual(
    (await w.news(w.ben))!.told.map(({ what }) => what),
    ['live', 'confirm'],
  );
  assert.equal(await w.news(w.staff), null);
});

worldTest(
  'an owner nobody else can approve beside signs alone; who can again needs two',
  async (w) => {
    await alone(w);
    const id = await w.prepare();
    // Somebody gets the seat between the yes and the worker.
    const proof = await w.eraseDesk.issue(w.ana, w.west, id);
    await w.policy(
      `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
      w.ben.principalId,
    );
    assert.equal(
      await outcomeOf(w.eraseDesk.apply(proof, w.west)),
      'reviewed decision changed',
    );
    assert.equal((await w.ruleRow(id)).state, 'draft');
    await alone(w);
    const other = await w.prepare();
    await w.sign(w.ana, other);
    const rule = await w.ruleRow(other);
    assert.equal(rule.state, 'live');
    assert.ok(Array.isArray(rule.departures));
    // The table itself refuses one yes where there are two people.
    const forged = await w.prepare();
    await w.policy(
      `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
      w.ben.principalId,
    );
    assert.equal(
      await outcomeOf(
        w.admin.query(
          `UPDATE platform.erasing_rules SET state='live', live_at=now(), holds_now=signed->'rule', first_by=drafted_by,
             first_proof=(SELECT first_proof FROM platform.erasing_rules WHERE rule_id=$2) WHERE rule_id=$1`,
          [forged, other],
        ),
      ),
      'erasing.proofRequired',
    );
  },
);

worldTest(
  'a stopped rule is started again only with the yes of both',
  async (w) => {
    const id = await w.holds();
    assert.equal(await outcomeOf(w.stop(w.staff, id)), 'erasing.ownerOnly');
    // One person stops it at once.
    assert.equal(await w.stop(w.ben, id), true);
    assert.deepEqual(
      [(await w.ruleRow(id)).state, (await w.ruleRow(id)).stop_reason],
      ['stopped', 'person'],
    );
    assert.equal(
      await outcomeOf(
        w.admin.query(
          `UPDATE platform.erasing_rules SET state='live', stopped_at=NULL, stop_reason=NULL WHERE rule_id=$1`,
          [id],
        ),
      ),
      'erasing.onlyForward',
      'a stopped rule lives again without a yes',
    );
    const again = await w.prepare();
    await w.sign(w.ana, again);
    assert.equal((await w.ruleRow(again)).state, 'half');
    assert.equal(await w.night(new Date()), 'nothing');
    await w.sign(w.ben, again);
    assert.equal((await w.ruleRow(again)).state, 'live');
  },
);

worldTest(
  'a later design: less holds at once, more waits, another field stops the rule',
  async (w) => {
    const id = await w.holds();
    const parts = async () =>
      Object.keys(((await w.ruleRow(id)).holds_now as { parts: object }).parts)
        .length;
    assert.equal(await parts(), 4);
    const saying = (change: Record<string, unknown>) =>
      shopThat(jobRule({ rule: RULES.jobs, ...change }));
    // Fewer fields and more days.
    await w.goLive(
      saying({ parts: [`field ${PHONE}`], noProof: [], days: '60' }),
    );
    let rule = await w.ruleRow(id);
    assert.deepEqual(
      [rule.state, rule.waits, await parts(), rule.holds_now!.days],
      ['live', false, 1, 60],
    );
    // More fields, fewer days, more stages and a new tick wait for a new yes.
    await w.goLive(
      saying({
        parts: [`field ${PHONE}`, `field ${NAME}`, `files ${PHOTO}`],
        noProof: [`files ${PHOTO}`],
        days: '5',
        stages: ['every'],
      }),
    );
    rule = await w.ruleRow(id);
    assert.deepEqual(
      [rule.state, rule.waits, rule.holds_now!.days, rule.holds_now!.stages],
      ['live', true, 30, [DONE]],
      'fewer days than were signed',
    );
    assert.deepEqual(
      Object.entries(
        (rule.holds_now as { parts: Record<string, { noProof?: true }> }).parts,
      ).map(([key, { noProof }]) => [key, noProof]),
      [
        [`field ${PHONE}`, undefined],
        [`files ${PHOTO}`, undefined],
      ],
    );
    // The days count from something else: that is another rule.
    await w.goLive(saying({ after: 'made' }));
    assert.equal((await w.ruleRow(id)).stop_reason, 'design');
  },
);

worldTest('a field that changed in the design stops the rule', async (w) => {
  const id = await w.holds();
  const other = structuredClone(erasingShop.design) as {
    fields: { fieldId: string; label: string }[];
  };
  other.fields.find(({ fieldId }) => fieldId === PHONE)!.label = 'Bank account';
  await w.goLive({ design: other as never, storage: erasingShop.storage });
  const rule = await w.ruleRow(id);
  assert.deepEqual([rule.state, rule.stop_reason], ['stopped', 'design']);
  assert.match(rule.stop_said!, /changed in the design/u);
  assert.equal((await w.ruleRow(id)).state, 'stopped');
});

worldTest(
  'a block that reads a value of the rule stops it with its release',
  async (w) => {
    const id = await w.holds();
    const design = structuredClone(erasingShop.design);
    design.documentTaxes = [{ placeFieldId: PHONE }];
    await w.goLive({ design, storage: erasingShop.storage });
    const rule = await w.ruleRow(id);
    assert.deepEqual([rule.state, rule.stop_reason], ['stopped', 'read']);
    assert.equal(rule.stop_said, '“Phone” is read by a tax');
    assert.equal((await w.shownRule())!.readBy, '“Phone” is read by a tax');
    assert.equal(await outcomeOf(w.prepare()), 'erasing.read');
  },
);

worldTest(
  'a rule changed since it was written down cannot be signed; taken off, it stops',
  async (w) => {
    const id = await w.prepare();
    await w.goLive(shopThat(jobRule({ rule: RULES.jobs, days: '31' })));
    assert.equal(
      await outcomeOf(w.sign(w.ana, id)),
      'decision target unavailable',
      'a rule that changed since it was read',
    );
    const live = await w.holds();
    await w.goLive(
      shopThat({
        kind: 'declareErasing',
        entity: entity(JOB),
        rule: RULES.jobs,
        parts: [],
      }),
    );
    assert.equal((await w.ruleRow(live)).stop_reason, 'design');
  },
);

worldTest(
  'for records all companies share, and for a type without stages',
  async (w) => {
    const place = await w.make(
      PLACE,
      { [field(`${PLACE}_name`)]: 'Barn', [field(`${PLACE}_kept_for`)]: 'Ida' },
      AGO(100),
    );
    const machine = await w.make(
      MACHINE,
      { [field(`${MACHINE}_name`)]: 'Digger', [REMARK]: 'Ida took it' },
      AGO(100),
    );
    const places = await w.holds(RULES.places, []);
    const machines = await w.holds(RULES.machines);
    await w.nights(new Date(Date.now() + 1000), 1);
    assert.ok(await w.row(places, place));
    assert.ok(await w.row(machines, machine));
    // One rule of the design holds once for a company: a new yes ends the old.
    const newer = await w.holds(RULES.machines, [w.west, w.east]);
    assert.equal((await w.ruleRow(machines)).state, 'ended');
    assert.equal((await w.ruleRow(newer)).state, 'live');
    assert.equal(await w.row(machines, machine), undefined);
    assert.ok(PAPER);
  },
);

/** What the copy outside and the told ones say of a rule that was made narrower. */
const narrower = async (w: ErasingWorld) =>
  (
    await w.admin.query<{ n: number }>(
      `SELECT count(*)::integer AS n FROM platform.erasing_told WHERE environment_id=$1 AND what='changed'`,
      [w.scope.environmentId],
    )
  ).rows[0]!.n;

worldTest(
  'a release that changes something else leaves every rule as it was signed, also for a type without stages',
  async (w) => {
    const machine = await w.make(MACHINE, { [REMARK]: 'Ida' }, AGO(100));
    const [jobs, machines] = [await w.holds(), await w.holds(RULES.machines)];
    const counted = async (id: string) =>
      (
        await w.admin.query<{ at: Date }>(
          'SELECT counted_from AS at FROM platform.erasing_rules WHERE rule_id=$1',
          [id],
        )
      ).rows[0]!.at.getTime();
    const before = [await counted(jobs), await counted(machines)];
    assert.equal(
      await outcomeOf(w.goLive(laterShop)),
      'ok',
      'the next release cannot be noted',
    );
    for (const id of [jobs, machines]) {
      const rule = await w.ruleRow(id);
      assert.deepEqual([rule.state, rule.waits], ['live', false]);
    }
    // The seven days go on, and nobody is told of a change that was none.
    assert.deepEqual([await counted(jobs), await counted(machines)], before);
    assert.equal(await narrower(w), 0);
    await w.nights(new Date(Date.now() + 1000), 1);
    assert.ok(await w.row(machines, machine));
    await w.hold(w.ana, machine, 'A quarrel', MACHINE);
    assert.equal(await outcomeOf(w.prepare()), 'ok');
  },
);

/** The shop whose machines have stages as well, made after their rule was signed. */
const stagedMachines = () => {
  const design = structuredClone(erasingShop.design) as {
    stateMachines: { machineId: string }[];
  };
  const of = design.stateMachines.find(({ machineId }) =>
    machineId.endsWith(`.${JOB}`),
  )!;
  design.stateMachines.push(
    JSON.parse(JSON.stringify(of).replaceAll(JOB, MACHINE)) as typeof of,
  );
  return { design: design as never, storage: erasingShop.storage };
};
worldTest(
  'a type that gets stages after the yes stops its rule; the others run their night',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const [jobs, machines] = [await w.holds(), await w.holds(RULES.machines)];
    await w.goLive(stagedMachines());
    const stopped = await w.ruleRow(machines);
    assert.deepEqual(
      [stopped.state, stopped.stop_reason, stopped.stop_said],
      ['stopped', 'design', 'it has other stages now'],
      'a type that got stages',
    );
    await w.nights(new Date(Date.now() + 1000), 1);
    assert.ok(await w.row(jobs, job));
    assert.deepEqual(
      (await w.news())!.told.slice(0, 1).map(({ what, type }) => [what, type]),
      [['stopped', 'Machines']],
    );
  },
);

worldTest(
  'a rule that cannot be read stops alone in the night and is told',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const rules = [await w.holds(), await w.holds(RULES.machines)];
    // As no release leaves it: whatever makes a rule unreadable, only it stops.
    await w.admin.query(
      `UPDATE platform.erasing_rules SET holds_now = holds_now || '{"after":{"kind":"date","fieldId":"none"}}' WHERE rule_id=$1`,
      [rules[1]],
    );
    assert.equal(
      await outcomeOf(w.nights(new Date(Date.now() + 1000), 1)),
      'ok',
      'one rule fails the night of all',
    );
    assert.ok(await w.row(rules[0]!, job));
    const stopped = await w.ruleRow(rules[1]!);
    assert.deepEqual(
      [stopped.state, stopped.stop_reason],
      ['stopped', 'design'],
    );
    assert.match(stopped.stop_said!, /not stored that way any more/u);
    assert.equal((await w.news())!.told[0]!.what, 'stopped');
  },
);

worldTest(
  'a hold on a whole type is shown with its reason and taken off by an owner, also when no rule holds',
  async (w) => {
    const rule = await w.holds();
    await w.hold(w.ana, null, 'An audit');
    await w.stop(w.ana, rule);
    const { holds } = (await w.shownRule())!;
    assert.deepEqual(
      holds.map(({ type, reason, by, keptOutside }) => [
        type,
        reason,
        typeof by,
        keptOutside,
      ]),
      [[true, 'An audit', 'string', false]],
      'the hold on the type on the page of its rule',
    );
    // Another type's page does not name it.
    assert.deepEqual((await w.shownRule(w.ana, RULES.machines))!.holds, []);
    await w.holdOff(w.ben, holds[0]!.hold!);
    assert.deepEqual((await w.shownRule())!.holds, []);
  },
);
