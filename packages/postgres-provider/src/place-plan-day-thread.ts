/**
 * ROUTES-3C: the plan of a day, looked for in a thread of its own that ends
 * with it. The search counts its steps and reads no clock; the time here only
 * ends a thread that hangs.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

import type {
  DayAsked,
  PlannedDay,
} from '../../canonical-model/src/place-plan-day.js';

/** So many days are planned at once by one server; one more is told so. */
const DAYS_AT_ONCE = 2;
const LONGEST_MS = 30_000;
let planning = 0;
export class DayBusy extends Error {}

export async function plannedDay(asked: DayAsked): Promise<PlannedDay> {
  if (planning >= DAYS_AT_ONCE) throw new DayBusy();
  planning += 1;
  try {
    return await inThread(asked);
  } finally {
    planning -= 1;
  }
}

async function inThread(asked: DayAsked): Promise<PlannedDay> {
  const typescript = import.meta.url.endsWith('.ts');
  const module = new URL(
    './place-plan-day-worker.' + (typescript ? 'ts' : 'js'),
    import.meta.url,
  );
  const options = {
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 384, stackSizeMb: 2 },
    workerData: asked,
  };
  // From source (tests, development) the worker needs the same loader the
  // process has; the built worker is plain JavaScript.
  const worker = typescript
    ? new Worker(
        `import(${JSON.stringify(
          pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm/api'))
            .href,
        )}).then(({ register }) => { register(); return import(${JSON.stringify(module.href)}); })`,
        { ...options, eval: true },
      )
    : new Worker(module, options);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<PlannedDay>((resolve, reject) => {
      timer = setTimeout(() => reject(new DayBusy()), LONGEST_MS);
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', () =>
        reject(new Error('The plan of a day ended without an answer.')),
      );
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
