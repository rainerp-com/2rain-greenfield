/**
 * CUSTOMIZE-OPEN-1: how long Customize works on a company's own definition,
 * by part, for a company with 1, 5 and 10 owner-built record types. No
 * database and no browser; run it on a quiet machine (about half a minute):
 *
 *   node --import tsx scripts/dev/customize-open-timing.ts
 */
import { readFileSync } from 'node:fs';
import {
  canonicalize,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizableRecordTypes,
  draftLinkedDocument,
  moveApprovalTargets,
  parseCustomizationPatch,
  priceRuleTargets,
  recordAdditionOffers,
  refundReferenceTargets,
  releaseAuthored,
  staffLineReferenceTargets,
  staffSettlementTargets,
} from '../../packages/customization/src/index.js';

type Authored = Record<string, unknown>;
const type = (local: string) => 'northstar.app:entity.' + local;

/** "New record with lines", as the form drafts it; the first three take stock. */
function drafted(authored: Authored, name: string, stock: boolean) {
  const change = parseCustomizationPatch(
    draftLinkedDocument(authored, type('location'), name, 'exactDecimal', {
      headerReference: { target: type('party'), label: 'Customer' },
      reference: { target: type('item'), label: 'Product' },
      columns: [{ label: 'Charge', format: 'money' }],
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      ...(stock && { stock: 'demandAndTakeWithCost' as const }),
    }),
  );
  if (change.status !== 'parsed') throw new Error(name + ' does not parse');
  const applied = applyCustomizationPatches(
    authored,
    [change.patch],
    undefined,
    true,
  );
  if (applied.status !== 'applied') throw new Error(applied.message);
  return applied.authored as Authored;
}

function timed<T>(parts: Record<string, number>, part: string, work: () => T) {
  const start = performance.now();
  const value = work();
  parts[part] = Math.round(performance.now() - start);
  return value;
}

function opening(bytes: Uint8Array) {
  const ms: Record<string, number> = {};
  const definition = timed(ms, 'parse', () =>
    parseNormalizedApplicationPackageJson(bytes),
  );
  timed(ms, 'record types', () =>
    customizableRecordTypes(
      definition as unknown as Parameters<typeof customizableRecordTypes>[0],
    ),
  );
  const authored = timed(ms, 'projection', () => releaseAuthored(definition));
  const links = timed(ms, 'links', () => staffLineReferenceTargets(authored));
  timed(ms, 'settlements', () => staffSettlementTargets(definition, links));
  timed(ms, 'add to a type', () =>
    links.map(({ target }) => recordAdditionOffers(authored, target)),
  );
  timed(ms, 'refund', () => refundReferenceTargets(authored));
  timed(ms, 'approval', () => moveApprovalTargets(definition));
  timed(ms, 'price rule', () =>
    priceRuleTargets(authored, new Set(links.map(({ target }) => target))),
  );
  return { total: Object.values(ms).reduce((a, b) => a + b, 0), ...ms };
}

let authored = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
const table: Record<string, Record<string, number>> = {};
for (let built = 1; built <= 10; built += 1) {
  authored = drafted(authored, 'Order ' + 'ABCDEFGHIJ'[built - 1]!, built <= 3);
  if (![1, 5, 10].includes(built)) continue;
  const bytes = Buffer.from(
    canonicalize(
      normalizeApplicationPackage(
        authored as unknown as Parameters<
          typeof normalizeApplicationPackage
        >[0],
      ),
    ),
  );
  table[`${String(built)} types, first opening (ms)`] = opening(bytes);
  table[`${String(built)} types, second opening (ms)`] = opening(bytes);
  table[`${String(built)} types, preview (ms)`] = {
    total: timed({}, '', () => {
      const definition = parseNormalizedApplicationPackageJson(bytes);
      const start = performance.now();
      drafted(releaseAuthored(definition), 'Preview', built <= 3);
      return Math.round(performance.now() - start);
    }),
  };
}
console.table(table);
