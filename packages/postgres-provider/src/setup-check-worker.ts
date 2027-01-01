import { parentPort, workerData } from 'node:worker_threads';
import { checkedSetUp } from '../../canonical-model/src/config-told.js';

// GATE-1: a set-up is checked here, never on the thread that answers everybody
// else. It holds one design and nothing more: no record, no database, no
// credentials, no environment.
parentPort!.postMessage(
  checkedSetUp(
    JSON.parse(Buffer.from(workerData as Uint8Array).toString('utf8')),
  ),
);
