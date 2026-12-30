/**
 * SETUP-CHECK-1: every complete design the repository's own walks and starters make,
 * offline. A helper that exports steps (`{ name, draft }`) or a finished design
 * is found by its shape, not by its name, so a new walk is taken in by itself.
 * What cannot stand on the shipped application alone is told, never dropped.
 *
 * `node --import tsx test/helpers/config-designs.ts <folder> [part] [of]`
 * writes each design once (by its bytes) and a list of what was found.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { company, shippedDesign, takeAll } from './starter-rounds.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

type Design = Record<string, unknown>;
export interface FoundDesign {
  readonly name: string;
  readonly hash?: string;
  readonly why?: string;
}
const isSteps = (value: unknown): value is readonly Step[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (one: unknown) =>
      !!one &&
      typeof (one as Step).name === 'string' &&
      typeof (one as Step).draft === 'function',
  );
const isDesign = (value: unknown): value is Design =>
  !!value &&
  typeof value === 'object' &&
  Array.isArray((value as Design).entities) &&
  Array.isArray((value as Design).operations) &&
  Array.isArray((value as Design).stateMachines);

/** The shipped application, and the ready-made company with every step. */
export function shippedDesigns(): readonly (readonly [string, Design])[] {
  const shop = company(DISTRIBUTION_STARTER);
  takeAll(shop);
  return [
    ['shipped application', shippedDesign()],
    ['starter: distribution, every step', shop.design()],
  ];
}

export async function helperDesigns(
  files: readonly string[],
  take: (name: string, design: Design) => void,
  miss: (name: string, why: string) => void,
  /** This export alone. */
  only?: string,
): Promise<void> {
  for (const file of files) {
    let exported: Record<string, unknown>;
    try {
      exported = (await import(
        pathToFileURL(resolve('test/helpers', file)).href
      )) as Record<string, unknown>;
    } catch (error) {
      miss(file, `does not load alone: ${(error as Error).message}`);
      continue;
    }
    for (const [key, value] of Object.entries(exported)) {
      if (only !== undefined && key !== only) continue;
      const name = `${file.replace(/\.ts$/u, '')}#${key}`;
      try {
        if (isSteps(value)) take(name, composeSteps(value).authored);
        else if (isDesign(value)) take(name, value);
        else if (
          typeof value === 'function' &&
          value.length === 0 &&
          /(?:Design|Release)$/u.test(key)
        ) {
          const made: unknown = (value as () => unknown)();
          const design = isDesign(made)
            ? made
            : (made as { authored?: unknown } | null)?.authored;
          if (isDesign(design)) take(name, design);
        }
      } catch (error) {
        miss(name, (error as Error).message.slice(0, 200));
      }
    }
  }
}

/** Designs the repository has itself, for the presses on PostgreSQL. */
export const REAL_DESIGNS = [
  'when-then-steps#WHEN_THEN_STEPS',
  'starting-values-fixture#STARTING_SETUP',
  'step-required-design#REPAIRER',
  'outside-customer-world#crewDesign',
  'link-later-shop#SHOP_STEPS',
  'link-later-shop#CHAIN_STEPS',
  'link-later-shop#CREDIT_STEPS',
  'small-cures-design#KETTLES',
  'credit-frees-rules#ORDER_STEPS',
  'proof-make-price#PRICE_STEPS',
];
export async function realDesign(name: string): Promise<Design> {
  const [file, key] = name.split('#') as [string, string];
  let design: Design | undefined;
  await helperDesigns(
    [`${file}.ts`],
    (found, one) => {
      if (found.endsWith(`#${key}`)) design = one;
    },
    () => undefined,
    key,
  );
  if (!design) throw new Error(`${name} makes no design`);
  return design;
}

async function main(): Promise<void> {
  const [folder, part = '0', of = '1'] = process.argv.slice(2);
  mkdirSync(folder!, { recursive: true });
  const found: FoundDesign[] = [];
  const take = (name: string, design: Design) => {
    const bytes = JSON.stringify(design);
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    writeFileSync(`${folder!}/${hash}.json`, bytes);
    found.push({ name, hash });
  };
  if (part === '0') for (const [name, one] of shippedDesigns()) take(name, one);
  // Only files that name steps, a design or a release of their own; anything
  // that starts a server or a test when it loads is left alone.
  const files = readdirSync('test/helpers')
    .filter((name) => name.endsWith('.ts') && name !== 'config-designs.ts')
    .filter((name) => {
      const text = readFileSync(`test/helpers/${name}`, 'utf8');
      return (
        /export (?:const|function) \w*(?:steps|design|release)\w*/iu.test(
          text,
        ) && !/^(?:await |test\(|describe\()/mu.test(text)
      );
    })
    .filter((_, at) => at % Number(of) === Number(part));
  await helperDesigns(files, take, (name, why) => found.push({ name, why }));
  writeFileSync(
    `${folder!}/found-${part}.json`,
    JSON.stringify(found, null, 1),
  );
  console.log(
    `${String(files.length)} files, ${String(found.filter((o) => o.hash).length)} designs, ${String(found.filter((o) => o.why).length)} not`,
  );
  process.exit(0);
}

if (process.argv[1]?.endsWith('config-designs.ts')) void main();
