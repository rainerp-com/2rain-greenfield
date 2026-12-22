import { parentPort, workerData } from 'node:worker_threads';
import { readRecordFile, type FileReadRequest } from './record-file-read.js';

// AI-IMPORT-S1: a person's file is parsed and planned here, never on the
// thread that answers everybody else. It holds the file and the fields' names
// and kinds; no database, no credentials, no environment.
parentPort!.postMessage(await readRecordFile(workerData as FileReadRequest));
