/**
 * READ-SETUP-CHECK-2 (tools of the first read): what the application itself says
 * of the designs on which the check and the reader differ. Each design is installed by itself on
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
import { DESIGNS } from './read-setup-check-2.designs.js';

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
  Record<
    string,
    (tools: Tools, at: ConfigWorld, which: string) => Promise<void>
  >
> = {
  W01: async ({ make, press }) => {
    const ladder = await make('ladder');
    const one = await make('round', {}, { ladder });
    await press('round', 'round_action_walk', one, { reviewed: true });
  },
  W02: async ({ make, press, edit }, _at, which) => {
    const one = await make(
      'casting',
      which === 'right' ? { poured_on: '2026-12-01' } : {},
    );
    await press('casting', 'casting_action_close', one);
    await press('casting', 'casting_action_prove', one, { reviewed: true });
    await edit('casting', one, 'poured_on', '2026-12-01');
    await press('casting', 'casting_action_prove', one, { reviewed: true });
  },
  W03: async ({ make }) => {
    await make('sail', { height: '3' });
    await make('sail', { height: '3', width: '2' });
  },
  W04: async ({ make, press, edit }) => {
    const one = await make('batch');
    const jar = await make(
      'batch_lines',
      { jar: 'One', measured: '7' },
      { parent: one },
    );
    await press('batch', 'batch_action_release', one);
    await edit(
      'batch_lines',
      jar,
      'verdict',
      id('option.custom_batch_lines_verdict_approved'),
    );
    await press('batch', 'batch_action_release', one);
  },
  W05: async ({ make, press }) => {
    const fair = await make('fair');
    const tent = await make('tent', {}, { fair });
    const late = await make('tent', {}, { fair });
    await press('fair', 'fair_action_end', fair);
    await press('tent', 'tent_action_take_down', tent);
    await press('fair', 'fair_action_end', fair);
    await press('tent', 'tent_action_take_down', late);
    await press('tent', 'tent_archive', late);
  },
  W06: async ({ role, make, press, edit }) => {
    const one = await make('tray', {}, {}, role('Clerk'));
    const cup = await make(
      'tray_lines',
      { cup: 'One' },
      { parent: one },
      role('Clerk'),
    );
    await edit(
      'tray_lines',
      cup,
      'state',
      id('option.custom_tray_lines_state_whole'),
      role('Looker'),
    );
    await press('tray', 'tray_action_send', one, { who: role('Clerk') });
  },
  W16: async ({ role, make, press, edit }) => {
    const one = await make('tray', {}, {}, role('Clerk'));
    const cup = await make(
      'tray_lines',
      { cup: 'One', state: id('option.custom_tray_lines_state_chipped') },
      { parent: one },
      role('Clerk'),
    );
    await press('tray', 'tray_action_send', one, { who: role('Clerk') });
    await edit(
      'tray_lines',
      cup,
      'state',
      id('option.custom_tray_lines_state_whole'),
      role('Looker'),
    );
    await press('tray', 'tray_action_send', one, { who: role('Clerk') });
  },
  W17: async ({ make, press }) => {
    const mill = await make('mill');
    const wheel = await make('wheel', {}, { mill });
    await press('wheel', 'wheel_action_fix', wheel);
    const one = await make('repair', {}, { wheel, mill });
    await press('mill', 'mill_action_agree', mill);
    await press('repair', 'repair_action_do', one, { reviewed: true });
  },
  W18: async ({ make }) => {
    const one = await make('load');
    for (const line of ['1', '2', '3'])
      await make(
        'load_lines',
        { what: line, kilos: '5', line_number: line },
        { parent: one },
      );
  },
  W19: async ({ make }, at) => {
    const begins = {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: '2026-12-01T09:00:00.000',
    };
    await make('visit', { begins });
    const client = await at.pool.connect();
    try {
      await client.query('BEGIN');
      // The versions are append-only; only a test may take them away.
      await client.query("SET LOCAL session_replication_role = 'replica'");
      for (const one of [
        'business_calendar_versions',
        'business_calendars',
        'inventory_tenant_calendars',
      ])
        await client.query(`DELETE FROM platform.${one}`);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    await make('visit', { begins });
  },
  W08: async ({ role, make, press }) => {
    const one = await make('crate', {}, {}, role('Clerk'));
    await make('crate_lines', { comb: 'One' }, { parent: one }, role('Packer'));
    await press('crate', 'crate_action_ship', one, { who: role('Clerk') });
  },
  W09: async ({ make, press }) => {
    await make('stone', { weight: '45' });
    const stone = await make('stone', { weight: '29' });
    const one = await make('hoist', { ropes: '2' }, { stone });
    await press('hoist', 'hoist_action_lift', one);
  },
  W11: async ({ make, press }) => {
    const mill = await make('mill');
    const wheel = await make('wheel', {}, { mill });
    await press('wheel', 'wheel_action_fix', wheel);
    const one = await make('repair', {}, { wheel, mill });
    await press('mill', 'mill_action_agree', mill);
    await press('repair', 'repair_action_do', one, { reviewed: true });
  },
  W12: async ({ make, press, edit }, _at, which) => {
    const one = await make(
      'flag',
      which === 'right' ? { colour: 'red' } : {},
    );
    await press('flag', 'flag_action_close', one);
    await press('flag', 'flag_label_generate', one);
    await edit('flag', one, 'colour', 'red');
    await press('flag', 'flag_label_generate', one);
  },
  W14: async ({ make, press }, _at, which) => {
    const one = await make('load');
    const sack = (what: string, line: string) =>
      make('load_lines', { what, kilos: '5', line_number: line }, { parent: one });
    await sack('One', '1');
    await press('load', 'load_action_close', one);
    if (which === 'wrong') await press('load', 'load_action_ship', one);
    await sack('Two', '2');
    await sack('Three', '3');
    await press('load', 'load_action_close', one);
    await press('load', 'load_action_ship', one);
  },
  S4: async ({ make, press }) => {
    const permit = await make('permit');
    const dig = await make('dig', {}, { permit });
    await press('permit', 'permit_action_refuse', permit);
    await press('dig', 'dig_action_begin', dig);
    await press('dig', 'dig_archive', dig);
    await press('permit', 'permit_archive', permit);
  },
  S5: async ({ make, press }) => {
    const season = await make('season');
    const off = await make('shift', {}, { season });
    const good = await make('shift', {}, { season });
    await press('shift', 'shift_action_stand_down', good);
    await press('shift', 'shift_action_call_off', off);
    await press('season', 'season_action_end', season);
    await press('shift', 'shift_archive', off);
    await press('season', 'season_action_end', season);
  },
};

const main = async () => {
for (const wanted of process.argv.slice(2)) {
  const [key, only] = wanted.split(':');
  const pair = DESIGNS.find((one) => one.key.startsWith(key!))!;
  for (const which of ['wrong', 'right'] as const) {
    if (only && only !== which) continue;
    if (!pair[which]) continue;
    const [design, more] = pair[which]();
    const report = checkConfig(design, more);
    const verdict = pair.types
      .map((one) => `${one} ${String(report.types.get(entity(one)))}`)
      .join(', ');
    const lines = [`${pair.key} | ${which} | the check: ${verdict}`];
    try {
      await withConfigWorld(
        `reader2-${key!.toLowerCase()}-${which}`,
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
