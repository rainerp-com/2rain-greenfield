"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review B1): a staff worker process
// that a test kills for real. It opens the publisher as `staff worker` does,
// runs one requested-review pass, and after it has staged storage for a
// request it says so on standard output and waits, so the parent can send
// SIGKILL while the request is still claimed and its storage is staged.
//
//   node --import tsx test/helpers/staff-review-worker-child.ts \
//     <publishing url> <verifier url> <realm json>
const pg_1 = __importDefault(require("pg"));
const staff_publisher_js_1 = require("../../apps/api/src/staff-publisher.js");
async function main() {
    const [publishing, verifierUrl, realmJson] = process.argv.slice(2);
    if (!publishing || !verifierUrl || !realmJson)
        throw new Error('usage: <publishing url> <verifier url> <realm json>');
    const realm = JSON.parse(realmJson);
    const verifier = new pg_1.default.Pool({ connectionString: verifierUrl, max: 2 });
    const opened = await (0, staff_publisher_js_1.openStaffPublisher)(publishing, realm, verifier, await (0, staff_publisher_js_1.readStaffRelease)('apps/web/release/app.authored.json', 'apps/web/release/app.compiled'), {
        seams: {
            afterReviewStorageStaged: async () => {
                process.stdout.write('STAGED\n');
                // Held here until the parent kills this process.
                await new Promise(() => undefined);
            },
        },
    });
    process.stdout.write('OPENED\n');
    await opened.publisher.prepareRequestedReviews();
    process.stdout.write('PASS ENDED WITHOUT A KILL\n');
    await opened.close();
    await verifier.end();
}
void main();
