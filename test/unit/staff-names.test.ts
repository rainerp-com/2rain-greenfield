/** STAFF-PICKERS-1: the words, the seal's end and the ERP's list of names. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  NAME_SECONDS,
  openName,
  roleSentence,
  sealName,
  waitSentence,
  type VouchedName,
} from '../../apps/api/src/staff-names.js';
import { renderStaffNames } from '../../apps/web/src/customize-screen.js';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const COMPANY: VouchedName = {
  kind: 'company',
  id: ID,
  name: 'Harbour',
  detail: 'HB',
};

test('a vouched name ends after fifteen minutes and in another environment', () => {
  const key = randomBytes(32);
  const holder = { tenantId: 't', environmentId: 'e', principal: 'p' };
  const sealed = sealName(key, holder, COMPANY, 1000);
  assert.deepEqual(
    openName(key, holder, sealed, 1000 + NAME_SECONDS - 1),
    COMPANY,
  );
  assert.throws(() => openName(key, holder, sealed, 1000 + NAME_SECONDS));
  assert.throws(() =>
    openName(key, { ...holder, environmentId: 'f' }, sealed, 1000),
  );
  assert.throws(() => openName(randomBytes(32), holder, sealed, 1000));
});

test('a company role is said for the IDs the terms hold, or not named at all', () => {
  const staff = { staff: OTHER, name: 'Ann' };
  const grant = {
    kind: 'grant',
    company: ID,
    targets: [staff, { role: 'Clerk', roleVersion: ID }],
  };
  assert.equal(
    roleSentence(grant, COMPANY),
    `Give Ann (Staff ID ${OTHER}) the role Clerk in the company Harbour (HB · ID ${ID}).`,
  );
  assert.equal(
    roleSentence({ kind: 'revoke', company: ID, targets: [staff] }, null),
    `Remove the company role of Ann (Staff ID ${OTHER}) in the company with ID ${ID} (chosen by ID, so its name is not shown).`,
  );
  // SOLE-GIVER-1: about oneself, with the sentence before the yes.
  assert.equal(
    roleSentence({ ...grant, principal: OTHER }, COMPANY),
    `Give yourself, Ann (Staff ID ${OTHER}), the role Clerk in the company Harbour (HB · ID ${ID}). You are the only one who can give rights here. This is written in the history.`,
  );
  assert.throws(() => roleSentence({ ...grant, company: OTHER }, COMPANY));
  assert.throws(() => roleSentence(grant, { ...COMPANY, kind: 'contact' }));
  assert.equal(roleSentence({ kind: 'customize', targets: [] }, null), null);
});

test('the wait is one plain sentence', () => {
  assert.match(waitSentence(1), /Wait 1 minute, then/u);
  assert.match(waitSentence(12), /Wait 12 minutes, then/u);
});

test('each name carries its own vouched choice, and one that cannot be linked carries none', async () => {
  const row = (id: string, state: string | null, name = 'Sam <b>') => ({
    id,
    name,
    detail: 'W-1',
    state,
  });
  const { html } = await renderStaffNames(
    {
      kind: 'contact',
      search: '"x',
      rows: [row(ID, 'Not linked'), row(OTHER, 'Not eligible')],
      more: true,
    },
    'https://login.test',
    async (names) => names.map(({ id }) => 'seal-' + id),
    '',
  );
  assert.ok(html.includes(`https://login.test/staff#chosen=seal-${ID}`));
  assert.ok(!html.includes('seal-' + OTHER));
  assert.ok(html.includes('Sam &lt;b&gt;') && !html.includes('Sam <b>'));
  assert.ok(html.includes('value="&quot;x"'));
  assert.match(html, /More names match/u);
});
