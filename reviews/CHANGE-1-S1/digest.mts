/** Every kind's worked case: made one by one, and replayed on a next version; digests. */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const root = process.argv[2]!; const [shard, shards] = process.argv.slice(3).map(Number) as [number, number];
const at = (p: string) => import(pathToFileURL(`${root}/${p}`).href);
const { changeKindBase, changeKindCases } = await at('test/helpers/change-kind-cases.ts');
const { applyCustomizationPatches, CustomizationPatchSchema } = await at('packages/customization/src/index.ts');
const { replayCustomizationPatches } = await at('packages/customization/src/upgrade-replay.ts');
const { canonicalizeNormalized, normalizeApplicationPackage } = await at('packages/canonical-model/src/index.ts');
const h = (d: unknown) => { try { return createHash('sha256').update(canonicalizeNormalized(normalizeApplicationPackage(d)).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{64}/gu, '*')).digest('hex').slice(0, 16); } catch (e) { return 'X ' + String((e as Error).message).slice(0, 80); } };
for (const [i, [kind, one]] of Object.entries(changeKindCases as Record<string, any>).entries()) {
  if (i % shards !== shard || kind === 'declareLiveChange') continue;
  const source = one.source ?? changeKindBase;
  const chain = [...(one.prefix ?? []), one.change].map((p: unknown) => CustomizationPatchSchema.parse(p));
  const a = applyCustomizationPatches(source, chain);
  const origins = chain.map((_: unknown, n: number) => ({ patchId: `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`, differentBase: true, ...(n === 0 && { parent: source }) }));
  const r = replayCustomizationPatches(source, chain, origins);
  console.log(kind, a.status === 'applied' ? h(a.authored) : a.status, r.status === 'applied' ? h(r.authored) : r.status);
}
