/** READ-SETUP-CHECK-1: what the check says of each pair, and why. */
import { checkConfig } from '../../../packages/canonical-model/src/config-check.js';
import { entity } from '../../../test/helpers/config-made-up.js';
import { PAIRS } from './read-setup-check-1.designs.js';

const only = process.argv[2];
for (const pair of PAIRS.filter(({ key }) => !only || key.startsWith(only)))
  for (const which of ['wrong', 'right'] as const) {
    let made;
    try {
      made = pair[which]();
    } catch (error) {
      const said = /"message":"(.*?)"/u.exec((error as Error).message)?.[1];
      console.log(`${pair.key} | ${which} | Customize refuses it: ${said ?? ''}`);
      continue;
    }
    const report = checkConfig(...made);
    const ids = pair.types.map(entity);
    const said = pair.types.map(
      (one) => `${one} ${String(report.types.get(entity(one)))}`,
    );
    console.log(`${pair.key} | ${which} | ${said.join(', ')}`);
    for (const one of report.findings)
      if (ids.some((id) => one.entityId === id || JSON.stringify(one).includes(id.split(':')[1]!.slice(7))))
        console.log(`    ${one.answer} ${one.question} ${one.block}: ${one.story}`);
    for (const [id, labels] of report.waiting)
      if (ids.includes(id)) console.log(`    waiting: ${labels.join(', ')}`);
  }
