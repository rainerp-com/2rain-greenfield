// postgres-suite: postgres-855 (estimate 60 s)
/**
 * OUTSIDE-1, "the door" (migration `outside_door`): what one yes opens, what
 * closes it, and what a later design may show. On the real logins, with designs
 * of a made-up shop. The passkey itself is asked in `outside-door-clicks`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import test, { after, before } from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  choices,
  design,
  doorWorld,
  machines,
  NAME,
  outcomeOf,
  pageOf,
  PRICE,
  wider,
  without,
  type DoorWorld,
  JOBS,
  type Json,
} from '../helpers/outside-door-world.js';
import pg from 'pg';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { withActivationVerifierTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { personContext } from '../helpers/standing-authority.js';
import { anyoneWaits, untilItWaits } from '../helpers/two-connections.js';
import {
  DOOR_PEOPLE,
  DOOR_STATES,
  DOORS,
} from '../../packages/canonical-model/src/outside-doors-source.js';
import { doorRows } from '../../packages/postgres-provider/src/outside-doors-read.js';
import { outsideTypes } from '../../packages/canonical-model/src/outside-view.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-door', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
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

/** A shop whose design is live and noted, and the installer's word stored. */
const shopTest = (
  name: string,
  run: (w: DoorWorld) => Promise<void>,
  { word = true } = {},
) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await doorWorld(pool, connection);
    try {
      await w.live(design());
      if (word) {
        await w.word(true);
        assert.equal(await w.worker(), 1);
      }
      await run(w);
    } finally {
      await w.end();
    }
  });
const OUT = [
  'custom_machines_name',
  'custom_machines_sell_price',
  'custom_machines_size',
  'custom_machines_size_large',
  'custom_machines_size_small',
];
const beside = (...gone: string[]) =>
  OUT.filter((one) => !gone.includes(one.replace('custom_machines_', '')));

shopTest(
  'without the installer’s word nothing is offered, written down or signed',
  async (w) => {
    assert.equal(await w.worker(), 0);
    assert.equal(await w.shown(), null);
    assert.equal(await outcomeOf(w.prepare()), 'outside.notOpenedHere');
    const offered = async () =>
      (await w.desk.identity.decisionKinds()).some(
        ({ kind }) => kind === 'openOutside',
      );
    assert.equal(await offered(), false);
    await w.word(true);
    assert.equal(await offered(), true);
    assert.equal(await w.worker(), 1);
    const door = await w.prepare();
    const proof = await w.issue(w.ana, door);
    // Taken back between the yes and the worker, and after it was open.
    await w.word(false);
    assert.equal(
      await outcomeOf(w.apply(proof)),
      'decision target unavailable',
    );
    assert.equal((await w.door(door)).state, 'prepared');
    await w.word(true);
    await w.apply(proof);
    assert.equal((await w.door(door)).dark, null);
    await w.word(false);
    assert.equal((await w.door(door)).dark, 'word');
    // Closing asks for no word.
    assert.equal(await w.close(w.ben), true);
    assert.equal((await w.door(door)).state, 'ended');
  },
  { word: false },
);

shopTest('one yes opens what was read, item by item', async (w) => {
  const door = await w.prepare();
  assert.deepEqual(
    [(await w.door(door)).state, (await w.door(door)).dark],
    ['prepared', 'closed'],
  );
  assert.equal((await w.shown())!.door, null);
  const { terms } = await w.desk.review(w.ana, w.west, door);
  const [said] = (terms as { targets: Record<string, string>[] }).targets;
  assert.match(said!.label!, /to everyone on the internet/u);
  assert.equal(
    said!.pages,
    '“Our machines” at the address our-machines, where a visit begins: the records “What we rent” / # Machines for a day',
  );
  assert.match(
    said!.records!,
    /^“What we rent” shows of Machines, where Show on the site says yes: .*Size \(Large, Small\)/u,
  );
  assert.equal(said!.amountsThatGoOut, 'Sell price in “What we rent”');
  assert.equal(
    said!.whatTheYesDoesNotCover,
    'what people and the company’s own code write, the order of parts, the look, by which of the shown fields people order, narrow or search them, whether people may keep them in a basket, and the company’s name at the head of the page. A change of these is seen at once, without another yes',
  );
  assert.doesNotMatch(JSON.stringify(said), /Worth of jobs|Purchase/u);
  await w.apply(await w.issue(w.ana, door));
  assert.equal((await w.door(door)).dark, null);
  assert.deepEqual(await w.out(door), OUT);
  // Of the database's own names the plan has its table and its columns.
  const { shown } = await w.door(door);
  const kept = Object.values(shown as Record<string, { keptIn?: string }>)
    .flatMap(({ keptIn }) => keptIn ?? [])
    .map((name) => name.slice(0, 6))
    .sort();
  assert.deepEqual(kept, ['nsm_c_', 'nsm_c_', 'nsm_c_', 'nsm_t_']);
  // Staff of the company read it; only an owner may press.
  const read = (await w.shown(w.staff))!;
  assert.deepEqual(
    [read.door!.state, read.door!.dark, read.mayOpen, read.mayClose],
    ['live', null, false, false],
  );
  assert.deepEqual(
    read.door!.leftOut.map(({ label, why }) => [label, why]),
    [['Worth of jobs', 'workedOut']],
  );
  // The customers' door is another one, with what is of a customer.
  assert.equal((await w.shown(w.ana, w.west, 'customer'))!.door, null);
  const theirs = await w.open(w.ben, w.west, 'customer');
  assert.deepEqual(await w.out(theirs), [
    'custom_jobs_done',
    'custom_jobs_lines_parent',
    'custom_jobs_lines_what',
    'custom_jobs_name',
    'custom_jobs_value',
  ]);
  assert.deepEqual(
    (await w.shown(w.ana, w.west, 'customer'))!.door!.leftOut,
    [],
  );
});

