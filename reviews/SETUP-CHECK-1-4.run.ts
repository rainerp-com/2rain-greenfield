/**
 * READ-SETUP-CHECK-4: runs the designs beside it. From the root:
 *   node --import tsx reviews/SETUP-CHECK-1-4.run.ts build [U01 ...]
 *   node --import tsx reviews/SETUP-CHECK-1-4.run.ts check [U01 ...]
 *   node --import tsx reviews/SETUP-CHECK-1-4.run.ts press U01 U02:wrong ...
 * `build`: do Customize and the compiler take it (the check is not run);
 * `press` wants PostgreSQL as `test/postgres` does. Nothing is asserted, every
 * answer is printed.
 */
import { randomUUID } from 'node:crypto';

import { checkConfig } from '../packages/canonical-model/src/config-check.js';
import { physicalNameFor } from '../packages/compiler/src/storage.js';
import { COMPANY } from '../test/agent/agent-world.js';
import { hireRelease } from '../test/helpers/company-rule-fixture.js';
import {
  entity,
  field,
  operation,
  relation,
} from '../test/helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld } from '../test/helpers/config-world.js';
import { DESIGNS, type Does, type Which } from './SETUP-CHECK-1-4.designs.js';

const [mode = 'check', ...only] = process.argv.slice(2);
const short = (said: string) =>
  /"(?:refusal|refused|message|sentence|stopped|code)":.*/u
    .exec(said)?.[0]
    .slice(0, 260) ??
  (said.length > 400 ? `${said.slice(0, 60)} … ${said.slice(-300)}` : said);

const press = async (
  key: string,
  which: Which,
  made: ReturnType<(typeof DESIGNS)[number]['right']>,
  does: readonly Does[],
) => {
  const [design, more] = made;
  const out = [`${key} | ${which}`];
  await withConfigWorld(
    `reader4-${key.slice(0, 3).toLowerCase()}-${which}`,
    design,
    hireRelease(design),
    async (at) => {
      const driver = new ConfigDriver(at, design, checkConfig(design, more));
      const records = new Map<string, string>();
      const idsOf = async (type: string) =>
        (
          await at.pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', entity(type))}`,
          )
        ).rows.map(({ id }) => id);
      // The release leaves records of its own trial there.
      const before = new Map<string, readonly string[]>();
      for (const type of new Set(
        does.map((one) => ('make' in one ? one.make : one.on)),
      ))
        before.set(type, await idsOf(type));
      for (const one of does) {
        const run = one.by
          ? at.people.get(`somebody with the role “${one.by}”`)!
          : driver.owner();
        const named = (values: object, of: string, id: typeof field) =>
          Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              id(`${of}_${name}`),
              value as string,
            ]),
          );
        let said: string;
        try {
          if ('make' in one) {
            const recordId = randomUUID();
            const input = {
              recordId,
              legalEntityId: COMPANY,
              values: named(
                {
                  ...(one.make.endsWith('_lines')
                    ? { line_number: '1' }
                    : { name: 'A name' }),
                  ...one.values,
                },
                one.make,
                field,
              ),
              relations: named(
                Object.fromEntries(
                  Object.entries(one.links ?? {}).map(([name, to]) => [
                    name,
                    records.get(to),
                  ]),
                ),
                one.make,
                relation,
              ),
            };
            records.set(one.as ?? one.make, recordId);
            said = await driver.invoke(
              run,
              operation(`${one.make}_create`),
              input,
              false,
            );
          } else {
            const type = one.on;
            // What a button made has no name of ours: it is the only one.
            const recordId =
              records.get(one.of ?? type) ??
              (await idsOf(type)).find(
                (id) =>
                  !before.get(type)!.includes(id) &&
                  ![...records.values()].includes(id),
              ) ??
              '';
            const { revision } = await at.world.read(
              `custom_${type}`,
              recordId,
            );
            const input = { recordId, expectedRevision: revision };
            const linked =
              'edit' in one
                ? Object.keys(one.edit).find((name) => name.startsWith('link '))
                : undefined;
            if (linked && 'edit' in one)
              said = await driver.setLink(
                run,
                entity(type),
                relation(`${type}_${linked.slice(5)}`),
                recordId,
                records.get(String(one.edit[linked]))!,
              );
            else if ('edit' in one)
              said = await driver.invoke(
                run,
                operation(`${type}_update`),
                { ...input, patch: named(one.edit, type, field) },
                false,
              );
            else {
              const does = /_generate$|^archive$/u.test(one.press)
                ? one.press
                : `action_${one.press}`;
              const id = operation(`${type}_${does}`);
              // Only an action with a step on it is read first.
              const reviewed = (
                design.stateMachines as {
                  transitions: { transitionId: string }[];
                }[]
              ).some(({ transitions }) =>
                transitions.some(
                  (move) =>
                    move.transitionId.endsWith(
                      `transition.custom_${type}_${one.press}`,
                    ) && 'linkedSteps' in move,
                ),
              );
              const yes = one.yes;
              said = yes
                ? ((await driver.approve(
                    { actId: id } as never,
                    input,
                    `somebody with the role “${String(one.by)}”`,
                    [at.people.get(`somebody with the role “${yes}”`)!],
                  )) ??
                  `the yes was given; ${await driver.invoke(run, id, input, reviewed)}`)
                : await driver.invoke(run, id, input, reviewed);
            }
          }
        } catch (error) {
          said = `THROWN ${(error as Error).message}`;
        }
        out.push(`    ${JSON.stringify(one)}: ${short(said)}`);
      }
    },
  );
  return out.join('\n');
};

const main = async () => {
  for (const one of DESIGNS)
    for (const which of ['wrong', 'right'] as const) {
      const name = one.key.slice(0, 3);
      if (
        !one[which] ||
        (only.length &&
          !only.includes(name) &&
          !only.includes(`${name}:${which}`))
      )
        continue;
      let made;
      try {
        made = one[which]();
        if (mode === 'build') hireRelease(made[0]);
      } catch (error) {
        console.log(
          `${one.key} | ${which} | CANNOT BE BUILT: ${(error as Error).message.slice(0, 900)}`,
        );
        continue;
      }
      if (mode === 'build') console.log(`${one.key} | ${which} | builds`);
      else if (mode === 'press')
        console.log(
          await press(one.key, which, made, one.press(which)).catch(
            (error: Error) =>
              `${one.key} | ${which} | COULD NOT BE TRIED: ${error.message.slice(0, 600)}`,
          ),
        );
      else {
        const report = checkConfig(...made);
        console.log(
          `${one.key} | ${which} | ${one.types
            .map((type) => `${type} ${String(report.types.get(entity(type)))}`)
            .join(', ')}`,
        );
        const about = (thing: unknown) =>
          one.types.some((type) =>
            JSON.stringify(thing).includes(`custom_${type}`),
          );
        for (const found of report.findings.filter(about))
          console.log(`    ${found.answer} ${found.question}: ${found.story}`);
        for (const hint of report.hints.filter(about))
          console.log(`    hint: ${hint.story}`);
      }
    }
};
void main().then(() => process.exit(0));
