/**
 * CODE-ROOM-1: what stands around an isolate program in a room. The program is
 * the very file that runs as a thread in the local demo; here it finds the
 * thread's two names in this module (`code-room-walls.ts` turns its import).
 *
 * A room is made ready before anybody asks: it loads the engine and lets a fixed
 * line run through it, on an engine memory of its own that no question ever
 * meets. Then it says so, and waits for its one question.
 */

import { say, theQuestion } from './code-room-pipe.mjs';

// Not by import: that would open the standard input for itself.
const { process } = globalThis;

const engine = process.argv[2];
const { newQuickJSWASMModule, newVariant, RELEASE_SYNC } = await import(engine);
// Held for as long as the room stands, so that its compiled code is used again.
export const warmed = await newQuickJSWASMModule(
  newVariant(RELEASE_SYNC, {
    wasmMemory: new globalThis.WebAssembly.Memory({
      initial: 256,
      maximum: 256,
    }),
  }),
);
{
  const context = warmed.newContext();
  const text = context.unwrapResult(
    context.evalCode(
      `(() => { 'use strict';
        const f = new Function("return (i) => ({ a: [i.n, 'x'].map(String).sort() });")();
        const o = Object.freeze(f(JSON.parse('{"n":1}')));
        return JSON.stringify(Reflect.ownKeys(o).concat(o.a)); })()`,
    ),
  );
  context.getString(text);
  text.dispose();
  context.dispose();
}
say('w');

export const workerData = { ...theQuestion(), engine };
export const parentPort = {
  postMessage(message) {
    if (message.kind === 'ready') say('b');
    else say('o', message.outcome);
  },
};