shopTest('only an owner writes down, signs and closes', async (w) => {
  assert.equal(await outcomeOf(w.prepare(w.staff)), 'outside.ownerOnly');
  assert.equal(await outcomeOf(w.close(w.staff)), 'outside.ownerOnly');
  const door = await w.prepare();
  // Another owner does not sign what somebody else wrote down.
  assert.equal(
    await outcomeOf(w.desk.review(w.ben, w.west, door)),
    'decision target unavailable',
  );
  // Neither does a row that says so make it live, nor the yes to another door.
  await w.open(w.ana, w.east);
  assert.equal(
    await outcomeOf(
      w.admin.query(
        `UPDATE platform.outside_doors SET state='live', opened_at=now(),
           proof_id=(SELECT proof_id FROM platform.outside_doors WHERE company_id=$2 AND state='live') WHERE door_id=$1`,
        [door, w.east],
      ),
    ),
    'outside.proofRequired',
  );
  for (const sql of [
    'INSERT INTO platform.outside_doors SELECT (jsonb_populate_record(d, \'{"state":"live"}\')).* FROM platform.outside_doors d WHERE door_id=$1',
    'DELETE FROM platform.outside_doors WHERE door_id=$1',
  ])
    assert.match(
      await outcomeOf(w.admin.query(sql, [door])),
      /outside\.(?:proofRequired|onlyEnds)/u,
      sql,
    );
});

shopTest(
  'any owner closes at once, and a yes that waits goes with it',
  async (w) => {
    const door = await w.open();
    const waiting = await w.prepare(w.ben);
    const proof = await w.issue(w.ben, waiting);
    assert.equal(await w.close(w.ben), true);
    const closed = await w.door(door);
    assert.deepEqual(
      [closed.state, closed.reason, closed.dark, closed.shown],
      ['ended', 'owner', 'closed', null],
    );
    assert.equal(
      await outcomeOf(w.apply(proof)),
      'decision target unavailable',
    );
    assert.equal((await w.shown())!.door!.state, 'ended');
    assert.equal(await w.close(), false);
    // It says since when, and opens again by a new yes.
    const again = await w.prepare();
    const { terms } = await w.desk.review(w.ana, w.west, again);
    assert.ok(
      (terms as { targets: Record<string, string>[] }).targets[0]!.closedSince,
    );
    await w.apply(await w.issue(w.ana, again));
    assert.equal((await w.door(again)).dark, null);
  },
);

shopTest('of two owners who open at once the later yes stands', async (w) => {
  const [one, two] = [await w.prepare(w.ana), await w.prepare(w.ben)];
  const proofs = [await w.issue(w.ana, one), await w.issue(w.ben, two)];
  const both = await Promise.all(
    proofs.map((proof) => outcomeOf(w.apply(proof))),
  );
  // One that met the other is applied by the next pass of the worker.
  for (const [at, came] of both.entries())
    if (came !== 'ok') await w.apply(proofs[at]!);
  const doors = [await w.door(one), await w.door(two)];
  assert.deepEqual(doors.map(({ state }) => state).sort(), ['ended', 'live']);
  assert.equal(
    doors.find(({ state }) => state === 'ended')!.reason,
    'replaced',
  );
});

shopTest(
  'the yes was for the design that was read, and for no other',
  async (w) => {
    const door = await w.prepare();
    const proof = await w.issue(w.ana, door);
    await w.live(design(wider));
    await w.worker();
    assert.equal(
      await outcomeOf(w.apply(proof)),
      'decision target unavailable',
    );
    assert.equal((await w.door(door)).state, 'prepared');
    // Nor for other words than were signed.
    const next = await w.prepare();
    const signed = await w.issue(w.ana, next);
    await w.admin.query(
      'ALTER TABLE platform.outside_doors DISABLE TRIGGER outside_door_only_ends',
    );
    await w.admin.query(
      `UPDATE platform.outside_doors SET signed = signed - (SELECT k FROM jsonb_object_keys(signed) k WHERE k LIKE '%words%') WHERE door_id=$1`,
      [next],
    );
    await w.admin.query(
      'ALTER TABLE platform.outside_doors ENABLE TRIGGER outside_door_only_ends',
    );
    assert.equal(await outcomeOf(w.apply(signed)), 'reviewed decision changed');
  },
);

