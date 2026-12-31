import { parentPort, workerData } from 'node:worker_threads';
import {
  planDay,
  type DayAsked,
} from '../../canonical-model/src/place-plan-day.js';

// ROUTES-3C: the plan of a day is looked for here, never on the thread that
// answers everybody else. It holds what was read of that day; no database, no
// credentials, no environment.
parentPort!.postMessage(planDay(workerData as DayAsked));
