/**
 * The design a test is running on: the application as it ships, or, in a test
 * that asked for it with `use-orders-design`, the frozen design of before the
 * built-in orders went. For helpers that both kinds of test share.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withAllParts } from './books-design.js';
import { composedApplicationDefinition as shipped } from '../../packages/domain/src/app/builder.js';

export { APPLICATION_NAMESPACE } from '../../packages/domain/src/app/builder.js';

const FROZEN = 'test/fixtures/orders-design/app.authored.json';

/** The application as it ships, whatever design the test runs on. */
export const shippedApplication = (): Record<string, unknown> =>
  JSON.parse(JSON.stringify(shipped())) as Record<string, unknown>;

export function composedApplicationDefinition(): Record<string, unknown> {
  const asked = (globalThis as unknown as Record<symbol, true | undefined>)[
    Symbol.for('north-star.test.orders-design')
  ];
  return asked
    ? (JSON.parse(
        readFileSync(
          resolve(process.env.NORTH_STAR_TEST_ROOT ?? '.', FROZEN),
          'utf8',
        ),
      ) as Record<string, unknown>)
    : (globalThis as unknown as Record<symbol, unknown>)[
          Symbol.for('north-star.test.books-design')
        ] === true
      ? withAllParts(shippedApplication())
      : shipped();
}
