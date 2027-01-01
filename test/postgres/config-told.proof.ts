/**
 * GATE-1: every warning that a person would be shown, pressed. `FOLDER` holds
 * designs (`config-designs.ts` writes them). Each act with a fault is pressed
 * twice in the application: with the least a person can give, where it has to be
 * refused; and with everything filled in, which says whether there is a way at
 * all. By hand; `PART=0 OF=3` takes a share, `ONLY` a design by its name.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const { PART = '0', OF = '1', ONLY = '', FOLDER = '' } = process.env;
const files = (FOLDER ? readdirSync(FOLDER) : [])
  .filter((one) => /^[0-9a-f]{16}\.json$/u.test(one) && one.includes(ONLY))
  .filter((_, at) => at % Number(OF) === Number(PART));
for (const file of files)
  test(file, { timeout: 900_000 }, async (t) => {
    const design = JSON.parse(readFileSync(`${FOLDER}/${file}`, 'utf8')) as Row;
    const report = checkConfig(design);
    const faults = report.findings.filter(
      ({ answer }) => answer === 'doesNotHold',
    );
    const types = [
      ...new Set(faults.flatMap(({ entityId }) => entityId ?? [])),
    ];
    const acts = new Set(faults.map(({ subject }) => subject));
    const wentThrough: string[] = [];
    await withConfigWorld(
      `config-told-${file.slice(0, 8)}`,
      design,
      hireRelease(design),
      async (world) => {
        const tried = async (least: boolean) => {
          const driver = new ConfigDriver(world, design, report, least);
          const all = [
            ...(await driver.everything(types, acts)),
            ...driver.onTheWay.values(),
          ];
          return (act: string) => [
            ...new Set(all.filter((one) => one.act === act).map((o) => o.said)),
          ];
        };
        const [little, much] = [await tried(true), await tried(false)];
        for (const one of faults) {
          const [a, b] = [little(one.subject), much(one.subject)];
          const say = (all: readonly string[]) =>
            all.length
              ? all.map((said) => said.slice(0, 900)).join(' || ')
              : 'never pressed';
          t.diagnostic(
            `${one.later ? 'good to know' : one.question} ${one.subject.split('.').at(-1)!}: ${one.story}\n    LEAST ${say(a)}\n    FILLED ${say(b)}`,
          );
          if (!one.later && a.length && a.every((said) => said === 'succeeded'))
            wentThrough.push(`${one.subject}: ${one.story}`);
        }
      },
    );
    assert.deepEqual(wentThrough, [], 'a warning, and nobody was stopped');
  });
