/** PROOF-READ section 2.3: two of the 40 kinds stated by the recipe: a files box, and “copy a record”. `node --import tsx …/two-kinds.ts` */
import { OWN, registerConfigBlock, type Act, type Need } from '../../../../packages/canonical-model/src/config-contract.js';
import { checkConfig } from '../../../../packages/canonical-model/src/config-check.js';
import { documentAttachPermission } from '../../../../packages/canonical-model/src/documents.js';
import { recordCopiesOf, recordCopyProblem } from '../../../../packages/canonical-model/src/record-copy.js';
import { rows, target, type Json } from '../../../../packages/canonical-model/src/record-fact.js';
import type { Row } from '../../../../test/helpers/company-rule-fixture.js';
import { designOf, entity, field, id, stages, type, waits } from '../../../../test/helpers/config-made-up.js';

const file = { block: 'files box', reads: ['documentFields'], states: (design: unknown) => ({
  acts: rows(design, 'documentFields').filter((f) => f.type === 'files').map((f): Act => ({
    actId: `add a file ${String(f.fieldId)}`, block: 'files box', label: `Add a file to “${String(f.label)}”`, entityId: String(f.entityId),
    by: { kind: 'person', permissionIds: [documentAttachPermission(String(f.entityId))] },
    shows: [{ id: String(f.fieldId), marked: f.required === true }], fills: [], needs: [] })),
}) };
const copy = { block: 'copy a record', reads: ['recordCopies'], states: (design: unknown) => ({
  acts: recordCopiesOf(design).map((c): Act => {
    const make = rows(design, 'operations').find((o) => (o.effect as Json).kind === 'createRecordEffect' && target((o.effect as Json).entity) === c.entityId);
    const why = recordCopyProblem(design, c);
    const needs: Need[] = why ? [{ block: 'copy a record', says: `“${c.label}” has to make a record that can be saved`, where: OWN, want: { kind: 'never', why }, otherwise: 'refuse', cure: 'Let it go along, ask for it, or give it a starting value.' }] : [];
    return { actId: c.id, block: 'copy a record', label: c.label, entityId: c.entityId, by: { kind: 'person', permissionIds: [target(make?.permission)] }, shows: [], fills: [], needs, alsoMakes: [c.entityId] };
  }),
}) };
const say = (name: string, d: Row, local: string) => {
  const r = checkConfig(d); const own = r.findings.filter((f) => f.entityId === entity(local) || ['documentFields', 'recordCopies'].includes(f.subject));
  console.log(`${name}: ${r.types.get(entity(local))}${own.map((f) => `\n   ${f.answer} ${f.question} ${f.block}: ${f.story.slice(0, 230)}`).join('')}`);
};
const cat = id('category.custom_job_photo');
const job = designOf([type('Job'), stages('job', ['Open', 'Closed', 'Close']), { kind: 'changeSet', patches: [
  { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: entity('job'), fieldId: field('job_photos'), label: 'Photos', maxCount: 5, required: false, allowedCategoryIds: [cat] },
  { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: cat, entityId: entity('job'), fieldId: field('job_photos'), label: 'Photo', contentTypes: ['image/jpeg'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: id('retention.standard'), visibility: 'internal', documentExpiryDate: null }] },
  waits('job', 'Close', { kind: 'filesGiven', field: field('job_photos') })]);
const trip = designOf([type('Trip', [{ label: 'Day', type: 'text' }]), { kind: 'declareRecordCopy', entity: entity('trip'), name: 'Copy it', along: [field('trip_name')], starts: 'asTheyWere' }]);
const later = structuredClone(trip); (later.fields as Row[]).find((f) => f.fieldId === field('trip_day'))!.presence = 'required';
say('files, unstated', job, 'job'); say('copy, unstated', trip, 'trip');
registerConfigBlock(file); registerConfigBlock(copy);
say('files, stated', job, 'job'); say('copy, stated', trip, 'trip'); say('copy, and a box became a must since', later, 'trip');
console.log('the right to attach stands in the design:', (job.permissions as Row[]).some((p) => p.permissionId === documentAttachPermission(entity('job'))));
