/** READ-CHANGE-1-S1: another form that takes the name of something later. */
import { company } from '../../test/helpers/live-company.js';
import { smallDesign } from '../../test/helpers/small-design.js';
const Z = 'northstar.app:entity.custom_zorble';
const type = (label: string) => ({ kind: 'addRecordType', label, companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] });
const life = { kind: 'declareLifecycle', entity: Z, initial: 'Open', states: [{ label: 'Open' }, { label: 'Closed' }], transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }] };
const field = (label: string) => ({ kind: 'addField', entity: Z, field: { label, type: 'text' } });
const link = (label: string) => ({ kind: 'addLink', entity: Z, label, target: Z, required: false });
const lines = (label: string) => ({ kind: 'addLineTable', entity: Z, label, fields: [{ label: 'Name', type: 'text', required: true }] });
const act = (label: string) => ({ kind: 'extendLifecycle', entity: Z, states: [], transitions: [{ label, from: 'Open', to: 'Closed' }] });
const role = (roleKey: string, label: string) => ({ kind: 'saveStaffRole', role: { roleKey, label, applicationPermissions: ['northstar.app:permission.custom_zorble_read'] } });
for (const [what, one, other] of [['box', field('One'), field('Two')], ['link', link('One'), link('Two')], ['type', type('One'), type('Two')], ['lines', lines('One'), lines('Two')], ['action', act('One'), act('Two')], ['role', role('one', 'One'), role('two', 'Two')]] as const) {
  const c = company(smallDesign()); c.ship(type('Zorble')); c.ship(life);
  const first = c.ship(one); c.ship(other);
  const form = structuredClone(one) as any; for (const k of [form, form.field, form.role, form.transitions?.[0]]) if (k?.label === 'One') k.label = 'Two';
  let plain: string; { const d = company(smallDesign()); d.ship(type('Zorble')); d.ship(life); d.ship(other); plain = d.save(what === 'role' ? role('one', 'Two') : other); }
  console.log(what, '| another form:', c.ends(first, { instead: form }).slice(0, 160), '| the plain way:', plain.slice(0, 120));
}
