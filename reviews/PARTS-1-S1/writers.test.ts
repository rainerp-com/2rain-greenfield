/** READ-PARTS-1-S1: the types that database functions write, against the list. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { confirmedFactEntities } from '../../packages/canonical-model/src/custody.js';
import { writersOf } from '../../packages/canonical-model/src/row-writers.js';
const S = process.env.DESIGNS!;
type Row = Record<string, any>;
for (const name of ['kite', 'three', 'starter'])
  test(name, () => {
    const d = JSON.parse(readFileSync(`${S}/${name}.json`, 'utf8')) as Row;
    const facts = [...confirmedFactEntities(d)];
    console.log(name, 'custody facts', facts.length, facts.filter((e) => !writersOf(d, e).length));
    const cards = (d.openItems ?? []).filter((o: Row) => JSON.stringify(o).includes('ardCollection')).length;
    console.log(name, 'card', cards, 'open', (d.openItems ?? []).map((o: Row) => o.entityId + ':' + writersOf(d, o.entityId).length).join(' '));
    const free = d.entities.map((e: Row) => e.entityId).filter((e: string) => !writersOf(d, e).length);
    console.log(name, 'free types', free.join(' '));
    const caps = new Map<string, Set<string>>();
    const q = new Map(d.queries.map((x: Row) => [x.queryId, x.sourceEntity?.targetId]));
    for (const o of d.operations) if (o.effect?.kind === 'registeredCapabilityEffect' && o.lifecycle !== 'retired') {
      const t = String(q.get(o.readBack?.targetId)); const k = o.effect.capability.targetId;
      if (!writersOf(d, t).length) caps.set(k, (caps.get(k) ?? new Set()).add(t));
    }
    console.log(name, 'acts on free types', JSON.stringify([...caps].map(([k, v]) => [k, [...v]])));
  });
test('database functions that store a row of a record type', () => {
  const found = readdirSync('db/migrations').filter((n) => /INSERT INTO (?:north_star_module\.%|%s)/u.test(readFileSync(`db/migrations/${n}`, 'utf8')));
  console.log(found.join('\n'));
  assert.ok(found.length);
});
