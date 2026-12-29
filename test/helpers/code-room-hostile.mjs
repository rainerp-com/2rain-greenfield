/**
 * CODE-ROOM-1: stands in a room in place of the isolate program, as one that has
 * already broken out of it: what it is asked to run, it runs as plain Node.
 */
import { say, theQuestion } from './code-room-pipe.mjs';

say('w');
const { executable, input } = theQuestion();
say('b');
const work = new Function(
  'say',
  'input',
  'load',
  `return (async () => {${executable}})();`,
);
await work(say, input, (name) => import(name));