shopTest(
  'a new design is dark until it is checked, and opens by itself with what was signed',
  async (w) => {
    const door = await w.open();
    await w.live(design(), { verified: false });
    assert.equal((await w.door(door)).dark, 'checking');
    assert.equal(await w.worker(), 0);
    assert.equal(await outcomeOf(w.prepare(w.ben)), 'outside.notChecked');
    await w.live(design());
    assert.equal((await w.door(door)).dark, 'checking');
    assert.equal(await w.worker(), 1);
    assert.equal((await w.door(door)).dark, null);
    assert.deepEqual(await w.out(door), OUT);
  },
);

shopTest('a choice that is added makes its field wait', async (w) => {
  const door = await w.open();
  await w.live(design(wider));
  await w.worker();
  assert.deepEqual(
    await w.out(door),
    beside('size', 'size_large', 'size_small'),
  );
  const { door: said } = (await w.shown())!;
  assert.deepEqual(
    said!.leftOut
      .filter(({ why }) => why === 'waits')
      .map(({ label }) => label),
    ['Size'],
  );
  assert.equal(said!.dark, null);
  // Signed as it stands now, it goes out whole.
  const next = await w.open(w.ben);
  assert.deepEqual(
    await w.out(next),
    [...OUT, 'custom_machines_size_huge'].sort(),
  );
  assert.equal((await w.door(door)).reason, 'replaced');
});

shopTest('a part that is not what was signed waits', async (w) => {
  const door = await w.open();
  const view = (change: (one: Json) => void) => (of: Json) =>
    change(machines(of));
  for (const [what, change, out] of [
    [
      'another name of a field',
      (of: Json) => {
        (of.fields as Json[]).find((one) => one.fieldId === PRICE)!.label =
          'Price a day';
      },
      beside('sell_price'),
    ],
    [
      'another condition of the view',
      view((one) => {
        one.only = { kind: 'yes', fieldId: NAME };
      }),
      [],
    ],
    [
      'another name of the only page that shows it',
      (of: Json) => {
        (of.outsidePages as Json[]).find(
          ({ audience }) => audience === 'everyone',
        )!.title = 'All machines';
      },
      [],
    ],
    ['the design as it was signed', () => undefined, OUT],
  ] as const) {
    await w.live(design(change as (of: Json) => void));
    await w.worker();
    assert.deepEqual(await w.out(door), out, what);
  }
});

shopTest(
  'what a design drops is struck, also when nobody looked in between',
  async (w) => {
    const door = await w.open();
    // Gone and made again with its old identity, before the worker looks.
    await w.live(design(without(PRICE)));
    await w.live(design());
    assert.equal(await w.worker(), 2);
    assert.deepEqual(await w.out(door), beside('sell_price'));
    assert.equal((await w.door(door)).struck.length, 1);
    // One choice less leaves the rest of its field; it does not come back alone.
    const fewer = choices((now) => now.slice(0, 1));
    await w.live(design(fewer));
    await w.worker();
    assert.deepEqual(await w.out(door), beside('sell_price', 'size_large'));
    await w.live(design());
    await w.worker();
    assert.deepEqual(
      await w.out(door),
      beside('sell_price', 'size', 'size_large', 'size_small'),
    );
    // A new yes brings all of it back.
    const next = await w.open(w.ben);
    assert.deepEqual(await w.out(next), OUT);
  },
);

for (const [what, reason, lose, back] of [
  [
    'the account',
    'account',
    "UPDATE platform.staff_accounts SET status='inactive' WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)",
    "UPDATE platform.staff_accounts SET status='active' WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)",
  ],
  [
    'the seat',
    'seat',
    'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
    'UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
  ],
  [
    'a right that is needed',
    'right',
    "UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.app:permission.custom_machines_read') AND $3::uuid IS NOT NULL",
    "UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.app:permission.custom_machines_read') AND $3::uuid IS NOT NULL",
  ],
] as const)
  shopTest(
    `${what} of who opened it is lost: closed with that commit, and it stays so`,
    async (w) => {
      const door = await w.open();
      const theirs = await w.open(w.ben, w.east);
      await w.policy(lose, w.ana.principalId);
      const now = await w.door(door);
      assert.deepEqual(
        [now.state, now.reason, now.dark, now.shown],
        ['suspended', reason, 'closed', null],
      );
      // A door under another owner is only closed by what that one lost.
      assert.equal(
        (await w.door(theirs)).state,
        reason === 'right' ? 'suspended' : 'live',
      );
      await w.policy(back, w.ana.principalId);
      assert.equal((await w.door(door)).state, 'suspended');
      await w.live(design());
      await w.worker();
      assert.equal((await w.door(door)).state, 'suspended');
      assert.equal((await w.shown(w.ben))!.door!.stopReason, reason);
      const again = await w.open(w.ben);
      assert.equal((await w.door(again)).dark, null);
    },
  );

