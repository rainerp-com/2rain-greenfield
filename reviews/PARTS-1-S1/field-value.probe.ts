/** READ-PARTS-1-S1: the old check beside the new one, on values by chance. */
import { fieldValueProblem } from '../../packages/canonical-model/src/field-value.js';
import { old } from './old-value-check.js';
const kinds = ['addressFieldType','booleanFieldType','dateFieldType','dateTimeFieldType','enumFieldType','exactDecimalFieldType','integerFieldType','moneyFieldType','quantityFieldType','textFieldType','timeFieldType'];
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;
const atoms = ['', ' ', 'a', '😀😀', '0', '-0', '1', '-1', '01', '1.0', '1.10', '1.25', '-1.5', '.5', '1.', '1e3', '12345678901234567890', '0.001', '2024-02-29', '2023-02-29', '2027-13-01', '0000-00-00', '12:30:00', '24:00:00', '12:30:00.123', '12:60:00', '2024-02-29T12:30:00Z', '2024-02-29T12:30:00.123Z', '2023-02-29T12:30:00Z', '2024-02-29T12:30:00+14:00', '2024-02-29T12:30:00+14:01', '2024-02-29T12:30:00-00:00', '2024-02-29T12:30:00.123-05:30', 'x:option.a', 'x:option.b', 'true', true, false, 0, 1, 1.5, NaN, null, undefined, [], {}, [1],
  { kind: 'typed', text: '1 Kay' }, { line1: '1 Kay', city: 'Ede', country: 'CA' }, { local: '2024-02-29T12:30', zone: 'America/Toronto' }, { schemaVersion: 'northstar.date-time-value/v1', instant: '2024-02-29T12:30:00.000Z', zone: 'UTC' }];
const str = () => Array.from({ length: Math.floor(Math.random() * 9) }, () => pick([...'0123456789.-:TZ+ a'])).join('');
let n = 0, ok = 0; const differ: unknown[] = []; const per: Record<string, number> = {};
const end = performance.now() + 12_000;
while (performance.now() < end) {
  const field: any = { fieldKind: pick(kinds), bounds: { maximumLength: pick([null, 0, 1, 2, 5]), precision: pick([null, 1, 5, 18]), scale: pick([null, 0, 2]) }, enumOptionIds: pick([[], ['x:option.a']]), temporal: { precision: pick(['millisecond', 'second', null]), timezoneSemantics: pick(['calendarDate', 'localWallTime', 'offsetDateTime', 'utcInstant', null]) }, ...(Math.random() < 0.4 && { allowedTexts: pick([['a'], [], ['1', '']]) }) };
  const value = Math.random() < 0.7 ? pick(atoms) : str();
  const [a, b] = [old(field, value), fieldValueProblem(field, value)];
  n += 1; if (a === null) { ok += 1; per[field.fieldKind] = (per[field.fieldKind] ?? 0) + 1; }
  if (a !== b && differ.length < 5) differ.push([field, value, a, b]);
}
console.log(JSON.stringify({ n, ok, per, differ }));
