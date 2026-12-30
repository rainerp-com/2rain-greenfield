/** `node --import tsx .../cure.ts`: cures that go in "alone", and what the rules for it do not see. */
import { checkConfig } from '../../../../packages/canonical-model/src/config-check.js';
import { moneyTypes, readChanges, storedProblem } from '../../../../packages/customization/src/config-cure-changes.js';
import { cureOf, type Trial } from '../../../../packages/customization/src/config-cure.js';
import type { Row } from '../../../../test/helpers/company-rule-fixture.js';
import { compiles, told } from '../../../../test/helpers/config-cure-run.js';
import { button, designOf, entity, field, id, lines, link, operation, permission, relation, role, stages, type, waits } from '../../../../test/helpers/config-made-up.js';

const list = (d: Row, key: string) => (d[key] ?? []) as Row[];
const changed = (d: Row, change: (d: Row) => void) => { const c = structuredClone(d); change(c); return c; };
const show = (name: string, trial: Trial, question: string, subject: string) => {
  const report = checkConfig(trial.live, trial.people ? { people: trial.people } : {});
  const finding = report.findings.find((f) => f.answer === 'doesNotHold' && f.question === question && f.subject.includes(subject));
  if (!finding) { console.log(`${name}: NO SUCH FINDING; there are ${report.findings.filter((f) => f.answer === 'doesNotHold').map((f) => `${f.question} ${f.subject}`).join('; ')}`); return undefined; }
  const answer = cureOf(trial, finding, { compiles });
  console.log(`\n${name}\n   fault: ${finding.story.slice(0, 200)}\n   sorted: ${answer.sort.toUpperCase()}\n${answer.cures.slice(0, 5).map((c) => `   - ${told(c)}`).join('\n')}\n${answer.refused.slice(0, 5).map((r) => `   no: ${r.says} (${r.why.slice(0, 160)})`).join('\n')}`);
  return answer;
};
const asksOf = (d: Row) => JSON.stringify(list(d, 'stateMachines').flatMap((m) => list(m, 'transitions')).filter((t) => t.approval && t.label === 'Send').map((t) => ((t.approval as Row).argumentFields as Row[] | undefined)?.map((a) => a.targetId) ?? 'nothing'));
// 1. The stage that is waited for is not there; the ways to it go round what “Check” asks for one stage earlier.
const round = (all: boolean) => changed(designOf([type('Permit', [{ label: 'Seen by', type: 'text' }]), stages('permit', ['Asked', 'Checked', 'Check']),
  waits('permit', 'Check', { kind: 'textGiven', field: field('permit_seen_by') }),
  type('Voyage'), link('voyage', 'Permit', 'permit', true), stages('voyage', ['Planned', 'Out', 'Sail']),
  waits('voyage', 'Sail', { kind: 'linkedIn', link: relation('voyage_permit'), states: ['Checked'], whenEmpty: 'allow' })]), (d) => {
    const sail = list(d, 'stateMachines').flatMap((m) => list(m, 'transitions')).find((t) => t.label === 'Sail')!;
    (sail.conditions as Row[])[0]!.stateIds = [id('state.custom_permit_given')];
    if (!all) d.staffRoles = list(d, 'staffRoles').filter((r) => Array.isArray(r.applicationPermissions)); });
show('1. a way that goes round “Check”, as the design is', { live: round(true), pending: [] }, 'what', 'voyage_action_sail');
show('2. the same, where every role names its rights one by one', { live: round(false), pending: [] }, 'what', 'voyage_action_sail');
// 4. A link that was fixed when the record was made may now be changed by a role.
const late = designOf([type('Harbour'), type('Sighting'), type('Report'), link('report', 'Sighting', 'sighting'), link('report', 'Harbour', 'harbour'),
  lines('report', 'Notes', [{ label: 'Note', type: 'text', required: true }]), stages('report', ['Written', 'Filed', 'File']), stages('harbour', ['Open', 'Used', 'Use'], ['Used', 'Open', 'Free']),
  button('sighting', 'Write a report', 'report', 'sighting', [['name', 'name']]),
  { kind: 'addLinkedStep', entity: entity('report'), action: 'File', link: relation('report_harbour'), operation: operation('harbour_action_use') },
  role('keeper', 'Keeper', ['harbour_read', 'report_read', 'report_update'])]);
