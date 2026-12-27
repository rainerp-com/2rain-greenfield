import { parentPort, workerData } from 'node:worker_threads';

import type * as QuickJS from 'quickjs-emscripten';

/**
 * SANDBOXED-LOGIC-1: one evaluation of one logic block in a fresh QuickJS
 * context with a fixed WASM memory, a guest heap of 4 MiB (12 MiB for a
 * company's own query or drawing, CODE-READ-1), a bounded stack and
 * an instruction budget (SANDBOXED-LOGIC-2; it replaced a wall-clock CPU
 * deadline that a loaded host could hit with a trivial block). The guest keeps only the pure language globals (no clock, no
 * randomness, no host object of any kind); it receives a deep-frozen copy of
 * its projected input and its result leaves only as canonical JSON.
 */
const data = workerData as {
  readonly instructionBudget: number;
  readonly engine: string;
  readonly executable: string;
  readonly input: string;
  readonly heapBytes: number;
  readonly maximumOutputBytes: number;
  readonly overSize: 'invalid-output' | 'too-large';
  /** How deep plain values may be nested on their way out. */
  readonly maximumDepth: number;
};

const { newQuickJSWASMModule, newVariant, RELEASE_SYNC }: typeof QuickJS =
  await import(data.engine);
const pageCount = 256;
const memory = new WebAssembly.Memory({
  initial: pageCount,
  maximum: pageCount,
});
const isolate = await newQuickJSWASMModule(
  newVariant(RELEASE_SYNC, { wasmMemory: memory }),
);
if (isolate.getWasmMemory() !== memory)
  throw new Error('Logic block WASM memory ceiling unavailable');

/** The whole guest program: the sandbox prelude around one executable. */
function program(executable: string, input: string): string {
  return `
    (() => {
      'use strict';
      const world = globalThis;
      const createFunction = Function;
      const keep = new Set([
        'globalThis', 'undefined', 'NaN', 'Infinity',
        'Object', 'Boolean', 'Number', 'String', 'Symbol', 'BigInt',
        'Array', 'Map', 'Set', 'Reflect', 'Iterator', 'JSON', 'Math',
        'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError',
        'EvalError', 'URIError', 'AggregateError', 'parseInt', 'parseFloat',
        'isFinite', 'isNaN',
      ]);
      for (const key of Reflect.ownKeys(world)) {
        if (!keep.has(key) && !Reflect.deleteProperty(world, key)) throw new Error('Guest global could not be removed');
      }
      delete Math.random;
      const functionPrototype = createFunction.prototype;
      delete functionPrototype.constructor;
      delete Object.getPrototypeOf(function* () {}).constructor;
      delete Object.getPrototypeOf(async function () {}).constructor;
      delete Object.getPrototypeOf(async function* () {}).constructor;

      const objectPrototype = Object.freeze(Object.prototype);
      const arrayPrototype = Object.freeze(Array.prototype);
      const freeze = Object.freeze;
      const keys = Reflect.ownKeys;
      const descriptor = Object.getOwnPropertyDescriptor;
      const prototype = Object.getPrototypeOf;
      const array = Array.isArray;
      const isInteger = Number.isSafeInteger;
      const is = Object.is;
      const sort = functionPrototype.call.bind(arrayPrototype.sort);
      const codeUnit = functionPrototype.call.bind(String.prototype.charCodeAt);
      const parse = JSON.parse;
      const stringify = JSON.stringify;
      const rejectOutput = freeze({});

      function deepFreeze(value) {
        if (value !== null && typeof value === 'object') {
          const own = keys(value);
          for (let i = 0; i < own.length; i++) deepFreeze(value[own[i]]);
          freeze(value);
        }
        return value;
      }
      function quote(value) {
        for (let i = 0; i < value.length; i++) {
          const unit = codeUnit(value, i);
          if (unit >= 0xd800 && unit <= 0xdbff) {
            const low = codeUnit(value, ++i);
            if (!(low >= 0xdc00 && low <= 0xdfff)) throw rejectOutput;
          } else if (unit >= 0xdc00 && unit <= 0xdfff) {
            throw rejectOutput;
          }
        }
        return stringify(value);
      }
      function encode(value, depth) {
        if (depth > ${data.maximumDepth}) throw rejectOutput;
        if (value === null || typeof value === 'boolean') return stringify(value);
        if (typeof value === 'string') return quote(value);
        // SANDBOXED-LOGIC-2 (review S4): -0 (Math.round(-0.4), 0 * -1) is 0.
        if (typeof value === 'number' && isInteger(value)) return is(value, -0) ? '0' : stringify(value);
        if (typeof value !== 'object') throw rejectOutput;
        const own = keys(value);
        if (array(value)) {
          if (own.length !== value.length + 1) throw rejectOutput;
          let result = '[';
          for (let index = 0; index < value.length; index++) {
            const property = descriptor(value, index);
            if (!property || !('value' in property)) throw rejectOutput;
            result += (index ? ',' : '') + encode(property.value, depth + 1);
          }
          return result + ']';
        }
        const parent = prototype(value);
        if (parent !== objectPrototype && parent !== null) throw rejectOutput;
        for (let index = 0; index < own.length; index++) {
          if (typeof own[index] !== 'string') throw rejectOutput;
        }
        sort(own);
        let result = '{';
        for (let index = 0; index < own.length; index++) {
          const key = own[index];
          const property = descriptor(value, key);
          if (!property.enumerable || !('value' in property)) throw rejectOutput;
          result += (index ? ',' : '') + quote(key) + ':' + encode(property.value, depth + 1);
        }
        return result + '}';
      }

      // The hardening above is the platform's; only what follows is metered.
      return () => {
        let input;
        try {
          input = deepFreeze(parse(${JSON.stringify(input)}));
        } catch (error) {
          return '{"kind":"execution-failed"}';
        }
        let output;
        try {
          const compute = createFunction(${JSON.stringify(`'use strict';\n${executable}\nreturn compute;`)})();
          output = compute(input);
        } catch (error) {
          return '{"kind":"execution-failed"}';
        }
        let encoded;
        try {
          encoded = encode(output, 0);
        } catch (error) {
          return '{"kind":"invalid-output"}';
        }
        // UTF-16 units never exceed UTF-8 bytes; the host counts the bytes.
        if (encoded.length > ${data.maximumOutputBytes}) return '{"kind":"${data.overSize}"}';
        return '{"kind":"done","output":' + stringify(encoded) + '}';
      };
    })();
  `;
}

