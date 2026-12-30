/**
 * READ-SETUP-CHECK-1: what the application itself says of the designs on which
 * the check and the reader differ. Each design is installed by itself on
 * PostgreSQL; nothing here is asserted, every answer is printed.
 * `node --import tsx <this file> 07 08 ...` (PostgreSQL as in `test/postgres`)
 */
import { randomUUID } from 'node:crypto';

import { checkConfig } from '../../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../../../test/agent/agent-world.js';
import { hireRelease } from '../../../test/helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../../../test/helpers/config-made-up.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
  type Run,
} from '../../../test/helpers/config-world.js';
import { PAIRS } from './read-setup-check-1.designs.js';

const helpers = (at: ConfigWorld, driver: ConfigDriver, say: (what: string, said: string) => void) => {
  const role = (label: string) =>
    at.people.get(`somebody with the role “${label}”`)!;
  const revision = async (local: string, recordId: string) =>
    (await at.world.read(`custom_${local}`, recordId)).revision;
  const make = async (
    local: string,
    values: Record<string, unknown> = {},
    links: Record<string, string> = {},
    who: Run = driver.owner(),
  ) => {
    const recordId = randomUUID();
    const said = await driver.invoke(
      who,
      operation(`${local}_create`),
      {
        recordId,
        legalEntityId: COMPANY,
        values: Object.fromEntries(
          Object.entries(
            local.endsWith('_lines') ? { line_number: '1', ...values } : { name: 'A name', ...values },
          ).map(([key, value]) => [field(`${local}_${key}`), value as string]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, value]) => [
            relation(`${local}_${key}`),
            value,
          ]),
        ),
      },
      false,
    );
    say(`make ${local} ${JSON.stringify(values).replaceAll('northstar.app:', '')}`, said);
    return recordId;
  };
  const press = async (
    local: string,
    does: string,
    recordId: string,
    { who = driver.owner(), reviewed = false } = {},
  ) => {
    const said = await driver.invoke(
      who,
      operation(does),
      { recordId, expectedRevision: await revision(local, recordId) },
      reviewed,
    );
    say(`press ${does}`, said);
    return said;
  };
  const edit = async (
    local: string,
    recordId: string,
    key: string,
    value: string,
    who: Run = driver.owner(),
  ) =>
    say(
      `edit ${local}.${key}`,
      await driver.invoke(
        who,
        operation(`${local}_update`),
        {
          recordId,
          expectedRevision: await revision(local, recordId),
          patch: { [field(`${local}_${key}`)]: value },
        },
        false,
      ),
    );
  const relink = async (
    local: string,
    key: string,
    recordId: string,
    to: string,
  ) =>
    say(
      `change the link ${local}.${key}`,
      await driver
        .setLink(driver.owner(), entity(local), relation(`${local}_${key}`), recordId, to)
        .catch((error: Error) => error.message),
    );
  const ask = async (local: string, does: string, recordId: string) => {
    const expectedRevision = await revision(local, recordId);
    return driver
      .owner()((view) =>
        at.runtime.recordApprovals.submit(
          view,
          operation(does),
          { recordId, expectedRevision },
          COMPANY,
        ),
      )
      .catch((error: Error) => {
        say('ask for the yes', error.message);
        return null;
      });
  };
  const yes = async (asked: unknown, label: string, who: Run) =>
    say(
      `yes of ${label}`,
      await who((view) =>
        at.runtime.recordApprovals.decide(
          view,
          asked as never,
          'APPROVED',
          'I looked at it',
        ),
      ).then(String, (error: Error) => error.message),
    );
  /** The yes that waits now: each step of an approval has one of its own. */
  const waiting = async (recordId: string) =>
    (
      await at.pool.query<{ id: string }>(
        `SELECT approval_id::text AS id FROM platform.record_move_approvals
          WHERE record_id = $1 AND status = 'PENDING' AND withdrawn_at IS NULL`,
        [recordId],
      )
    ).rows[0]?.id;
  return { role, make, press, edit, relink, ask, yes, waiting };
};
type Tools = ReturnType<typeof helpers>;

const RUNS: Readonly<
  Record<string, (tools: Tools, at: ConfigWorld, which: string) => Promise<void>>
