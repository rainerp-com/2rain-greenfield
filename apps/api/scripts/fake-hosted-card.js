import pg from 'pg';
import { once } from 'node:events';
import { mkdir, realpath } from 'node:fs/promises';
import { relative, isAbsolute } from 'node:path';
import { fakeCheckoutOrigin, fakeHostedVerificationRoute, hostedCardProvider, } from '../../../packages/postgres-provider/src/hosted-card-provider.js';
import { fakeHostedCheckout } from '../src/fake-hosted-checkout.js';
import { acceptHostedCapture, dispatchHostedLink, reconcileHostedLink, settleNextHostedCapture, } from '../../../packages/postgres-provider/src/hosted-card-service.js';
import { refuseStaleNodeZoneData, refuseStaleZoneDataAt, } from '../../../packages/postgres-provider/src/zone-data-guard.js';
function setting(name) {
    const value = process.env[name];
    if (!value)
        throw new Error('card.settingMissing');
    return value;
}
// Each command requires a single purpose-specific database login. The fake
// payer signs a synthetic event and crosses the same verifier as redelivery.
async function main() {
    // TIME-ZONE-DATA-1 (R1): refuse old Node zone data before anything else.
    refuseStaleNodeZoneData();
    const mode = process.argv[2];
    if (!['dispatch', 'reconcile', 'checkout', 'settle'].includes(mode ?? ''))
        throw new Error('card.command');
    const scope = {
        tenant: setting('STAFF_TENANT_ID'),
        environment: setting('STAFF_ENVIRONMENT_ID'),
        company: setting('FAKE_CARD_COMPANY'),
        installation: setting('FAKE_CARD_INSTALLATION'),
    };
    await refuseStaleZoneDataAt(setting('FAKE_CARD_DATABASE_URL'));
    const pool = new pg.Pool({
        connectionString: setting('FAKE_CARD_DATABASE_URL'),
        max: 2,
    });
    let serving = false;
    try {
        const user = (await pool.query('SELECT current_user')).rows[0]
            .current_user;
        if (user !==
            {
                dispatch: 'north_star_workflow_worker',
                reconcile: 'north_star_workflow_worker',
                checkout: 'north_star_card_verifier',
                settle: 'north_star_card_settlement',
            }[mode])
            throw new Error('card.databaseRole');
        if (mode === 'settle') {
            await settleNextHostedCapture(pool, scope.installation);
            return;
        }
        const directory = setting('FAKE_CARD_DIRECTORY');
        const provider = hostedCardProvider('fake', directory, Date.now);
        if (mode === 'reconcile') {
            await reconcileHostedLink(pool, scope, setting('FAKE_CARD_OCCURRENCE'), provider);
            return;
        }
        if (mode === 'dispatch') {
            await dispatchHostedLink(pool, scope, provider);
            return;
        }
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const verifierDirectory = setting('FAKE_CARD_VERIFIER_DIRECTORY');
        await mkdir(verifierDirectory, { recursive: true, mode: 0o700 });
        const ledger = await realpath(directory), keys = await realpath(verifierDirectory);
        const contains = (parent, child) => {
            const path = relative(parent, child);
            return (path === '' ||
                (path !== '..' && !path.startsWith('../') && !isAbsolute(path)));
        };
        if (contains(ledger, keys) || contains(keys, ledger))
            throw new Error('card.fakeKeyDirectory');
        const origin = fakeCheckoutOrigin(setting('FAKE_CARD_ORIGIN'));
        const merchant = setting('FAKE_CARD_MERCHANT');
        const registered = await pool.query('SELECT platform.card_registered($1,$2,$3,$4,$5) AS ok', [
            scope.tenant,
            scope.environment,
            scope.company,
            scope.installation,
            merchant,
        ]);
        if (!registered.rows[0]?.ok)
            throw new Error('card.wrongMerchant');
        const route = await fakeHostedVerificationRoute(keys, merchant, process.env.FAKE_CARD_KEY_VERSION ?? 'synthetic-1');
        const accept = (body, signature) => acceptHostedCapture(pool, scope.installation, route, body, signature, Date.now());
        const server = fakeHostedCheckout(provider, async (event) => {
            const signed = provider.sign(event, route);
            await accept(signed.body, signed.signature);
        }, {
            merchant,
            installation: scope.installation,
            accept,
            async currencyMinorUnit(currency) {
                const { rows } = await pool.query('SELECT platform.card_currency_minor_unit($1) AS scale', [currency]);
                return rows[0].scale;
            },
        });
        server.listen(Number(new URL(origin).port), '127.0.0.1');
        await once(server, 'listening');
        try {
            await provider.registerCheckout(merchant, origin);
        }
        catch (error) {
            server.close();
            throw error;
        }
        server.once('close', () => {
            void pool.end();
        });
        for (const signal of ['SIGINT', 'SIGTERM'])
            process.once(signal, () => server.close());
        serving = true;
    }
    finally {
        if (!serving)
            await pool.end();
    }
}
void main().catch(() => {
    process.stderr.write('Fake hosted card command refused.\n');
    process.exitCode = 1;
});