shopTest(
  'the right is asked again, also when no trigger wrote its loss down',
  async (w) => {
    const door = await w.open();
    await w.admin.query(
      'ALTER TABLE platform.current_policy_memberships DISABLE TRIGGER outside_suspend_lapsed',
    );
    try {
      await w.policy(
        'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
        w.ana.principalId,
      );
    } finally {
      await w.admin.query(
        'ALTER TABLE platform.current_policy_memberships ENABLE TRIGGER outside_suspend_lapsed',
      );
    }
    const now = await w.door(door);
    assert.deepEqual([now.state, now.dark], ['live', 'seat']);
  },
);

shopTest(
  'a right that is held in another company does not carry this one',
  async (w) => {
    const door = await w.open();
    await w.policy(
      `WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,gen_random_uuid(),'east') RETURNING role_id),
         held AS (INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
           SELECT $1,$2,gen_random_uuid(),$3,role_id,$4 FROM made)
       INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT $1,$2,role_id,'northstar.app:permission.custom_machines_read','northstar.app:entity.custom_machines' FROM made`,
      w.ana.principalId,
      w.east,
    );
    await w.policy(
      `UPDATE platform.current_policy_permission_grants g SET revoked_at=now() FROM platform.current_policy_roles r
        WHERE (g.tenant_id,g.environment_id,g.permission_id)=($1,$2,'northstar.app:permission.custom_machines_read')
          AND r.role_id=g.role_id AND r.role_key='staff-owner'`,
    );
    const now = await w.door(door);
    assert.deepEqual([now.state, now.reason], ['suspended', 'company']);
    assert.equal(await outcomeOf(w.prepare()), 'outside.notHeld');
    assert.equal(await outcomeOf(w.prepare(w.ana, w.east)), 'ok');
  },
);

shopTest(
  'a design that needs a right the opener does not have closes the pages',
  async (w) => {
    const door = await w.open();
    // The records are now read by a right nobody was given.
    const right = 'northstar.app:permission.custom_machines_browse';
    await w.live(
      design((of) => {
        (of.permissions as Json[]).push({
          permissionId: right,
          resource: { targetId: 'northstar.app:entity.custom_machines' },
        });
        for (const query of of.queries as Json[])
          if (String(query.queryId).endsWith('query.custom_machines_get'))
            query.permission = { targetId: right };
      }),
    );
    await w.worker();
    const now = await w.door(door);
    assert.deepEqual(
      [now.state, now.reason, now.shown],
      ['suspended', 'right', null],
    );
    assert.equal(await outcomeOf(w.prepare()), 'outside.notHeld');
  },
);

shopTest('a field that held a cost is left out', async (w) => {
  const door = await w.open();
  // A rule of a design in between wrote the item's cost into the price.
  await w.live(
    design((of) => {
      of.documentGenerations = [
        ...((of.documentGenerations as Json[] | undefined) ?? []),
        {
          label: 'Take over the cost',
          target: {
            kind: 'create',
            header: [
              {
                from: 'northstar.app:field.item_standard_cost_cad',
                to: PRICE,
              },
            ],
          },
        },
      ];
    }),
  );
  await w.live(design());
  await w.worker();
  assert.deepEqual(await w.out(door), beside('sell_price'));
  assert.deepEqual(
    (await w.shown())!
      .door!.leftOut.filter(({ why }) => why === 'cost')
      .map(({ label }) => label),
    ['Sell price'],
  );
  // A new yes does not bring it back, for it is not in what is signed.
  const next = await w.prepare();
  const { terms } = await w.desk.review(w.ana, w.west, next);
  assert.equal(
    (terms as { targets: Record<string, string>[] }).targets[0]!
      .amountsThatGoOut,
    'none',
  );
});

shopTest('the restore number: a changed one closes every door', async (w) => {
  const door = await w.open();
  const proof = await w.issue(w.ben, await w.prepare(w.ben));
  await w.policy(
    'UPDATE platform.contact_realms SET restore_generation=gen_random_uuid() WHERE (tenant_id,environment_id)=($1,$2)',
  );
  assert.equal((await w.door(door)).dark, 'restored');
  assert.equal(await outcomeOf(w.apply(proof)), 'decision target unavailable');
  const again = await w.open(w.ben);
  assert.equal((await w.door(again)).dark, null);
  await w.policy(
    'DELETE FROM platform.contact_realms WHERE (tenant_id,environment_id)=($1,$2)',
  );
  assert.equal((await w.door(again)).dark, 'restored');
  assert.equal(await outcomeOf(w.prepare()), 'outside.noRestoreNumber');
});

