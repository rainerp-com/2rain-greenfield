/**
 * NUMBER-FREE-1 amendment 2(c)/(d): the committed packages whose reader floors
 * the registry must reproduce: the composed application (app.authored.json),
 * the language-coverage packages (validation, field comparison, calculated
 * display, workflow, layout, line totals, derived chains; the platform module
 * is left out), and the open-item
 * fixture with and without posting and document tax. Each compiles exactly as
 * its own suite compiles it. This file imports nothing from the registry, so
 * the same list ran on the pre-registry base: every release root was
 * byte-identical before and after (docs/execution/packets/NUMBER-FREE-1.md).
 */
import { readFileSync } from 'node:fs';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import type { CompileResult } from '../../packages/compiler/src/index.js';
import { languageCoverageApplicationPackages } from './language-coverage-packages.js';
import { compileRental } from './line-totals-fixture.js';
import { compileOpenItems, openItemAuthored } from './open-item-fixture.js';

type Authored = Record<string, unknown>;

export interface ReaderFloorFixture {
  readonly label: string;
  /** The stored normalized definition bytes, as the fixture's compile reads them. */
  readonly desiredState: Uint8Array;
  readonly compile: () => CompileResult;
}

function normalizedBytes(authored: Authored): Uint8Array {
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: {
      ...(authored.package as Record<string, unknown>),
      provenance: 'firstParty',
    },
  } as never);
  return new TextEncoder().encode(canonicalize(normalized));
}

export function readerFloorFixtures(): readonly ReaderFloorFixture[] {
  const fixtures: ReaderFloorFixture[] = [];
  const app = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
  fixtures.push({
    label: 'apps/web/release/app.authored.json',
    desiredState: normalizedBytes(app),
    compile: () => compileOpenItems(app, []),
  });
  // The platform module is a module, not an application: it compiles in the
  // composed application's own suites.
  const packageId = (authored: Authored) =>
    (authored.package as { packageId?: unknown }).packageId;
  languageCoverageApplicationPackages().forEach((authored, index) => {
    if (packageId(authored as Authored) !== packageId(app)) return;
    fixtures.push({
      label: `language-coverage package ${String(index)}`,
      desiredState: normalizedBytes(authored as Authored),
      // The rental and chain packages carry the rental's own bindings.
      compile: () => {
        const plain = compileOpenItems(authored as Authored, []);
        return plain.status === 'compiled'
          ? plain
          : compileRental(authored as Authored);
      },
    });
  });
  for (const [label, options] of [
    ['open items', {}],
    ['open items with an untaxed posting', { posting: true }],
    ['open items with receivable document tax', { tax: 'receivable' }],
    ['open items with payable document tax', { tax: 'payable' }],
  ] as const) {
    const { authored, bindings } = openItemAuthored(options);
    fixtures.push({
      label,
      desiredState: normalizedBytes(authored),
      compile: () => compileOpenItems(authored, bindings),
    });
  }
  return fixtures;
}
