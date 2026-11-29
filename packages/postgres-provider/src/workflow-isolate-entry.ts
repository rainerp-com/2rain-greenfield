import { Socket } from 'node:net';
import { createInterface } from 'node:readline';
import { parentPort, workerData } from 'node:worker_threads';

import type * as Evaluator from './workflow-isolate-worker.js';
import type { WorkflowStepInput } from './workflow-isolate-worker.js';

// Both the source entry and the installed JS-only jail resolve their own engine.
const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
const { evaluateWorkflowStep }: typeof Evaluator = await import(
  `./workflow-isolate-worker.${extension}`
);

if (parentPort) {
  const port = parentPort;
  const outcome = await evaluateWorkflowStep(
    workerData.step as WorkflowStepInput,
    () => port.postMessage({ kind: 'ready' }),
    workerData.engine as string,
  );
  port.postMessage({ kind: 'outcome', outcome });
} else {
  const ipc = new Socket({
    fd: 3,
    allowHalfOpen: true,
    readable: true,
    writable: true,
  });
  const lines = createInterface({ input: ipc });
  for await (const line of lines) {
    const outcome = await evaluateWorkflowStep(
      JSON.parse(line) as WorkflowStepInput,
      () => ipc.write('{"kind":"ready"}\n'),
    );
    ipc.write(JSON.stringify({ kind: 'outcome', outcome }) + '\n');
    break; // A process which has seen step data is spent.
  }
  lines.close();
  ipc.end();
}
