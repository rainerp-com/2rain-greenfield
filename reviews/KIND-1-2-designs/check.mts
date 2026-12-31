/** What the check says of them. `node --import tsx <this>`. */
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { designOf, entity } from '../../test/helpers/config-made-up.js';
import { DESIGNS } from './designs.mjs';

for (const { key, asks, patches } of DESIGNS) {
  const { types, findings } = checkConfig(designOf(patches()));
  for (const one of asks) {
    console.log(`\n${key}: ${one} ${String(types.get(entity(one)))}`);
    for (const { answer, block, entityId, entityIds, story } of findings)
      if (entityId === entity(one) || entityIds?.includes(entity(one)))
        console.log(`  ${answer} / ${block}: ${story}`);
  }
}
