/**
 * READ-PARTS-1-S1: each box, link and answer of a design, one by one, as a part of
 * its own. What the design in use still says of things that went with it, and no
 * place is named. node --import tsx <this> <design.json> <shard> <of>
 */
import { readFileSync } from 'node:fs';
import { usedOf } from '../../packages/canonical-model/src/parts-away.js';

type Row = Record<string, any>;
const [file, shard = '0', of = '1'] = process.argv.slice(2);
const design = JSON.parse(readFileSync(file!, 'utf8')) as Row;
/** Every string with its generic paths; rows that say who they are. */
const gather = (root: unknown) => {
  const at = new Map<string, Set<string>>();
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      const has = at.get(value);
      if (has) has.add(path);
      else at.set(value, new Set([path]));
    } else if (Array.isArray(value)) for (const one of value) walk(one, `${path}[]`);
    else if (value && typeof value === 'object')
      for (const [key, one] of Object.entries(value)) walk(one, path ? `${path}.${key}` : key);
  };
  const { partsAway: _1, impactAnalyses: _2, ...rest } = root as Row;
  walk(rest, '');
  return at;
};
const before = gather(design);
/** A place where a thing says its own name. */
const DEFINES =
  /(?:views\[\]\.viewId|columns\[\]\.columnId|fields\[\]\.columnId|filters\[\]\.filterId|actions\[\]\.actionId|selections\[\]\.selectionId|ules\[\]\.ruleId|blocks\[\]\.\w+Id)$/u;
const things: [string, Row][] = [
  ...design.fields.filter((f: Row) => f.lifecycle !== 'retired').map((f: Row) => [f.fieldId, { boxes: [{ fieldId: f.fieldId, entityId: f.entity.targetId }], choices: [] }]),
  ...design.relations.filter((f: Row) => f.lifecycle !== 'retired').map((f: Row) => [f.relationId, { boxes: [{ relationId: f.relationId, entityId: f.sourceEntity.targetId }], choices: [] }]),
  ...design.fields.flatMap((f: Row) => (f.fieldType?.options ?? []).map((o: Row) => [o.optionId, { boxes: [], choices: [{ fieldId: f.fieldId, optionId: o.optionId }] }])),
] as [string, Row][];
const out = new Map<string, string[]>();
const told = (key: string, id: string) => out.set(key, [...(out.get(key) ?? []), id]);
let tried = 0, free = 0;
things.forEach(([id, part], index) => {
  if (index % Number(of) !== Number(shard)) return;
  tried += 1;
  const { design: used, still } = usedOf({ ...design, partsAway: [{ partId: 'made.up:part.x', label: 'X', ...part }] });
  if (still.length) return;
  free += 1;
  const after = gather(used);
  // 1. The ID itself, whole or inside a longer text.
  for (const [text, paths] of after)
    if (text.includes(id) && !/^(?:roleReads)/u.test([...paths][0]!))
      if (text === id) for (const p of paths) told(`ITSELF ${p}`, id);
      else if (!/[a-z0-9_]/u.test(text[text.indexOf(id) + id.length] ?? ' ')) for (const p of paths) told(`INSIDE ${p}`, id);
  // 2. A name whose own row went, and which is still said elsewhere.
  for (const [text, paths] of before) {
    const now = after.get(text);
    if (!now || now.size === paths.size) continue;
    const went = [...paths].filter((p) => !now.has(p) && DEFINES.test(p));
    if (went.length && !text.includes(' ') && text.includes(':')) told(`WENT ${went.join(',')} STILL ${[...now].join(',')}`, id + ' -> ' + text);
  }
});
console.log(JSON.stringify({ tried, free, found: [...out].map(([k, v]) => [k, v.length, v.slice(0, 2)]) }));
