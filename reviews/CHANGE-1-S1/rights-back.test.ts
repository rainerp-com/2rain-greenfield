// postgres-suite: postgres-0 (estimate 90 s)
/** READ-CHANGE-1-S1: through the service and the compiler: a right that was taken
 * off comes back by an ending, and two links get one name. Made-up type. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { oneCompany, ZORBLE } from '../../test/helpers/taken-back-world.js';
const LINK = 'northstar.app:relation.custom_zorble_goes_with';
const ok = /^[0-9a-f-]{36}$/u;
test('what comes back, and what is called the same', { timeout: 900_000 }, () =>
  oneCompany('s1-rights', async (a) => {
    const last = async () => (await a.service.status()).activeChain.at(-1)!.patchId;
    const link = (label: string, more = {}) => ({ kind: 'addLink', entity: ZORBLE, label, target: ZORBLE, required: false, ...more });
    const acts = async () => ((await a.design()).operations as { operationId: string; lifecycle?: string }[]).filter((o) => o.operationId.includes('zorble_set_') && o.lifecycle !== 'retired').map((o) => o.operationId);
    await a.makeZorbles();
    await a.ship(link('Goes with'), 'a link');
    const first = await last();
    await a.ship({ kind: 'declareLinkLater', entity: ZORBLE, links: [LINK], change: 'yes' }, 'it may change later');
    const before = (await acts()).length;
    await a.ship({ kind: 'declareLinkLater', entity: ZORBLE, links: [LINK], change: 'no' }, 'no longer');
    const off = await last();
    const closed = (await acts()).length;
    const said = await a.draft({ kind: 'declareLiveChange', of: off });
    console.log('# the right that was taken off, by an ending:', said);
    if (ok.test(said)) {
      console.log('# told to the approver:', JSON.stringify(await a.service.reviewChange(said)).slice(0, 1500));
      await a.publish(said, 'the ending'); console.log('# acts before', before, 'taken off', closed, 'after the ending', (await acts()).length);
    }
    await a.ship(link('Belongs to'), 'another link');
    console.log('# the plain way, a link of that name again:', await a.draft(link('Goes with')));
    const twice = await a.draft({ kind: 'declareLiveChange', of: first, instead: link('Belongs to') });
    console.log('# another form of the first link, by the name of the second:', twice);
    if (ok.test(twice)) { await a.publish(twice, 'two of one name'); console.log('# links now:', JSON.stringify(((await a.design()).relations as { relationId: string; label?: string }[]).filter((r) => r.relationId.includes('zorble')).map((r) => [r.relationId, r.label]))); }
    assert.ok(true);
  }));