shopTest('another company and another tenant are never meant', async (w) => {
  const { pool, connection } = await database;
  const other = await doorWorld(pool, connection);
  try {
    await other.live(design());
    await other.word(true);
    await other.worker();
    const door = await w.open();
    assert.equal((await w.shown(w.ana, w.east))!.door, null);
    assert.equal(await w.close(w.ana, w.east), false);
    // The clerk works in one of the two.
    assert.equal(await w.shown(w.staff, w.east), null);
    // An owner of another tenant names this company.
    assert.equal(await other.close(other.ana, w.west), false);
    assert.equal((await other.shown(other.ana, w.west))!.door, null);
    assert.equal(
      await outcomeOf(other.prepare(other.ana, w.west)),
      'outside.unavailable',
    );
    assert.equal(
      await outcomeOf(w.prepare(w.ana, randomUUID())),
      'outside.unavailable',
    );
    assert.equal(
      await outcomeOf(other.desk.review(other.ana, w.west, door)),
      'decision target unavailable',
    );
    // A door is signed for the company it was written down for.
    const east = await w.prepare(w.ana, w.east);
    assert.equal(
      await outcomeOf(w.desk.review(w.ana, w.west, east)),
      'decision target unavailable',
    );
    // The worker of one tenant writes nothing about another.
    assert.equal(
      await outcomeOf(
        w.verifier.query('SELECT * FROM platform.outside_note_due($1,$2)', [
          other.scope.tenantId,
          other.scope.environmentId,
        ]),
      ),
      'ok',
    );
    await other.live(design());
    const { rows } = await w.verifier.query(
      'SELECT * FROM platform.outside_note_due($1,$2)',
      [other.scope.tenantId, other.scope.environmentId],
    );
    assert.deepEqual(rows, []);
    assert.equal((await w.door(door)).dark, null);
  } finally {
    await other.end();
  }
});

shopTest('the staff application writes no note and no plan', async (w) => {
  const door = await w.open();
  for (const [sql, ...values] of [
    ['SELECT * FROM platform.outside_doors'],
    ['SELECT * FROM platform.outside_notes'],
    ['SELECT * FROM platform.outside_plans'],
    [
      'SELECT platform.outside_note_write($1,$2,2,$3)',
      w.scope.tenantId,
      w.scope.environmentId,
      '{}',
    ],
    ['SELECT north_star_internal.outside_plan($1)', door],
  ] as const)
    assert.match(
      await outcomeOf(w.runtime.query(sql, values as unknown[])),
      /^permission denied/u,
      sql,
    );
  // And the worker only the one that is due.
  const note = (fence: number) =>
    outcomeOf(
      (async () => {
        const client = await w.verifier.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [w.scope.tenantId, w.scope.environmentId],
          );
          await client.query(
            'SELECT platform.outside_note_write($1,$2,$3,$4)',
            [
              w.scope.tenantId,
              w.scope.environmentId,
              fence,
              '{"everyone":{},"customer":{},"costs":{}}',
            ],
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      })(),
    );
  assert.equal(await note(1), 'outside.noteNotDue');
  await w.live(design());
  await w.live(design());
  assert.equal(await note(3), 'outside.noteNotDue');
  assert.equal(await note(2), 'ok');
});

/** The page for everyone gets a button to a second page for everyone, and one to
 * the page for customers. */
const buttons = (change?: (of: Json) => void) =>
  design((of) => {
    const how = 'northstar.app:outside_page.how_it_works';
    (of.outsidePages as Json[]).push({
      schemaVersion: 'v6',
      pageId: how,
      address: 'how-it-works',
      title: 'How it works',
      audience: 'everyone',
      parts: [{ kind: 'words', text: 'Ring us' }],
    });
    (pageOf(of, 'Our machines').parts as Json[]).push(
      { kind: 'page', pageId: how },
      { kind: 'page', pageId: pageOf(of, 'Your account').pageId },
    );
    change?.(of);
  });

shopTest(
  'the words on a button and over the records are signed, and a button waits with its page',
  async (w) => {
    await w.live(buttons());
    await w.worker();
    const { terms } = await w.desk.review(w.ana, w.west, await w.prepare());
    const { pages } = (terms as { targets: Record<string, string>[] })
      .targets[0]!;
    assert.match(pages!, / \/ a button “How it works” \/ /u);
    assert.match(
      pages!,
      /a button “Your account” \(while the pages for customers are open\)/u,
    );
    const door = await w.open();
    const all = ['# Machines for a day', 'How it works', 'What we rent'];
    const but = (gone: string) =>
      ['Ring us', ...all].filter((one) => one !== gone).sort();
    assert.deepEqual(await w.parts(door), ['Ring us', ...all].sort());
    for (const [what, change, out] of [
      [
        'another name of the page a button leads to',
        (of: Json) => {
          pageOf(of, 'How it works').title = 'How we work';
        },
        // The page waits, and what stands on it.
        all.filter((one) => one !== 'How it works').sort(),
      ],
      [
        'another name of the view, which stands over the records',
        (of: Json) => {
          machines(of).title = 'For rent';
        },
        but('What we rent'),
      ],
      [
        'another address of the page a button leads to, and the same words',
        (of: Json) => {
          pageOf(of, 'How it works').address = 'how-we-work';
        },
        all.filter((one) => one !== 'How it works').sort(),
      ],
      ['the design as it was signed', undefined, ['Ring us', ...all].sort()],
    ] as const) {
      await w.live(buttons(change));
      await w.worker();
      assert.deepEqual(await w.parts(door), out, what);
    }
  },
);

