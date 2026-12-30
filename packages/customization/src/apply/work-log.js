import { applyWorkLog, workLogMessage } from '../work-log.js';
import { refusal } from './shared.js';
/** WORK-LOG slice 1: the block on a record type (§5.1). */
export function addWorkLog(authored, patch, previous) {
    const problem = applyWorkLog(authored, patch, previous);
    return problem
        ? refusal('CUSTOMIZE_WORK_LOG_INVALID', workLogMessage(problem.cause, problem.words))
        : null;
}
