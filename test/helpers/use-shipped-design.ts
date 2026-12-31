/** BOOKS-PARTS-1: a test whose FIRST import is this one runs on the application
 * as a new company gets it, without a part of any engine. */
const marked = globalThis as unknown as Record<symbol, unknown>;
marked[Symbol.for('north-star.test.books-design')] = false;
if (process.env.NODE_OPTIONS)
  process.env.NODE_OPTIONS = process.env.NODE_OPTIONS.split(' ')
    .filter((one) => !one.includes('use-books-design'))
    .join(' ');