shopTest(
  'a button to the pages for the other people goes out only while their door shows that page',
  async (w) => {
    await w.live(buttons());
    await w.worker();
    const door = await w.open();
    const leads = async () => (await w.parts(door)).includes('Your account');
    assert.equal(await leads(), false);
    assert.deepEqual(
      (await w.shown())!
        .door!.leftOut.filter(({ why }) => why === 'otherDoor')
        .map(({ label }) => label),
      ['Your account'],
    );
    // The same page of the other company is not this one.
    await w.open(w.ana, w.east, 'customer');
    assert.equal(await leads(), false);
    const theirs = await w.open(w.ben, w.west, 'customer');
    assert.equal(await leads(), true);
    assert.deepEqual(
      (await w.shown())!.door!.leftOut.filter(({ why }) => why === 'otherDoor'),
      [],
    );
    // Their door is open, and their page waits.
    await w.live(
      buttons((of) => {
        pageOf(of, 'Your account').address = 'your-page';
      }),
    );
    await w.worker();
    assert.equal((await w.door(theirs)).dark, null);
    assert.equal(await leads(), false);
    await w.live(buttons());
    await w.worker();
    assert.equal(await leads(), true);
    assert.equal(await w.close(w.ana, w.west, 'customer'), true);
    assert.equal((await w.door(door)).dark, null);
    assert.equal(await leads(), false);
  },
);

shopTest('a kind of item that nobody named stays in', async (w) => {
  const items = {
    'page x': { kind: 'page', digest: '1' },
    'page x words': { kind: 'words', digest: '2', above: 'page x' },
    'page x film': { kind: 'film', digest: '3', above: 'page x' },
    'page x none': { digest: '4', above: 'page x' },
  };
  const { rows } = await w.admin.query<{ item: string; why: string | null }>(
    "SELECT item, why FROM north_star_internal.outside_sorted($1,'{}',$1,'{}','{}') ORDER BY item",
    [JSON.stringify(items)],
  );
  assert.deepEqual(
    rows.map(({ item, why }) => [item, why]),
    [
      ['page x', null],
      ['page x film', 'later'],
      ['page x none', 'later'],
      ['page x words', null],
    ],
  );
});

shopTest('a yes is for the digests too, not for the words alone', async (w) => {
  const door = await w.prepare();
  const proof = await w.issue(w.ana, door);
  const guard = (does: string) =>
    w.admin.query(
      `ALTER TABLE platform.outside_doors ${does} TRIGGER outside_door_only_ends`,
    );
  await guard('DISABLE');
  try {
    await w.admin.query(
      `UPDATE platform.outside_doors SET signed = jsonb_set(signed, ARRAY[(SELECT min(k) FROM jsonb_object_keys(signed) k), 'digest'], '"another"')
        WHERE door_id=$1`,
      [door],
    );
  } finally {
    await guard('ENABLE');
  }
  assert.equal(await outcomeOf(w.apply(proof)), 'reviewed decision changed');
  assert.equal((await w.door(door)).state, 'prepared');
});

shopTest('a stage that was not signed makes its view wait', async (w) => {
  const door = await w.open(w.ana, w.west, 'customer');
  const more = (of: Json) => {
    const view = (of.outsideViews as Json[]).find(
      ({ title }) => title === 'Your jobs',
    )!;
    const other = outsideTypes(of)
      .find(({ entityId }) => entityId === JOBS)!
      .stages.find(({ id }) => !(view.stateIds as string[]).includes(id))!;
    view.stateIds = [...(view.stateIds as string[]), other.id];
  };
  assert.notDeepEqual(await w.out(door), []);
  await w.live(design(more));
  await w.worker();
  assert.deepEqual(await w.out(door), []);
  assert.equal((await w.door(door)).dark, null);
});

shopTest(
  'a company is archived: closed with that commit, and it stays so',
  async (w) => {
    const door = await w.open();
    const theirs = await w.open(w.ben, w.east);
    await w.archiveCompany(w.west);
    const now = await w.door(door);
    assert.deepEqual(
      [now.state, now.reason, now.dark, now.shown],
      ['suspended', 'archived', 'closed', null],
    );
    assert.equal((await w.door(theirs)).dark, null);
    assert.equal(await outcomeOf(w.prepare()), 'outside.unavailable');
    // It comes back, and nothing opens by itself.
    await w.archiveCompany(w.west, false);
    assert.equal((await w.door(door)).state, 'suspended');
    assert.equal((await w.shown())!.door!.stopReason, 'archived');
    assert.equal((await w.door(await w.open(w.ben))).dark, null);
  },
);

shopTest(
  'an archived company is asked for again, also when no trigger wrote it down',
  async (w) => {
    const door = await w.open();
    const proof = await w.issue(w.ben, await w.prepare(w.ben));
    for (const gone of [
      () => w.companyRow(w.west, true),
      () => w.companyRow(w.west, false, 'archived'),
    ]) {
      await gone();
      const now = await w.door(door);
      assert.deepEqual([now.state, now.dark], ['live', 'archived']);
      assert.equal(await w.goesOut(door), null);
      assert.equal(
        await outcomeOf(w.apply(proof)),
        'decision target unavailable',
      );
    }
    await w.companyRow(w.west, false);
    assert.equal((await w.door(door)).dark, null);
  },
);

