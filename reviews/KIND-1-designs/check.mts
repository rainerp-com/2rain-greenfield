/** What the check says of the ten designs. `node --import tsx <this>`. */
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { designOf, entity } from '../../test/helpers/config-made-up.js';
import { DESIGNS } from './designs.mjs';

for (const { key, types, patches } of DESIGNS) {
  const { types: said, findings } = checkConfig(designOf(patches()));
  console.log(`\n${key}`);
  for (const one of types)
    console.log(`  ${one}: ${String(said.get(entity(one)))}`);
  const own = new Set(types.map(entity));
  for (const { answer, question, block, entityId, story } of findings)
    if (entityId !== undefined && own.has(entityId))
      console.log(`    ${answer}/${question}/${block}: ${story}`);
}
