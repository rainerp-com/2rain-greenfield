/**
 * SETUP-CHECK-3: the twelve designs of `config-worked.ts` in the application.
 * Something is refused in each wrong one, and nothing in its right twin; and the
 * check has told each refusal. By hand; `PART=0 OF=3` takes a share.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { entity, operation } from '../helpers/config-made-up.js';
import { presses } from '../helpers/config-press.js';
import { WORKED } from '../helpers/config-worked.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const { PART = '0', OF = '1', ONLY = '' } = process.env;
/** Whoever presses an action with a step on it reads that first. */
const steps = (design: Row, type: string) =>
  JSON.stringify(
    (design.stateMachines as Row[]).filter((one) =>
      String(one.machineId).endsWith(`custom_${type}`),
    ),
  ).includes('"linkedSteps"');
for (const [at, { key, types, press, ...pair }] of WORKED.entries())
  for (const which of ['wrong', 'right'] as const) {
    if (at % Number(OF) !== Number(PART) || !key.includes(ONLY)) continue;
    test(`${key}: ${which}`, { timeout: 500_000 }, async (t) => {
      const design = pair[which]();
      const report = checkConfig(design);
      const said = types.map((one) => String(report.types.get(entity(one))));
      await withConfigWorld(
        `config-worked-${String(at)}-${which}`,
        design,
        hireRelease(design),
        async (world) => {
          const does = presses(
            world,
            new ConfigDriver(world, design, report, true),
          );
          const made = new Map<string, string>();
          const no: string[] = [];
          const refused: string[] = [];
          for (const one of press(which)) {
            let answer: string;
            if ('make' in one) {
              const { recordId, said: got } = await does.make(
                one.make,
                {
                  ...(one.make.endsWith('_lines') ? { line_number: '1' } : {}),
                  ...(one.values as Record<string, string> | undefined),
                },
                Object.fromEntries(
                  Object.entries(one.links ?? {}).map(([name, to]) => [
                    name,
                    made.get(to)!,
                  ]),
                ),
              );
              made.set(one.make, recordId);
              answer = got;
            } else
              answer = await does.press(
                one.on,
                `${one.on}_${one.press}`,
                made.get(one.of)!,
                { reviewed: steps(design, one.on) },
              );
            t.diagnostic(`${JSON.stringify(one)}: ${answer.slice(0, 400)}`);
            if (answer === 'succeeded') continue;
            no.push(answer);
            if ('press' in one)
              refused.push(operation(`${one.on}_${one.press}`));
          }
          t.diagnostic(`the check: ${said.join(', ')}`);
          assert.equal(no.length > 0, which === 'wrong', no.join('\n'));
          if (which === 'wrong')
            // Where it goes on another way, that way is given, and pressed by
            // `config-ways.proof.ts`; here it is said when it is refused.
            assert.ok(
              said.some((one) => one !== 'holds') ||
                report.hints.some(({ subject }) => refused.includes(subject)),
              said.join(', '),
            );
        },
      );
    });
  }