shopTest(
  'an archived company closes its doors in the order in which others take them',
  async (w) => {
    const doors = [
      await w.open(),
      await w.open(w.ana, w.west, 'customer'),
    ].sort();
    const other = await w.admin.connect();
    let archiving: Promise<string> | undefined;
    try {
      await other.query('BEGIN');
      await other.query("SET LOCAL lock_timeout='800ms'");
      const take = (id: string) =>
        outcomeOf(
          other.query(
            'SELECT FROM platform.outside_doors WHERE door_id=$1 FOR UPDATE',
            [id],
          ),
        );
      assert.equal(await take(doors[0]!), 'ok');
      archiving = outcomeOf(w.archiveCompany(w.west));
      await untilItWaits(anyoneWaits(w.admin), archiving);
      assert.equal(await take(doors[1]!), 'ok', 'it held the later door');
    } finally {
      await other.query('ROLLBACK');
      other.release();
      await archiving;
    }
    assert.equal(await archiving, 'ok');
    for (const id of doors)
      assert.equal((await w.door(id)).reason, 'archived', id);
  },
);

shopTest(
  'a company archived while a yes is being applied stays closed when it comes back',
  async (w) => {
    const door = await w.prepare();
    const proof = await w.issue(w.ana, door);
    let applied!: () => void;
    const isApplied = new Promise<void>((resolve) => (applied = resolve));
    let commit!: () => void;
    const mayCommit = new Promise<void>((resolve) => (commit = resolve));
    const context = await personContext(
      w.scope,
      SYSTEM_EXECUTION_PRINCIPAL.principalId,
    );
    // The yes as the worker applies it, held just before its commit.
    const yes = withActivationVerifierTransaction(
      w.verifier,
      context,
      async (client) => {
        await client.query(
          'SELECT platform.staff_apply_decision($1,$2,$3,$4,$5,$6)',
          [
            w.scope.tenantId,
            w.scope.environmentId,
            w.west,
            'openOutside',
            proof,
            context.requestId,
          ],
        );
        applied();
        await mayCommit;
      },
    );
    await Promise.race([isApplied, yes]);
    let ended = false;
    const archiving = w.archiveCompany(w.west).finally(() => {
      ended = true;
    });
    const waits = anyoneWaits(w.admin);
    while (!ended && !(await waits())) await pause(25);
    commit();
    await yes;
    await archiving;
    await w.archiveCompany(w.west, false);
    const now = await w.door(door);
    assert.deepEqual(
      [now.state, now.reason, now.dark],
      ['suspended', 'archived', 'closed'],
    );
  },
);

shopTest(
  'closing and a yes that is being applied do not stop each other',
  async (w) => {
    const door = await w.open();
    const waiting = await w.prepare(w.ben);
    const applying = await w.admin.connect();
    let closing: Promise<string> | undefined;
    try {
      // The rows in the order in which a yes takes them.
      await applying.query('BEGIN');
      await applying.query("SET LOCAL lock_timeout='800ms'");
      const take = (id: string) =>
        outcomeOf(
          applying.query(
            'SELECT FROM platform.outside_doors WHERE door_id=$1 FOR UPDATE',
            [id],
          ),
        );
      assert.equal(await take(waiting), 'ok');
      closing = outcomeOf(w.close(w.ben));
      for (let tries = 0; ; tries += 1) {
        const { rowCount } = await w.admin.query(
          "SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%outside_door_close%' AND pid<>pg_backend_pid()",
        );
        if (rowCount) break;
        assert.ok(tries < 100, 'the press never came to the row that is held');
        await pause(50);
      }
      assert.equal(await take(door), 'ok', 'the press held the open door');
    } finally {
      await applying.query('ROLLBACK');
      applying.release();
    }
    assert.equal(await closing, 'ok');
    assert.deepEqual(
      [(await w.door(door)).state, (await w.door(waiting)).state],
      ['ended', 'ended'],
    );
  },
);

shopTest('the right to sign is asked of the person who signs', async (w) => {
  const may = async (who: typeof w.ana) =>
    (
      await w.admin.query<{ may: boolean }>(
        "SELECT north_star_internal.outside_decision_authority($1,$2,$3,$4,'openOutside','open','{}') AS may",
        [w.scope.tenantId, w.scope.environmentId, who.principalId, w.west],
      )
    ).rows[0]!.may;
  assert.deepEqual([await may(w.ana), await may(w.staff)], [true, false]);
});

shopTest(
  'whose account holds a site open is told of its own tenant',
  async (w) => {
    await w.open();
    const { connection } = await database;
    const identity = new pg.Pool({
      ...connection,
      user: 'north_star_identity',
    });
    const client = await identity.connect();
    const ask = async (tenant: string) => {
      await client.query('BEGIN');
      try {
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [tenant, w.scope.environmentId],
        );
        return (
          await client.query(
            'SELECT * FROM platform.outside_door_holders($1,$2)',
            [w.scope.tenantId, w.scope.environmentId],
          )
        ).rowCount;
      } finally {
        await client.query('ROLLBACK');
      }
    };
    try {
      assert.equal(await ask(w.scope.tenantId), 1);
      assert.equal(await ask(randomUUID()), 0);
    } finally {
      client.release();
      await identity.end();
    }
  },
);

