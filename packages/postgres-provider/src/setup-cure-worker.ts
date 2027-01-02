import { parentPort, workerData } from 'node:worker_threads';
import {
  curesFor,
  type CureJob,
} from '../../customization/src/config-cure-told.js';

// CURE-1: fixes are tried here, each on a copy, never on the thread that answers
// everybody else. It holds one design and its changes: no account, database,
// credentials or environment.
parentPort!.postMessage(curesFor(workerData as CureJob));
