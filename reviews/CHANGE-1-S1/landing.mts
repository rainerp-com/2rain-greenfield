/** READ-CHANGE-1-S1: a live design that has a box put away, made on by the code
 * before and after the landing. ... landing.mts <root of a checkout> */
import { pathToFileURL } from 'node:url';
const at = (p: string) => import(pathToFileURL(`${process.argv[2]!}/${p}`).href);
const { applyCustomizationPatches, CustomizationPatchSchema } = await at('packages/customization/src/index.ts');
const { firstPartyAuthored } = await at('test/helpers/customization-fixture.ts');
const Z = 'northstar.app:entity.custom_zorble';
const run = (d: any, p: any[]) => { const r = applyCustomizationPatches(d, p.map((x) => CustomizationPatchSchema.parse(x))); if (r.status !== 'applied') throw new Error(JSON.stringify(r).slice(0, 300)); return r.authored as any; };
const made = run(firstPartyAuthored, [{ kind: 'addRecordType', label: 'Zorble', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] }, { kind: 'addField', entity: Z, field: { label: 'Gone', type: 'text' } }]);
const gone = 'northstar.app:field.custom_zorble_gone';
const live = structuredClone(made); live.fields.find((f: any) => f.fieldId === gone).lifecycle = 'retired';
for (const s of live.surfaces) { const strip = (v: any): any => Array.isArray(v) ? v.filter((x) => !JSON.stringify(x).includes(gone)).map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)])) : v; if (String(s.surfaceId).includes('zorble')) Object.assign(s, strip(s)); }
const pages = (d: any) => d.surfaces.filter((s: any) => JSON.stringify(s).includes(gone)).map((s: any) => s.surfaceId).join(',') || 'nowhere';
console.log('before: the put-away box stands', pages(live));
console.log('lines are added later: it stands', pages(run(live, [{ kind: 'addLineTable', entity: Z, label: 'Parts', fields: [{ label: 'Name', type: 'text', required: true }] }])));