const four = show('4. a link nobody could change on a saved record', { live: late, pending: [] }, 'when', 'report_action_file');
if (four?.cures[0]) {
  const mine = (r: typeof four.cures[0]['report']) => r.can.filter((c) => c.act.entityId === entity('report') && c.by.some((b) => b.includes('Keeper'))).map((c) => c.act.label);
  console.log(`   the keeper could: ${mine(checkConfig(late)).join(', ')}\n   the keeper can now: ${mine(four.cures[0].report).join(', ')}`);
}
// 5. The approval is put on again without the value it asked for.
const five = show('5. an approval that asks for a reason, in a company of one', { live: designOf([type('Oil order', [{ label: 'Reason', type: 'text' }]), stages('oil_order', ['Written', 'Sent', 'Send']),
  { kind: 'requireApproval', entity: entity('oil_order'), action: 'Send', argumentFields: [field('oil_order_reason')] }]), pending: [], people: [{ name: 'the owner', owner: true, roleKeys: [] }] }, 'who', 'oil_order_action_send');
console.log(`   the approval asks for: before ${asksOf(five!.finding && designOf([type('Oil order', [{ label: 'Reason', type: 'text' }]), stages('oil_order', ['Written', 'Sent', 'Send']), { kind: 'requireApproval', entity: entity('oil_order'), action: 'Send', argumentFields: [field('oil_order_reason')] }]))}; after the cure ${asksOf(five!.cures[0]!.design as Row)}`);
// 6. The gate itself, given two designs: what does it not see?
const base = designOf([type('Permit', [{ label: 'Cost', type: 'number' }]), stages('permit', ['Asked', 'Given', 'Give']), role('keeper', 'Keeper', ['permit_read'])]);
const cut = (name: string, before: Row, after: Row) => {
  const c = readChanges(before, after); const n = Object.values(c).flat().length;
  console.log(`   ${n ? 'seen' : '*** NOTHING SEEN'}: ${name} ${n ? JSON.stringify(c).slice(0, 200) : ''} | stored: ${storedProblem(before, before, after) ?? 'no problem'}`);
};
console.log('\n6. what the gate sees of a cure that…');
const reads = (hidden: string[]) => designOf([{ kind: 'declareRoleReads', roleKey: 'keeper', entity: entity('permit'), hiddenFields: hidden }], base);
cut('shows a role a cost that was hidden from it', reads([field('permit_cost')]), changed(reads([field('permit_cost')]), (d) => { d.roleReads = base.roleReads; }));
const narrowed = changed(base, (d) => { d.someNewGuard = [{ entityId: entity('permit'), asks: 'a second look' }]; });
cut('takes off a block that was added next month', narrowed, base);
cut('opens a locked stage for editing', changed(designOf([type('Trial'), lines('trial', 'Notes', [{ label: 'Note', type: 'text' }]), stages('trial', ['Begun', 'Done', 'Finish'])]), (d) => { d.relations = list(d, 'relations').map((r) => r); }),
  changed(designOf([type('Trial'), lines('trial', 'Notes', [{ label: 'Note', type: 'text' }]), stages('trial', ['Begun', 'Done', 'Finish'])]), (d) => { delete list(d, 'operations').find((o) => o.operationId === operation('trial_update'))!.precondition; }));
const pack = { kind: 'changeSet', patches: [{ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: entity('permit'), fieldId: field('permit_photos'), label: 'Photos', maxCount: 5, required: false, allowedCategoryIds: [id('category.custom_permit_photo')] },
  { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: id('category.custom_permit_photo'), entityId: entity('permit'), fieldId: field('permit_photos'), label: 'Photo', contentTypes: ['image/jpeg'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: id('retention.standard'), visibility: 'internal', documentExpiryDate: null }] };
const files = designOf([pack], base);
cut('takes off a files box with the files in it', files, changed(files, (d) => { d.documentFields = []; d.documentCategories = []; }));
cut('makes an internal file public', files, changed(files, (d) => { for (const c of list(d, 'documentCategories')) c.visibility = 'external'; }));
cut('lets every company see the type’s records in its list', base, changed(base, (d) => { for (const q of list(d, 'queries')) if ((q.sourceEntity as Row).targetId === entity('permit')) q.legalEntityScope = undefined; }));
console.log(`\n7. money types of a design of the shipped application: ${[...moneyTypes(base)].map((x) => x.split('.').slice(2).join('.')).join(', ')}`);
void permission;