> = {
  '01': async ({ role, make, press, ask, yes }, at, which) => {
    if (which === 'wrong') await at.take('somebody with the role “Keeper”');
    const one = await make('order', { panes: '3' });
    const asked = await ask('order', 'order_action_send', one);
    await yes(asked, 'the master', role('Master'));
    if (which === 'right') await yes(asked, 'the keeper', role('Keeper'));
    await press('order', 'order_action_send', one);
  },
  '02': async ({ role, make, press, ask, yes, waiting }) => {
    const one = await make('order', { panes: '3' });
    const asked = await ask('order', 'order_action_send', one);
    await yes(asked, 'the keeper', role('Keeper'));
    await yes(
      await waiting(one),
      'the same keeper again',
      role('Keeper'),
    );
    await press('order', 'order_action_send', one);
  },
  '03': async ({ role, make, press, ask, yes, waiting }, at, which) => {
    if (which === 'wrong') await at.take('somebody with the role “Master”');
    for (const panes of ['3', '500']) {
      const one = await make('order', { panes });
      const asked = await ask('order', 'order_action_send', one);
      await yes(asked, 'the keeper', role('Keeper'));
      if (which === 'right' && panes === '500')
        await yes(await waiting(one), 'the master', role('Master'));
      await press('order', 'order_action_send', one);
    }
  },
  '04': async ({ make, press }) => {
    const buyer = await make('buyer');
    const one = await make('order', {}, { buyer });
    await press('order', 'order_action_send', one);
  },
  '07': async ({ make, press, edit }) => {
    const crate = await make('crate');
    const pane = await make(
      'crate_lines',
      { pane: 'One', state: id('option.custom_crate_lines_state_broken') },
      { parent: crate },
    );
    await press('crate', 'crate_action_close', crate);
    await press('crate', 'crate_action_ship', crate);
    await edit('crate_lines', pane, 'state', id('option.custom_crate_lines_state_whole'));
    await press('crate', 'crate_action_ship', crate);
  },
  '08': async ({ make, press, relink }) => {
    const [bad, good] = [await make('permit'), await make('permit')];
    await press('permit', 'permit_action_refuse', bad);
    await press('permit', 'permit_action_give', good);
    const dig = await make('dig', {}, { permit: bad });
    await press('dig', 'dig_action_begin', dig);
    await relink('dig', 'permit', dig, good);
    await press('dig', 'dig_action_begin', dig);
  },
  '09': async ({ make, press, edit }, _at, which) => {
    const one = await make('trial', { score: '3' });
    await press('trial', 'trial_action_finish', one);
    await press('trial', 'trial_action_file', one);
    await edit('trial', one, 'score', '12');
    await press('trial', 'trial_action_put_aside', one);
    await edit('trial', one, 'score', '12');
    await press('trial', 'trial_action_take_up', one);
    await edit('trial', one, 'score', '12');
    if (which === 'right') await press('trial', 'trial_action_finish', one);
    await press('trial', 'trial_action_file', one);
  },
  '10': async ({ make, press }) => {
    const kiln = await make('kiln');
    await press('kiln', 'kiln_action_shut', kiln);
    const one = await make('firing', {}, { kiln });
    await press('firing', 'firing_action_fire', one, { reviewed: true });
  },
  '11': async ({ make, press }) => {
    const kiln = await make('kiln', {
      state: id('option.custom_kiln_state_good'),
    });
    const one = await make('firing', {}, { kiln });
    await press('firing', 'firing_action_fire', one, { reviewed: true });
    await make('kiln', { state: id('option.custom_kiln_state_cracked') });
  },
  '13': async ({ make, press }, _at, which) => {
    const one = await make('sketch');
    await make(
      'sketch_lines',
      { part: 'One', ...(which === 'right' ? { width: '3' } : {}) },
      { parent: one },
    );
    await press('sketch', 'sketch_plan_generate', one);
  },
  '15': async ({ make, press }, _at, which) => {
    const one = await make('survey');
    if (which === 'wrong') await press('survey', 'survey_action_close', one);
    await press('survey', 'survey_offer_generate', one);
  },
  '18': async ({ make, press }, _at, which) => {
    const oven = await make('oven');
    const one = await make(
      'batch',
      { panes: '3' },
      which === 'right' ? { oven } : {},
    );
    await press('batch', 'batch_action_begin', one, { reviewed: true });
  },
  '19': async ({ make, press }) => {
    const oven = await make('oven');
    const one = await make('batch', { panes: '3' }, { oven });
    await press('batch', 'batch_action_begin', one, { reviewed: true });
  },
  '26': async ({ make, press, relink }, _at, which) => {
    const [a, b] = [await make('ship'), await make('ship')];
    const sailing = await make('sailing', {}, { ship: a });
    const load = await make('load', {}, { sailing, ship: b });
    if (which === 'right') return;
    await press('load', 'load_action_weigh', load);
    await press('load', 'load_action_send', load);
    await press('load', 'load_action_weigh_again', load);
    await relink('load', 'ship', load, a);
    await press('load', 'load_action_weigh', load);
    await press('load', 'load_action_send', load);
  },
  '27': async ({ role, make, edit, press }, at) => {
    await at.take('somebody with the role “Keeper”');
    const one = await make('drawing', {}, {}, role('Clerk'));
    await edit('drawing', one, 'name', 'In Draft', role('Clerk'));
    await press('drawing', 'drawing_action_agree', one, { who: role('Clerk') });
    await edit('drawing', one, 'name', 'In Agreed', role('Clerk'));
  },
  '29': async ({ role, make, press }, _at, which) => {
    const permit = await make('permit');
    await press('permit', 'permit_action_give', permit);
    const dig = await make('dig', {}, { permit });
    if (which === 'right')
      await press('dig', 'dig_action_begin', dig, { who: role('Clerk') });
  },
  '34': async ({ make, press }) => {
    const sizes = Object.fromEntries(
      [...'abcdefghijkl'].map((one) => [`size_${one}`, '3']),
    );
    await make('barrel', { litres: '4', ...sizes });
    const one = await make('barrel', { litres: '10', ...sizes });
    await press('barrel', 'barrel_action_send', one);
  },
  '35': async ({ make, edit }) => {
    const one = await make('label', { width: '3' });
    await edit('label', one, 'name', 'Another');
  },
  '33': async ({ make, press }) => {
    const job = await make('job');
    const part = await make('part', {}, { job });
    await press('part', 'part_action_fix', part);
    await press('job', 'job_action_agree', job);
    await press('job', 'job_action_finish', job);
    await press('part', 'part_action_take_off', part);
    await press('job', 'job_action_finish', job);
  },
  '32': async ({ make, press }) => {
    const oven = await make('oven');
    const one = await make('batch', { panes: '500' }, { oven });
    await press('batch', 'batch_action_begin', one, { reviewed: true });
  },
  '30': async ({ make, press, relink }) => {
    const [season, other] = [await make('season'), await make('season')];
    const shift = await make('shift', {}, { season });
    const good = await make('shift', {}, { season });
    await press('shift', 'shift_action_stand_down', good);
    await press('shift', 'shift_action_call_off', shift);
    await press('season', 'season_action_end', season);
    await relink('shift', 'season', shift, other);
  },
};

