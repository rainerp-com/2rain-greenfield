// postgres-suite: postgres-917 (estimate 60 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('a live change follows the standing members and asks what the author holds together', async () => {
  await withEphemeralPostgres('live-rights', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const original = randomUUID();
      const later = randomUUID();
      const follow = randomUUID();
      const replaced = randomUUID();
      const closed = { kind: 'addField', field: { label: 'Catch' } };
      const open = {
        kind: 'declareRoleReads',
        entity: 'glider',
        hidden: ['span'],
      };
      const changed = { ...open, hidden: ['trim'] };
      const other = { kind: 'saveListView', label: 'Keep these' };
      const order = [
        {
          patch: original,
          change: { kind: 'changeSet', patches: [closed, open] },
        },
        { patch: later, change: other },
      ];
      const end = (of: string, extra: object = {}) => ({
        kind: 'declareLiveChange',
        of,
        difference: { packed: 'YQ==' },
        ...extra,
      });
      const forms = async (
        change: object,
        chain: object[] = order,
        answers: object[] = [],
      ) =>
        (
          await client.query<{ forms: object[] | null }>(
            "SELECT north_star_internal.staff_live_forms($1,gen_random_uuid(),$2)->'examined' AS forms",
            [{ chain, answers }, change],
          )
        ).rows[0]!.forms;
      const same = (got: object[] | null, want: object[], why: string) =>
        assert.deepEqual(got && new Set(got), new Set(want), why);
      same(
        await forms(end(original)),
        [closed, open],
        'a whole set lost a member',
      );
      const applied = async (change: object) =>
        (
          await client.query<{ parts: object[] }>(
            "SELECT north_star_internal.staff_live_forms($1,gen_random_uuid(),$2)->'applied' AS parts",
            [{ chain: order, answers: [] }, change],
          )
        ).rows[0]!.parts;
      assert.deepEqual(await applied(end(original)), []);
      const less = { kind: open.kind, entity: open.entity };
      assert.deepEqual(
        await applied(end(original, { member: 1, instead: less })),
        [less],
      );
      same(
        await forms(end(original, { member: 1 })),
        [open],
        'a named member was not zero based',
      );
      assert.equal(await forms(end(original, { member: 2 })), null);
      assert.equal(await forms(end(randomUUID())), null);
      assert.equal(
        await forms(end(original, { member: 1, instead: other })),
        null,
      );
      assert.equal(await forms(end(original, { instead: changed })), null);
      const edited = [
        ...order,
        {
          patch: replaced,
          change: end(original, { member: 1, instead: changed }),
        },
      ];
      const undo = end(original, {
        member: 1,
        with: [{ of: later, member: 0 }],
      });
      same(
        await forms(undo, edited),
        [changed, other],
        'the earlier form or a dependency escaped admission',
      );
      const older = {
        patchId: original,
        member: 1,
        changes: 2,
        answer: { do: 'change', to: { ...open, hidden: ['lace'] } },
      };
      same(
        await forms(end(replaced), edited, [older]),
        [changed, older.answer.to],
        'undo lost the earlier upgrade answer',
      );
      const reversed = [...edited, { patch: follow, change: undo }];
      same(
        await forms(end(follow), reversed),
        [changed, other],
        'an ending did not restore its dependency',
      );
      const again = randomUUID();
      same(
        await forms(end(again), [
          ...reversed,
          { patch: again, change: end(follow) },
        ]),
        [changed, other],
        'an ended ending was counted twice',
      );
      const final = { ...open, hidden: ['colour'] };
      const after = {
        ...older,
        changes: 3,
        answer: { do: 'change', to: final },
        earlier: [{ changes: 2, to: older.answer.to }],
      };
      same(
        await forms(end(original, { member: 1 }), edited, [after]),
        [final],
        'an older ending overrode the later upgrade',
      );
      const left = {
        ...older,
        answer: { do: 'leaveOut', with: [{ patchId: later, member: 0 }] },
      };
      assert.equal(
        await forms(end(later), order, [left]),
        null,
        'a dependent omitted by an upgrade was restored',
      );
      const finish = { kind: 'endPostingRule', at: 'glider' };
      same(
        await forms(
          end(original, { member: 0, leaves: [{ member: 0, change: finish }] }),
        ),
        [closed, finish],
        'a finishing change escaped its own gate',
      );
      const sibling = { ...other, label: 'Keep a few' };
      same(
        await forms(
          end(original, {
            member: 1,
            with: [{ of: later, member: 0, instead: sibling }],
          }),
        ),
        [open, other, sibling],
        'a dependency in another form escaped its own gate',
      );

      // Build a small independent set of memberships in an isolated transaction.
      // No opening, release or real account is required to ask these predicates.
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      const scope = [randomUUID(), randomUUID()];
      const author = randomUUID();
      const one = randomUUID(),
        two = randomUUID();
      const seat = randomUUID();
      const role = async (
        key: string,
        company: string | null,
        roleId: string = randomUUID(),
      ) => {
        await client.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
          [...scope, roleId, key],
        );
        await client.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
          [...scope, author, roleId, company],
        );
        return roleId;
      };
      await client.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
      VALUES ($1,$2,$3,sha256('member'::bytea),'Test member','Test contact','active')`,
        [...scope, author],
      );
      const east = await role('east', one),
        west = await role('west', two);
      const add = async (id: string, permission: string, resource: string) => {
        await client.query(
          'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
          [...scope, id, permission, resource],
        );
      };
      const thing = 'test.gliders:entity.frame';
      const read = 'test.gliders:permission.look';
      const act = 'test.gliders:permission.fold';
      const view = (extra: object = {}) => ({
        entities: [{ entityId: thing, lifecycle: 'active' }],
        permissions: [
          {
            permissionId: read,
            lifecycle: 'active',
            action: 'read',
            resource: { targetId: thing },
          },
          {
            permissionId: act,
            lifecycle: 'active',
            action: 'write',
            resource: { targetId: thing },
          },
        ],
        operations: [
          {
            operationId: 'fold',
            lifecycle: 'active',
            permission: { targetId: act },
          },
        ],
        ...extra,
      });
      const needs = async (prior: object, later: object, who = author) =>
        (
          await client.query<{ code: string | null }>(
            'SELECT north_star_internal.staff_live_needs($1,$2,$3,$4,$5) AS code',
            [...scope, who, prior, later],
          )
        ).rows[0]!.code;
      const owner = 'OWNER_SEAT_REQUIRED',
        missing = 'RIGHT_COMES_BACK';
      const roleKey = 'maker';
      const named = view({
        permissions: view().permissions.map((p) => ({
          ...p,
          byNameOnly: true,
        })),
      });
      const narrow = view({
        operationRoleNarrowings: [{ roleKey, operationId: 'fold' }],
      });
      const grant = (permissions: string[] | 'all', more: object = {}) =>
        view({
          staffRoles: [
            {
              roleKey,
              applicationPermissions: permissions,
              manageStaff: false,
              ...more,
            },
          ],
        });
      // A second save of a role can cover up the earlier tick. Its position
      // in the chain is unchanged when the second save ends. Check the result
      // separately from what the author holds, even with ordinary roles open.
      const admits = async (prior: object, later: object) =>
        (
          await client.query<{ ok: boolean }>(
            "SELECT north_star_internal.staff_live_returns($1,$2,'visualBuilder',$3,$4) AS ok",
            [...scope, prior, later],
          )
        ).rows[0]!.ok;
      const allow = async (...parts: string[]) =>
        client.query(
          `INSERT INTO north_star_internal.staff_change_admissions
            (tenant_id,environment_id,change_kind,opened,ruling)
            SELECT $1,$2,name,true,'Isolated test of returning forms' FROM unnest($3::text[]) name`,
          [...scope, parts],
        );
      const desk = grant([read]);
      const close = grant([read], { choices: ['closeMonth'] });
      assert.equal(await admits(view(), desk), true);
      assert.equal(await admits(close, close), true);
      assert.equal(await admits(close, desk), true);
      await allow('roleChoices');
      assert.equal(
        await admits(desk, close),
        false,
        'a superseded tick came back while its own admission was closed',
      );
      await allow('roleMonthClose');
      assert.equal(await admits(desk, close), true);
      const popup = (kind: string) =>
        view({
          surfaces: [
            {
              surfaceId: 'one',
              popupActions: [{ actionId: 'a', target: { kind } }],
            },
          ],
        });
      const template = (activeRevisionId: string) =>
        view({
          documentTemplatePointers: [
            { templateId: 'letter', activeRevisionId },
          ],
          documentTemplateRevisions: [
            {
              templateId: 'letter',
              revisionId: 'a',
              layout: { kind: 'linkedTable' },
            },
            { templateId: 'letter', revisionId: 'b', layout: { kind: 'text' } },
          ],
        });
      await allow(
        'addPopupActionRevision',
        'addDocumentTemplateRevision',
        'addReportRevision',
        'addMeasureRevision',
        'declareRoleReads',
        'declareMatching',
        'declareRowRule',
        'declareStartingValue',
        'declareRecordCodes',
        'declareNumbering',
        'declareFollower',
        'declareFirstPage',
        'declareFileImport',
        'addWorkPlan',
      );
      const page = { entityId: thing, id: 'list' };
      const ordinary = view({ fileImports: [page] });
      const withStep = view({
        fileImports: [{ ...page, step: { operationId: 'post' } }],
      });
      assert.equal(await admits(view(), ordinary), true);
      assert.equal(await admits(withStep, withStep), true);
      assert.equal(await admits(withStep, view()), true);
      assert.equal(
        await admits(view(), withStep),
        false,
        'a file page restored a closed operation after its removal ended',
      );
      assert.equal(await admits(ordinary, withStep), false);
      const plan = (source: object, lifecycle = 'active') =>
        view({
          surfaces: [
            {
              surfaceId: 'schedule',
              lifecycle,
              calendarResourceRows: {
                body: { sources: [{ kind: 'plannedWork', ...source }] },
              },
            },
          ],
        });
      const passing = { passing: { hoursFieldId: 'wait' } };
      assert.equal(await admits(view(), plan({})), true);
      assert.equal(await admits(plan(passing), plan(passing)), true);
      assert.equal(await admits(view(), plan(passing, 'retired')), true);
      assert.equal(
        await admits(plan({}), plan(passing)),
        false,
        'a superseded work plan brought back closed waiting hours',
      );
      assert.equal(
        await admits(plan({}), plan({ also: [{ stands: { how: 'only' } }] })),
        false,
      );
      assert.equal(await admits(view(), popup('update')), true);
      assert.equal(await admits(template('a'), template('b')), true);
      assert.equal(
        await admits(template('b'), template('a')),
        false,
        'an inactive template returned through the pointer without its check',
      );
      for (const [kind, design] of [
        ['button', popup('tickedRows')],
        [
          'report',
          view({ surfaces: [{ report: { body: { kind: 'chart' } } }] }),
        ],
        [
          'measure',
          view({ surfaces: [{ measure: { body: { raised: true } } }] }),
        ],
        [
          'tree',
          view({ roleReads: [{ roleKey, entityId: thing, ownTreeId: 'elm' }] }),
        ],
        [
          'bank match',
          view({ amountMatching: [{ account: null, itself: {} }] }),
        ],
        ['row rule', view({ rowRules: [{ ruleId: 'one', alone: true }] })],
        [
          'guess',
          view({
            resolvedValues: [{ fieldId: 'one', remembers: { guess: true } }],
          }),
        ],
        ['camera', view({ recordCodes: [{ entityId: thing, camera: true }] })],
        [
          'numbering',
          view({
            fields: [{ fieldId: 'id', numbering: { onMoves: ['send'] } }],
          }),
        ],
        [
          'follower',
          view({
            recordFollowers: [{ operationId: 'one', date: { stopOf: 'work' } }],
          }),
        ],
        [
          'page question',
          view({
            ownPages: [
              { pageId: 'one', parts: [{ kind: 'try', question: 'held' }] },
            ],
          }),
        ],
      ] as const) {
        assert.equal(
          await admits(view(), design),
          false,
          `a closed ${kind} came back`,
        );
        assert.equal(
          await admits(design, design),
          true,
          `an unchanged ${kind} interfered`,
        );
      }
      await add(east, read, thing);
      const former = view({
        operations: [
          { ...view().operations[0], permission: { targetId: read } },
        ],
      });
      assert.equal(
        await needs(former, view()),
        missing,
        'what an action now requires was ignored',
      );
      const fold = {
        ...view().operations[0],
        effect: { kind: 'updateRecordEffect', entity: { targetId: thing } },
      };
      assert.equal(
        await needs(view({ operations: [] }), view({ operations: [fold] })),
        missing,
        'a restored operation came back without its right',
      );
      assert.equal(
        await needs(
          view({ permissions: view().permissions.slice(0, 1) }),
          view(),
        ),
        missing,
        'a restored right on an existing type passed',
      );
      assert.equal(
        await needs(narrow, view()),
        missing,
        'a returned action lost its permission',
      );
      assert.equal(
        await needs(
          narrow,
          view({ operations: [{ operationId: 'fold', lifecycle: 'active' }] }),
        ),
        missing,
        'an unknown action permission went through',
      );
      assert.equal(await needs(narrow, view({ operations: [] })), null);
      assert.equal(await needs(grant([read]), grant([read, act])), missing);
      await add(west, act, thing);
      assert.equal(await needs(narrow, view()), null);
      assert.equal(
        await needs(named, view()),
        missing,
        'rights from different companies were put together',
      );
      assert.equal(
        await needs(grant([read]), grant([read, act])),
        missing,
        'a widened role escaped its full selection',
      );
      await add(east, act, thing);
      assert.equal(await needs(grant([read]), grant([read, act])), null);
      assert.equal(await needs(named, view()), null);
      assert.equal(await needs(view(), grant('all')), owner);
      assert.equal(
        await needs(view(), grant([read], { choices: ['app'] })),
        owner,
      );
      assert.equal(
        await needs(view(), view({ outsideForms: [{ formId: 'carry' }] })),
        owner,
        'an outside form opened without the owner',
      );
      assert.equal(
        await needs(
          view(),
          view({
            documentCategories: [
              { categoryId: 'note', visibility: 'internal' },
            ],
          }),
        ),
        null,
      );
      assert.equal(
        await needs(
          view(),
          view({
            documentCategories: [
              { categoryId: 'note', visibility: 'customer' },
            ],
          }),
        ),
        owner,
      );
      const save = {
        ...fold,
        readBack: { targetId: 'get' },
        effect: {
          kind: 'updateRecordEffect',
          entity: { targetId: 'test.gliders:entity.custom_frame' },
        },
      };
      assert.equal(
        await needs(view(), {
          ...grant([act]),
          operations: [save],
          queries: [{ queryId: 'get', permission: { targetId: read } }],
        }),
        missing,
        'a restored role could save without its read',
      );
      assert.equal(
        await needs(grant([read]), grant([read], { manageStaff: true })),
        owner,
      );
      const masked = (changes: object) =>
        view({ roleReads: [{ roleKey, entityId: thing, ...changes }] });
      const hidden = masked({ hiddenFieldIds: ['weight'] });
      assert.equal(
        await needs(hidden, view()),
        owner,
        'a hidden box was returned without the owner',
      );
      assert.equal(
        await needs(view(), masked({ shownFieldIds: ['value'] })),
        owner,
      );
      assert.equal(
        await needs(masked({ ownTreeId: 'oak' }), masked({ ownTreeId: 'ash' })),
        owner,
      );
      assert.equal(
        await needs(masked({ ownRelationId: 'crew' }), view()),
        owner,
      );
      assert.equal(await needs(view(), hidden), null);
      const edit = {
        ...view().operations[0],
        changeApproval: { whileIn: [{ targetId: 'packing' }] },
      };
      assert.equal(await needs(view({ operations: [edit] }), view()), owner);
      const ask = (approval?: object) =>
        view({
          operations: [
            {
              operationId: 'pack',
              lifecycle: 'active',
              effect: {
                kind: 'transitionStateEffect',
                transition: { targetId: 'ready' },
              },
            },
          ],
          stateMachines: [
            {
              entity: { targetId: thing },
              transitions: [{ transitionId: 'ready', approval }],
            },
          ],
        });
      assert.equal(await admits(ask(), ask({ decider: 'yes' })), true);
      assert.equal(
        await admits(ask(), ask({ steps: [1] })),
        false,
        'a superseded approval came back with its steps still closed',
      );
      assert.equal(await admits(view(), view({ operations: [edit] })), false);
      await allow('approvalAmount');
      assert.equal(await admits(ask(), ask({ steps: [1] })), true);
      assert.equal(await admits(ask(), ask({ argumentFields: ['a'] })), false);
      assert.equal(
        await needs(ask({ steps: [1] }), ask({ steps: [2] })),
        owner,
        'a move lost its approver without the owner',
      );
      assert.equal(
        await needs(
          ask({ steps: [1], argumentFields: ['a'] }),
          ask({ steps: [1], argumentFields: ['b'] }),
        ),
        null,
      );
      assert.equal(
        await needs(
          view({
            operations: [
              {
                ...fold,
                effect: { ...fold.effect, approval: { who: 'lead' } },
              },
            ],
          }),
          view(),
        ),
        owner,
        'an approval held by the effect was missed',
      );
      assert.equal(await needs(ask({ steps: [1] }), view()), null);
      // An ending can make an existing calculated field writable on every
      // record, even though the create and update operations have not changed.
      await client.query('SAVEPOINT value_rights');
      {
        const fieldId = 'test.gliders:field.span';
        const field = {
          fieldId,
          entity: { targetId: thing },
          lifecycle: 'active',
        };
        const formula = { entityId: thing, fieldId, keepsSaved: true };
        const make = 'test.gliders:permission.make';
        const edit = 'test.gliders:permission.edit';
        const other = 'test.gliders:permission.second_edit';
        const writer = (permission: string, kind: string) => ({
          operationId: permission.replace('permission.', 'operation.'),
          lifecycle: 'active',
          permission: { targetId: permission },
          effect: { kind, entity: { targetId: thing } },
        });
        const create = writer(make, 'createRecordEffect');
        const update = writer(edit, 'updateRecordEffect');
        const another = writer(other, 'updateRecordEffect');
        const permissions = [make, edit, other].map((permissionId) => ({
          permissionId,
          resource: { targetId: thing },
          lifecycle: 'active',
          action: permissionId === make ? 'create' : 'update',
        }));
        const plain = {
          ...view(),
          fields: [field],
          permissions,
          operations: [create, update],
        };
        const computed = { ...plain, derivedDecimals: [formula] };
        const ending = (extra: object = {}) =>
          needs({ ...computed, ...extra }, { ...plain, ...extra });
        assert.equal(await needs(computed, computed), null);
        assert.equal(await needs(plain, computed), null);
        assert.equal(await needs(computed, { ...plain, fields: [] }), null);
        assert.equal(
          await needs(computed, {
            ...plain,
            fields: [{ ...field, lifecycle: 'retired' }],
          }),
          null,
        );
        assert.equal(await needs(computed, { ...plain, entities: [] }), null);
        assert.equal(
          await ending(),
          owner,
          'a calculation ended without the owner seat',
        );
        await role('staff-owner', null, seat);
        assert.equal(
          await ending(),
          missing,
          'the owner returned a writable field without its grants',
        );
        await add(east, make, thing);
        await add(east, edit, thing);
        await add(
          east,
          'northstar.runtime:permission.shared_names_read',
          'northstar.runtime:scope.shared-names',
        );
        assert.equal(
          await ending(),
          missing,
          'shared names turned company rights into global writes',
        );
        await add(seat, edit, thing);
        assert.equal(
          await ending(),
          missing,
          'a company create right was accepted for all companies',
        );
        await add(seat, make, thing);
        assert.equal(
          await ending(),
          null,
          'the owner holds both global rights',
        );
        const previous = 'test.gliders:entity.engine';
        const entities = [
          ...plain.entities,
          { entityId: previous, lifecycle: 'active' },
        ];
        assert.equal(
          await needs(
            {
              ...computed,
              entities,
              fields: [{ ...field, entity: { targetId: previous } }],
              derivedDecimals: [{ ...formula, entityId: previous }],
            },
            { ...plain, entities },
          ),
          missing,
          'a field moved to another record type when its calculation ended',
        );
        assert.equal(
          await ending({ operations: [create] }),
          missing,
          'a missing update action was ignored',
        );
        assert.equal(
          await ending({
            operations: [update, { ...create, lifecycle: 'retired' }],
          }),
          missing,
          'a retired create action counted',
        );
        assert.equal(
          await ending({
            permissions: permissions.map((p) =>
              p.permissionId === make ? { ...p, lifecycle: 'retired' } : p,
            ),
          }),
          missing,
          'a retired permission counted',
        );
        assert.equal(
          await ending({
            permissions: permissions.map((p) =>
              p.permissionId === edit
                ? { ...p, resource: { targetId: 'test.gliders:entity.engine' } }
                : p,
            ),
          }),
          missing,
          'a writer on the wrong resource counted',
        );
        assert.equal(
          await ending({ operations: [create, update, another] }),
          missing,
          'a second update action escaped the grants check',
        );
        const withOther = {
          ...plain,
          operations: [
            create,
            update,
            { ...another, effect: { kind: 'transitionStateEffect' } },
          ],
        };
        const mixed = () =>
          needs(
            {
              ...withOther,
              derivedDecimals: [formula],
              operationRoleNarrowings: [
                { roleKey, operationId: another.operationId },
              ],
            },
            withOther,
          );
        assert.equal(
          await mixed(),
          missing,
          'the writer rights erased a second need in the same change',
        );
        await add(seat, other, thing);
        assert.equal(await mixed(), null);
        assert.equal(
          await ending({ operations: [create, update, another] }),
          null,
        );
        await client.query(
          'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE role_id=$1 AND permission_id=$2',
          [seat, edit],
        );
        assert.equal(
          await ending(),
          missing,
          'a revoked global write still counted',
        );
        assert.equal(
          await mixed(),
          missing,
          'a second change excused the missing global write',
        );
      }
      await client.query('ROLLBACK TO SAVEPOINT value_rights');
      await role('staff-owner', null, seat);
      assert.equal(await needs(ask({ steps: [1] }), ask()), null);
      assert.equal(await needs(hidden, view()), null);
      assert.equal(
        await needs(hidden, view({ permissions: [] })),
        missing,
        'an unmapped read went through',
      );
      const tick = grant([read], { choices: ['holdStock'] });
      const mark = 'northstar.roles:permission.holds_stock',
        resource = 'northstar.roles:scope.holds_stock';
      assert.equal(
        await needs(grant([read]), tick),
        missing,
        'the owner lent a tick they did not hold',
      );
      await add(west, mark, resource);
      assert.equal(
        await needs(grant([read]), tick),
        missing,
        'a second company supplied a tick',
      );
      await add(east, mark, thing);
      assert.equal(
        await needs(grant([read]), tick),
        missing,
        'the right name on another resource supplied a tick',
      );
      await add(seat, mark, resource);
      assert.equal(await needs(grant([read]), tick), null);
      const shared = grant([read], { sharedNames: true });
      assert.equal(await needs(grant([read]), shared), missing);
      await add(
        east,
        'northstar.runtime:permission.shared_names_read',
        'northstar.runtime:scope.shared-names',
      );
      assert.equal(await needs(grant([read]), shared), null);
      assert.equal(await needs(view(), grant('all')), null);
      await client.query(
        'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE role_id=$1',
        [east],
      );
      assert.equal(
        await needs(hidden, view()),
        missing,
        'the owner no longer holds a read',
      );
      assert.equal(
        await needs(view(), grant('all')),
        missing,
        'a full role included an unheld permission',
      );
      assert.equal(await needs(view(), grant([read])), missing);

      // A surviving version of a role can name the current permission
      // while its resource is the one the older design named.
      const earlier = await role('earlier', one);
      await add(earlier, read, 'test.gliders:entity.wing');
      assert.equal(
        await needs(hidden, view()),
        missing,
        'a read on another resource lifted a mask',
      );
      assert.equal(await needs(view(), grant([read])), missing);
      const current = await role('current', one);
      await add(current, read, thing);
      await add(current, act, thing);
      assert.equal(await needs(hidden, view()), null);
      assert.equal(await needs(view(), grant([read])), null);
      const withoutResource = {
        ...grant([read]),
        permissions: [
          { permissionId: read, lifecycle: 'active', action: 'read' },
        ],
      };
      assert.equal(
        await needs(view(), withoutResource),
        missing,
        'a missing resource was treated as any resource',
      );

      // The catalogue gives an Overbook permission only by name, even
      // when the role holds every generally available permission.
      const extra = 'test.gliders:permission.overbook';
      const overbooking = {
        permissions: [
          ...view().permissions,
          { ...view().permissions[1], permissionId: extra },
        ],
        operations: [
          ...view().operations,
          {
            operationId: 'overbook',
            lifecycle: 'active',
            permission: { targetId: extra },
            booking: { overbook: true },
          },
        ],
      };
      const withPlan = view(overbooking);
      assert.equal(
        await needs(withPlan, { ...grant('all'), ...overbooking }),
        null,
        'a full role was asked for a separately named booking right',
      );
      assert.equal(
        await needs(withPlan, { ...grant([read, extra]), ...overbooking }),
        missing,
        'a role naming a booking right was given it without a grant',
      );
      const fullPlan = { ...grant('all'), ...overbooking };
      const namedPlan = { ...grant([read, extra]), ...overbooking };
      assert.equal(
        await needs(fullPlan, namedPlan),
        missing,
        'changing all to a list silently gave a named booking right',
      );
      const sameRight = {
        permissions: overbooking.permissions,
        operations: view().operations,
      };
      const marked = {
        ...sameRight,
        permissions: sameRight.permissions.map((p) =>
          p.permissionId === extra ? { ...p, byNameOnly: true } : p,
        ),
      };
      assert.equal(
        await needs({ ...fullPlan, ...marked }, { ...namedPlan, ...marked }),
        missing,
        'changing all to a list silently gave a right held only by name',
      );
      // Keeping an ordinary right on the shorter list gives nobody more.
      const general = { ...fullPlan, ...sameRight };
      assert.equal(await needs(general, { ...namedPlan, ...sameRight }), null);
      const retired = {
        ...fullPlan,
        operations: fullPlan.operations.map((op) =>
          op.operationId === 'overbook' ? { ...op, lifecycle: 'retired' } : op,
        ),
      };
      assert.equal(await needs(fullPlan, retired), null);
      assert.equal(
        await needs(retired, general),
        missing,
        'losing the last separate booking choice made a right general',
      );
      const tail = 'test.gliders:entity.tail';
      const moved = view({
        permissions: view().permissions.map((p) =>
          p.permissionId === act ? { ...p, resource: { targetId: tail } } : p,
        ),
      });
      assert.equal(
        await needs(view(), moved),
        missing,
        'a surviving permission changed its resource without a grant',
      );
      await add(earlier, act, tail);
      assert.equal(await needs(view(), moved), null);
      await add(current, extra, thing);
      assert.equal(await needs(fullPlan, namedPlan), null);
      assert.equal(await needs(retired, general), null);

      for (const incomplete of [
        [mark],
        ['', resource],
        [mark, ''],
        [null, resource],
        [mark, null],
      ]) {
        const held = await client.query<{ ok: boolean }>(
          'SELECT north_star_internal.staff_live_holds($1,$2,$3,$4) AS ok',
          [...scope, author, JSON.stringify([incomplete])],
        );
        assert.equal(held.rows[0]?.ok, false);
      }
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });
});