function newGuestRuntime(): QuickJS.QuickJSRuntime {
  const created = isolate.newRuntime();
  created.setMemoryLimit(data.heapBytes);
  created.setMaxStackSize(256 * 1024);
  return created;
}

// fix-243: V8 compiles the engine's WASM functions on their first call, which
// on a slow runner took much of an evaluation's time before one guest
// instruction ran. A fixed trivial block runs through the same prelude in a
// separate runtime that is then discarded, before the guest's runtime exists.
// The guest's runtime, context, limits and instruction budget are its own; no
// guest code or input reaches the warm-up, and the warm-up spends no budget.
{
  const warm = newGuestRuntime();
  const context = warm.newContext();
  try {
    const result = context.evalCode(
      program(
        'function compute(input) { return { warm: input.rate }; }',
        '{"rate":1}',
      ),
      'logic-block-warm.js',
      { type: 'global' },
    );
    if (result.error) {
      result.error.dispose();
      throw new Error('Logic block engine warm-up failed');
    }
    const ran = context.callFunction(result.value, context.undefined);
    result.value.dispose();
    if (ran.error) {
      ran.error.dispose();
      throw new Error('Logic block engine warm-up failed');
    }
    ran.value.dispose();
  } finally {
    context.dispose();
    warm.dispose();
  }
}

const runtime = newGuestRuntime();
const guest = runtime.newContext();

try {
  const source = program(data.executable, data.input);
  // SANDBOXED-LOGIC-2: the limit is an instruction budget, not a clock.
  // QuickJS calls the interrupt handler after a fixed count of guest
  // operations, so counting those calls meters guest work alone: a loaded
  // host never refuses a trivial block, and a block that fits the budget fits
  // it on every run. The parent's wall-clock watchdog stays as the backstop.
  let ticks = 0;
  let metering = false;
  let interrupted = false;
  runtime.setInterruptHandler(() => {
    if (metering) ticks += 1;
    interrupted = ticks > data.instructionBudget;
    return interrupted;
  });
  parentPort!.postMessage({ kind: 'ready' });
  const prepared = guest.evalCode(source, 'logic-block.js', { type: 'global' });
  let outcome: string;
  if (prepared.error) {
    prepared.error.dispose();
    outcome = '{"kind":"execution-failed"}';
  } else {
    metering = true;
    const result = guest.callFunction(prepared.value, guest.undefined);
    metering = false;
    prepared.value.dispose();
    if (result.error) {
      // Reading a guest exception can invoke its conversion hooks.
      result.error.dispose();
      outcome = interrupted
        ? '{"kind":"cpu-limit"}'
        : '{"kind":"execution-failed"}';
    } else {
      try {
        outcome = interrupted
          ? '{"kind":"cpu-limit"}'
          : guest.getString(result.value);
      } finally {
        result.value.dispose();
      }
    }
  }
  parentPort!.postMessage({ kind: 'outcome', outcome });
} finally {
  guest.dispose();
  runtime.dispose();
}
