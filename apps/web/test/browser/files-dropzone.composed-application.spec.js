import { resolve } from 'node:path';
import { test } from '@playwright/test';
import { startComposedApplication } from '../../../api/src/composition-root.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres, } from '../../../../test/helpers/postgres.js';
import { exerciseFilesDropzone } from './files-dropzone-journey.js';
/**
 * FILES-DROPZONE-1: a files field is a square drop zone on the record page
 * and in the edit form, and a disabled tile on a create form. When
 * FILES_DROPZONE_OUT names a directory the screenshots are written there (the
 * committed evidence); otherwise beside the test's results.
 */
test('a files field is a square drop zone with a thumbnail, progress, plain errors and retry', async ({ page, }, testInfo) => {
    test.setTimeout(1_200_000);
    const out = process.env.FILES_DROPZONE_OUT
        ? resolve(process.env.FILES_DROPZONE_OUT)
        : testInfo.outputPath('files-dropzone');
    await withEphemeralPostgres('files-dropzone', async ({ connection }) => {
        const application = await startComposedApplication({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            port: 0,
            seedProfile: 'distributor',
            tenantSlug: 'files-dropzone',
            // Naming a scanner turns uploads on; the test answers the document
            // routes itself, so nothing here scans.
            stagedScanner: {
                label: 'Demo only — malware scanning disabled',
                policyVersion: 'browser/1',
                scanStaged: () => Promise.resolve(true),
            },
        });
        try {
            page.setDefaultTimeout(60_000);
            await exerciseFilesDropzone(page, application.baseUrl, out, true);
        }
        finally {
            await application.close();
        }
    }, LINEAGE_INSTALL_VOLUME);
});