const main = async () => {
for (const wanted of process.argv.slice(2)) {
  const [key, only] = wanted.split(':');
  const pair = PAIRS.find((one) => one.key.startsWith(key!))!;
  for (const which of ['wrong', 'right'] as const) {
    if (only && only !== which) continue;
    const [design, more] = pair[which]();
    const report = checkConfig(design, more);
    const verdict = pair.types
      .map((one) => `${one} ${String(report.types.get(entity(one)))}`)
      .join(', ');
    const lines = [`${pair.key} | ${which} | the check: ${verdict}`];
    try {
      await withConfigWorld(
        `reader-${key!}-${which}`,
        design,
        hireRelease(design),
        async (at) => {
          const driver = new ConfigDriver(at, design, report);
          await RUNS[key!]!(
            helpers(at, driver, (what, said) =>
              lines.push(
                `    ${what}: ${
                  /"(?:refusal|refused|message|sentence|stopped|code)":.*/u
                    .exec(said)?.[0]
                    .slice(0, 260) ?? (said.length > 400 ? `${said.slice(0, 60)} … ${said.slice(-300)}` : said)
                }`,
              ),
            ),
            at,
            which,
          );
        },
      );
    } catch (error) {
      lines.push(`    COULD NOT BE TRIED: ${(error as Error).message.slice(0, 600)}`);
    }
    console.log(lines.join('\n'));
  }
}
};
void main().then(() => process.exit(0));
