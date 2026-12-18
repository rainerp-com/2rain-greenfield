import { performance } from 'node:perf_hooks';
import { parentPort, workerData } from 'node:worker_threads';

import type * as QuickJS from 'quickjs-emscripten';

/**
 * SANDBOXED-LOGIC-1: one evaluation of one logic block in a fresh QuickJS
 * context with a fixed WASM memory, a 4 MiB guest heap, a bounded stack and a
 * CPU deadline. The guest keeps only the pure language globals (no clock, no
 * randomness, no host object of any kind); it receives a deep-frozen copy of
 * its projected input and its result leaves only as canonical JSON.
 */
const data = workerData as {
  readonly cpuMs: number;
  readonly engine: string;
  readonly executable: string;
  readonly input: string;
  readonly maximumOutputBytes: number;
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
        if (depth > 8) throw rejectOutput;
        if (value === null || typeof value === 'boolean') return stringify(value);
        if (typeof value === 'string') return quote(value);
        if (typeof value === 'number' && isInteger(value) && !is(value, -0)) return stringify(value);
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

      const input = deepFreeze(parse(${JSON.stringify(input)}));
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
      if (encoded.length > ${data.maximumOutputBytes}) return '{"kind":"invalid-output"}';
      return '{"kind":"done","output":' + stringify(encoded) + '}';
    })();
  `;
}

function newGuestRuntime(): QuickJS.QuickJSRuntime {
  const created = isolate.newRuntime();
  created.setMemoryLimit(4 * 1024 * 1024);
  created.setMaxStackSize(256 * 1024);
  return created;
}

// fix-243: V8 compiles the engine's WASM functions on their first call, which
// on a slow runner took most of the guest's CPU window before one guest
// instruction ran. A fixed trivial block runs through the same prelude in a
// separate runtime that is then discarded, before the guest's runtime exists
// and before its clock starts. The guest's runtime, context, limits and
// deadline are exactly as before; no guest code or input reaches the warm-up.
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
    result.value.dispose();
  } finally {
    context.dispose();
    warm.dispose();
  }
}

const runtime = newGuestRuntime();
const guest = runtime.newContext();

try {
  const source = program(data.executable, data.input);
  const deadline = performance.now() + data.cpuMs;
  let interrupted = false;
  runtime.setInterruptHandler(() => {
    interrupted = performance.now() >= deadline;
    return interrupted;
  });
  parentPort!.postMessage({ kind: 'ready' });
  const result = guest.evalCode(source, 'logic-block.js', { type: 'global' });
  let outcome: string;
  if (result.error) {
    // Reading a guest exception can invoke its conversion hooks.
    result.error.dispose();
    outcome = interrupted
      ? '{"kind":"cpu-limit"}'
      : '{"kind":"execution-failed"}';
  } else {
    try {
      outcome =
        interrupted || performance.now() >= deadline
          ? '{"kind":"cpu-limit"}'
          : guest.getString(result.value);
    } finally {
      result.value.dispose();
    }
  }
  parentPort!.postMessage({ kind: 'outcome', outcome });
} finally {
  guest.dispose();
  runtime.dispose();
}
