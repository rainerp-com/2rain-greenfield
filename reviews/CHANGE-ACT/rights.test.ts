/** READ-CHANGE-ACT on PostgreSQL, parts 2 and 3: a person from whom a field is
 * kept, records that are not theirs, another own company, a right on the link. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { renderSurfaceRuntimeWithData, submitSurfaceRuntimeIntent } from '../../apps/web/src/surface-runtime.js';
import { MOVE_ASKED } from '../../apps/web/src/move-questions.js';
import { COMPANY, NS } from '../../test/agent/agent-world.js';
import { ESTIMATE, field, hide, JOB, MACHINE, relation, entity, VISIT } from '../../test/helpers/role-reads-fixture.js';
import { roleReadsWorld } from '../../test/helpers/role-reads-world.js';
import { wholeFormWith } from '../../test/helpers/page-form.js';
void wholeFormWith;

const asking = (type: string, action: string, asks: string[], mustFill: string[]) => ({
  kind: 'extendLifecycle', entity: entity(type), states: [], transitions: [], asking: [{ action, asks, mustFill }] });
const life = { kind: 'declareLifecycle', entity: entity(VISIT), initial: 'Planned', states: [{ label: 'Planned' }, { label: 'Held' }], transitions: [{ label: 'Hold', from: 'Planned', to: 'Held' }] };
const later = { kind: 'declareLinkLater', entity: entity(VISIT), links: [relation(`${VISIT}_job`)], change: 'yes' };
const LINK = relation(`${VISIT}_job`);
const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ').replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');

test('a link to a record that is not theirs', async (t) => {
  const w = await roleReadsWorld('act-own', { kind: 'addField', entity: entity(VISIT), field: { label: 'Note', type: 'text' } }, life, later, asking(VISIT, 'Hold', [LINK, field(`${VISIT}_note`)], [LINK]));
  const theirs = await w.made(JOB, { name: 'Theirs', value: '1' }, { technician: w.ben.worker });
  const others = await w.made(JOB, { name: 'Secret', value: '1' }, { technician: w.ana.worker });
  const far = await w.made(JOB, { name: 'Far', value: '1' }, {}, w.ana, w.companyB);
  const visit = () => w.made(VISIT, { name: 'V' });
  const go = async (who: typeof w.ben, id: string, to: unknown) => w.said(w.act(who, VISIT, 'action_hold', id, { arguments: { [LINK]: to } }));
  await t.test('doors', async () => {
    for (const [name, to] of [['own', theirs], ['not his', others], ['other company', far], ['unknown', randomUUID()], ['null', null], ['empty', '']] as const)
      console.log(`# ben, ${name}:`, await go(w.ben, await visit(), to));
    for (const [name, to] of [['not his', others]] as const) {
      const v = await visit();
      const ask = { entityId: entity(VISIT), recordId: v, relationId: LINK, company: COMPANY, to };
      const seen = await w.run(w.ben.actor, (view) => w.world.runtime.linkChanges.preview(view as never, ask));
      console.log(`# by hand, ben, ${name}:`, JSON.stringify(seen).slice(0, 500));
      const made = await w.said(w.made(VISIT, { name: 'X' }, { job: to }, w.ben));
      console.log(`# at create, ben, ${name}:`, made);
    }
  });
  await t.test('without the right to change the link', async () => {
    await w.holdsOnly(w.ben, { key: 'technician', may: (id) => !id.endsWith(`${VISIT}_update`) });
    console.log('# no edit right, link:', await go(w.ben, await visit(), theirs));
    const noted = await w.made(VISIT, { name: 'N', note: 'by Ana' }, { job: theirs }), n = field(`${VISIT}_note`);
    console.log('# no edit right, edits:', await w.said(w.act(w.ben, VISIT, 'update', noted, { patch: { [n]: 'by Ben' } })));
    console.log('# no edit right, by the action:', await w.said(w.act(w.ben, VISIT, 'action_hold', noted, { arguments: { [n]: 'by Ben' } })), (await w.get(w.ana, VISIT, noted))!.values[n]);
    await w.holdsOnly(w.ben, { key: 'technician', may: (id) => !id.endsWith(`${JOB}_read`) });
    const a = await go(w.ben, await visit(), theirs), b = await go(w.ben, await visit(), randomUUID());
    console.log('# no read of the other type:', a, '| unknown:', b);
  });
  assert.ok(MACHINE && field);
});