// The functions `outside_source_*`, `outside_put` and the like are those of the
// lists read from another system (0433): the same first word, another thing.
test('each login may run its own few functions of the door, and touch no table', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{ may: string }>(
    `SELECT r.rolname || ' ' || p.proname AS may FROM pg_proc p CROSS JOIN pg_roles r
      WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace) AND p.proname LIKE 'outside\\_%'
        AND NOT r.rolsuper AND r.rolname !~ '^pg_' AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
     UNION ALL
     SELECT r.rolname || ' ' || c.relname || ' ' || x.may FROM pg_class c CROSS JOIN pg_roles r
       CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) x(may)
      WHERE c.relnamespace='platform'::regnamespace AND c.relkind='r' AND c.relname LIKE 'outside\\_%'
        AND NOT r.rolsuper AND r.rolname !~ '^pg_' AND has_table_privilege(r.oid, c.oid, x.may)
     ORDER BY 1`,
  );
  assert.deepEqual(
    rows.map(({ may }) => may),
    [
      'north_star_activation_verifier outside_note_due',
      'north_star_activation_verifier outside_note_write',
      // BANK-LINK-1: rows that come from a connection, in and out by its own few
      // names. The two projection writers hold what the module's login holds (0027).
      'north_star_fulfillment_projection_writer outside_source_feeds',
      'north_star_fulfillment_projection_writer outside_source_rows',
      'north_star_identity outside_door_counted',
      'north_star_identity outside_door_holders',
      'north_star_identity outside_door_offered',
      'north_star_module_runtime outside_source_feeds',
      'north_star_module_runtime outside_source_rows',
      'north_star_outside_reader outside_read',
      'north_star_outside_reader outside_which',
      'north_star_receipt_projection_writer outside_source_feeds',
      'north_star_receipt_projection_writer outside_source_rows',
      'north_star_rows_worker outside_answer',
      'north_star_rows_worker outside_begin',
      'north_star_rows_worker outside_due',
      'north_star_runtime outside_ask_now',
      'north_star_runtime outside_door_close',
      'north_star_runtime outside_door_counts',
      'north_star_runtime outside_door_prepare',
      'north_star_runtime outside_door_shown',
      'north_star_runtime outside_end',
      'north_star_runtime outside_key',
      'north_star_runtime outside_key_gone',
      'north_star_runtime outside_picture_preview',
      'north_star_runtime outside_put',
      'north_star_runtime outside_review',
      'north_star_visitor outside_page',
      'north_star_visitor outside_picture',
      'north_star_visitor outside_record',
      'north_star_visitor outside_records',
      'north_star_visitor outside_site',
      // Its owner may end that login's sessions, so it has that login's rights.
      'north_star_visitor_sessions outside_page',
      'north_star_visitor_sessions outside_picture',
      'north_star_visitor_sessions outside_record',
      'north_star_visitor_sessions outside_records',
      'north_star_visitor_sessions outside_sessions_end',
      'north_star_visitor_sessions outside_site',
      'north_star_workflow_worker outside_guests_empty',
      'north_star_workflow_worker outside_picture_due',
      'north_star_workflow_worker outside_picture_gone',
      'north_star_workflow_worker outside_picture_keep',
      'north_star_workflow_worker outside_sessions_end',
    ],
  );
  const { rows: functions } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'outside\\_%'",
  );
  assert.ok(functions[0]!.n > 20, 'the names are not matched any more');
});

shopTest('the doors as a list say what the preview says', async (w) => {
  const rows = async (who = w.ana, company = w.west) =>
    (
      await doorRows((audience) => w.shown(who, company, audience) as never)
    ).map(({ values }) => [
      values[DOORS.people],
      values[DOORS.state],
      values[DOORS.why],
      values[DOORS.since] !== null,
    ]);
  const never = [
    [DOOR_PEOPLE.everyone, DOOR_STATES.never, null, false],
    [DOOR_PEOPLE.customer, DOOR_STATES.never, null, false],
  ];
  assert.deepEqual(await rows(), never);
  await w.open();
  const [, customers] = never;
  assert.deepEqual(await rows(), [
    [DOOR_PEOPLE.everyone, DOOR_STATES.open, null, true],
    customers,
  ]);
  // The other company has a door of its own, and who works only in the first
  // one is told nothing of it.
  assert.deepEqual(await rows(w.ana, w.east), never);
  assert.deepEqual(await rows(w.staff, w.east), []);
  // A design that nobody checked yet darkens it for a minute.
  await w.live(design());
  assert.deepEqual((await rows())[0]!.slice(0, 3), [
    DOOR_PEOPLE.everyone,
    DOOR_STATES.dark,
    'The design that is live now is being checked',
  ]);
  await w.close();
  assert.deepEqual((await rows())[0]!.slice(0, 3), [
    DOOR_PEOPLE.everyone,
    DOOR_STATES.closed,
    'An owner closed them',
  ]);
});
