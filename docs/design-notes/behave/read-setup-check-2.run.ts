/** READ-SETUP-CHECK-2: `build` only compiles; else what the check says. */
import { checkConfig } from '../../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../../../test/helpers/company-rule-fixture.js';
import { entity } from '../../../test/helpers/config-made-up.js';
import { DESIGNS } from './read-setup-check-2.designs.js';

const [only = '', build] = process.argv.slice(2);
for (const design of DESIGNS.filter(({ key }) => key.startsWith(only)))
  for (const which of ['wrong', 'right'] as const) {
    if (!design[which]) continue;
    const name = `${design.key} | ${which}`;
    let made;
    try {
      made = design[which]();
      if (build) hireRelease(made[0]);
    } catch (error) {
      console.log(`${name} | CANNOT BE BUILT: ${(error as Error).message.slice(0, 700)}`);
      continue;
    }
    if (build) {
      console.log(`${name} | builds`);
      continue;
    }
    const report = checkConfig(...made);
    const said = design.types.map(
      (one) => `${one} ${String(report.types.get(entity(one)))}`,
    );
    console.log(`${name} | ${said.join(', ')}`);
    const about = (one: unknown) =>
      design.types.some((t) =>
        JSON.stringify(one).includes(`custom_${t}`),
      );
    for (const one of report.findings.filter(about))
      console.log(`    ${one.answer} ${one.question}: ${one.story}`);
    for (const one of report.hints.filter(about))
      console.log(`    hint: ${one.story}`);
    for (const t of design.types) {
      const waiting = report.waiting.get(entity(t));
      if (waiting) console.log(`    ${t} waits: ${waiting.join(', ')}`);
    }
  }
