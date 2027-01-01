/** READ-CHANGE-MUST: somebody who may edit a record but does not see the box that is asked "when next edited". */
import assert from 'node:assert/strict';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { entity, field, hide, JOB, permission, TECHNICIAN, roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

type Row = Record<string, unknown>;
const CODE = field(`${JOB}_code`);
const CREATE = permission(`${JOB}_create`);
test('a hidden box that is asked', { timeout: 900_000 }, async () => {
  const changes = [
    { kind: 'addField', entity: entity(JOB), field: { label: 'Code', type: 'text', required: true, olderRecords: 'whenEdited' } },
    (authored: Row) => ({ kind: 'saveStaffRole', role: { roleKey: TECHNICIAN, label: 'Technician', applicationPermissions: (authored.permissions as Row[]).map((one) => String(one.permissionId)).filter((x) => x.includes(':permission.custom_') && x !== CREATE) } }),
    hide(JOB, CODE),
  ];
  const w = await roleReadsWorldOf('read-hidden', roleReadsRelease(...changes));
  const job = await w.made(JOB, { name: 'Old', value: '10', code: 'K-1' });
  const { rows } = await w.admin.query<{ t: string; c: string }>(`SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name=$1`, [physicalNameFor('column', CODE)]);
  await w.admin.query(`UPDATE north_star_module."${rows[0]!.t}" SET "${rows[0]!.c}"=NULL WHERE record_id=$1`, [job]);
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: (id) => id !== CREATE });
  const seen = await w.get(w.ben, JOB, job);
  console.log('# BEN SEES THE BOX', Object.hasOwn(seen!.values, CODE));
  const edit = (who: typeof w.ben, patch: Row) => w.said(w.act(who, JOB, 'update', job, { patch }));
  const plain = await edit(w.ben, { [field(`${JOB}_name`)]: 'New name' });
  const filled = await edit(w.ben, { [field(`${JOB}_name`)]: 'New name', [CODE]: 'K-2' });
  console.log('# BEN EDITS', JSON.stringify(plain));
  console.log('# BEN FILLS IT', JSON.stringify(filled));
  await w.close?.();
  assert.match(JSON.stringify(plain), /succeeded/u, 'whoever does not see the box can neither fill it in nor change anything else');
});
