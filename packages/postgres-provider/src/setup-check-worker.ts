import { parentPort, workerData } from 'node:worker_threads';
import { checkedSetUp } from '../../canonical-model/src/config-told.js';
import { checkedPeople, type PeopleJob } from './setup-people.js';

// GATE-1: a set-up is checked here, never on the thread that answers everybody
// else. It holds one design, and for PEOPLE-1 anonymous seats. No account,
// database, credentials or environment.
parentPort!.postMessage(
  workerData instanceof Uint8Array
    ? checkedSetUp(JSON.parse(Buffer.from(workerData).toString('utf8')))
    : checkedPeople(workerData as PeopleJob),
);
