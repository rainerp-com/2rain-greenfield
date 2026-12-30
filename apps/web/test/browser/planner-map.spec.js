import { measureAlignment } from './measure-alignment.js';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { SURFACE_CLIENT_CSP_HASH, SURFACE_CLIENT_SCRIPT, } from '../../src/surface-client.js';
import { ASSISTANT_PANEL_CSP_HASH, ASSISTANT_PANEL_SCRIPT, } from '../../src/assistant-panel.js';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
// Both journeys read the same two stops. Install the release once per
// worker and let Playwright give each check a separate page and context.
// A fixture startup failure must fail the tests, including a run of either
// test on its own. No live server is needed by the isolated loader test.
const mapTest = test.extend({
    mapUrl: [
        async ({ browserName }, use) => {
            const child = spawn(process.execPath, ['--import', 'tsx', 'test/helpers/planner-map-fixture.ts', '--serve'], {
                cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
                stdio: ['pipe', 'pipe', 'inherit'],
            });
            const exit = once(child, 'close');
            const ready = new Promise((resolve, reject) => {
                let output = '';
                child.stdout.on('data', (bytes) => {
                    output += String(bytes);
                    const match = /PLANNER_MAP_URL=([^\n]+)\n/u.exec(output);
                    if (match)
                        resolve(match[1]);
                });
                child.once('error', reject);
                child.once('exit', (code) => reject(new Error('Map fixture exited ' + code)));
            });
            try {
                await use(await ready);
            }
            finally {
                child.stdin.end();
                const [code] = await exit;
                expect(code, browserName + ' map fixture exit code').toBe(0);
            }
        },
        { scope: 'worker', timeout: 900_000 },
    ],
});
mapTest('dispatchers pan just the map, return with Back and can open each stop with the keyboard at 390 px', async ({ browser, mapUrl: url, page }) => {
    test.setTimeout(900000);
    const response = await page.goto(url);
    const region = page.locator('[data-surface-archetype="map"]'), svg = region.locator('[data-map-drag]');
    await expect(svg.locator('a')).toHaveCount(2);
    const scripts = await page.locator('script').allTextContents();
    expect(scripts).toEqual([SURFACE_CLIENT_SCRIPT, ASSISTANT_PANEL_SCRIPT]);
    const csp = response?.headers()['content-security-policy'];
    for (const hash of [SURFACE_CLIENT_CSP_HASH, ASSISTANT_PANEL_CSP_HASH])
        expect(csp).toContain(hash);
    const sidebar = await page.locator('aside,nav').first().elementHandle();
    const heading = region.locator('h1'), origin = await heading.getAttribute('data-map-state');
    const north = region.getByRole('link', { name: 'North', exact: true });
    await north.focus();
    const scroll = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/area=1/u);
    await expect(north).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    expect(await sidebar?.evaluate((el) => el.isConnected)).toBe(true);
    await page.goBack();
    await expect(heading).toHaveAttribute('data-map-state', origin);
    await expect(svg.locator('line.map-route')).toHaveCount(1);
    await expect(svg.getByRole('link', { name: '1. Warehouse' })).toHaveCount(1);
    await expect(svg.getByRole('link', { name: '2. Pickup' })).toHaveCount(1);
    // Release the older reply while the newer navigation is still in flight.
    // Both requests start on the same connected region.
    const older = Promise.withResolvers();
    const newer = Promise.withResolvers();
    const sent = [Promise.withResolvers(), Promise.withResolvers()];
    let requests = 0;
    await page.route('**/*', async (route) => {
        if (route.request().headers()['x-rain-fragment'] !== 'map')
            return route.continue();
        const index = requests++;
        const reply = await route.fetch();
        sent[index].resolve();
        await (index === 0 ? older.promise : newer.promise);
        await route.fulfill({ response: reply });
    });
    try {
        await north.click();
        await sent[0].promise;
        const south = region.getByRole('link', { name: 'South', exact: true });
        const latest = await south.getAttribute('href');
        await south.click();
        await sent[1].promise;
        const oldReply = page.waitForResponse((r) => r.request().headers()['x-rain-fragment'] === 'map');
        older.resolve();
        await (await oldReply).finished();
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        await expect(heading).toHaveAttribute('data-map-state', origin);
        newer.resolve();
        await expect(heading).toHaveAttribute('data-map-state', latest);
        await expect(south).toBeFocused();
        await page.unrouteAll({ behavior: 'wait' });
        await page.goBack();
        await expect(heading).toHaveAttribute('data-map-state', origin);
    }
    finally {
        older.resolve();
        newer.resolve();
        await page.unrouteAll({ behavior: 'wait' });
    }
    await svg.scrollIntoViewIfNeeded();
    const box = await svg.boundingBox();
    expect(box).toBeTruthy();
    const x = box.x + box.width / 4, y = box.y + box.height / 3;
    expect(await svg.evaluate((el, { x, y }) => {
        const hit = document.elementFromPoint(x, y);
        return hit?.closest('[data-map-drag]') === el && !hit.closest('a');
    }, { x, y })).toBe(true);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y + 25);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(heading).toHaveAttribute('data-map-state', origin);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await svg.dispatchEvent('pointercancel');
    await page.mouse.move(x + 50, y + 25);
    await page.mouse.up();
    await expect(heading).toHaveAttribute('data-map-state', origin);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 25);
    const dragged = page.waitForRequest((request) => request.headers()['x-rain-fragment'] === 'map' &&
        new URL(request.url()).searchParams.has('panX'), { timeout: 5000 });
    await page.mouse.up();
    await dragged;
    await expect(page).toHaveURL(/area=1/u);
    for (const width of [1280, 390]) {
        const context = await browser.newContext({
            javaScriptEnabled: false,
            viewport: { width, height: 820 },
        });
        try {
            const tab = await context.newPage();
            await tab.goto(url);
            const list = tab.locator('.map-list'), canvas = tab.locator('.map-canvas');
            if (width === 390) {
                for (const slot of [
                    'map-title',
                    'map-views',
                    'map-list',
                    'map-canvas',
                ])
                    await expect(tab.locator('.' + slot)).toBeVisible();
                expect((await list.boundingBox()).y).toBeLessThan((await canvas.boundingBox()).y);
            }
            const route = tab.getByRole('combobox', { name: 'Route' });
            await route.selectOption({ label: 'North' });
            await tab.getByRole('button', { name: 'Apply filters' }).press('Enter');
            await expect(list.getByRole('link')).toHaveCount(2);
            if (width === 390) {
                await tab.getByRole('button', { name: 'Apply filters' }).focus();
                await tab.keyboard.press('Tab');
                await expect(list.getByRole('link').first()).toBeFocused();
            }
            for (const [size, width, height] of [
                ['small', 320, 240],
                ['medium', 768, 512],
                ['large', 1024, 640],
            ]) {
                await tab.getByLabel('Map size').selectOption(size);
                await tab
                    .getByRole('button', { name: 'Apply filters' })
                    .press('Enter');
                await expect(canvas.locator('svg')).toHaveAttribute('viewBox', `0 0 ${width} ${height}`);
            }
            const hit = canvas.locator('a .map-hit').first();
            await hit.scrollIntoViewIfNeeded();
            expect(await hit.evaluate((el) => {
                const rect = el.getBoundingClientRect();
                return (document
                    .elementFromPoint(rect.x + rect.width / 2 + 20, rect.y + rect.height / 2)
                    ?.closest('a') === el.closest('a'));
            })).toBe(true);
            const zoom = canvas.getByRole('link', { name: 'Zoom out' });
            await zoom.focus();
            await tab.keyboard.press('Enter');
            await expect(tab).toHaveURL(/area=1/u);
            const pin = tab.locator('[data-map-drag] a').first();
            await pin.focus();
            await tab.keyboard.press('Enter');
            await expect(tab).toHaveURL(/[?&]record=/u);
            await expect(tab.locator('[data-surface-archetype="record"]').first()).toBeVisible();
        }
        finally {
            await context.close();
        }
    }
});
mapTest('the map filter row keeps one height and 44px controls on a tablet', async ({ page, mapUrl }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(mapUrl);
    const controls = page.locator('.map-filters :is(input:not([type=hidden]), select, button)');
    expect(await controls.count()).toBeGreaterThan(1);
    const boxes = await controls.evaluateAll((all) => all.map((element) => {
        const box = element.getBoundingClientRect();
        return [box.top, box.bottom];
    }));
    for (const [top, bottom] of boxes) {
        expect(bottom - top).toBeGreaterThanOrEqual(43.5);
        expect(Math.abs(top - boxes[0][0])).toBeLessThanOrEqual(1);
        expect(Math.abs(bottom - boxes[0][1])).toBeLessThanOrEqual(1);
    }
    const found = await page.evaluate(measureAlignment);
    expect(found.filter((line) => line.startsWith('filter row'))).toEqual([]);
    // Expected red: a shifted button is named by the same measurement.
    await page.evaluate(() => {
        for (const button of document.querySelectorAll('.map-filters button'))
            button.style.transform = 'translateY(5px)';
    });
    expect((await page.evaluate(measureAlignment)).join('\n')).toMatch(/filter row/u);
});
test('the isolated Google loader uses the public camera and an origin referrer', async ({ page, }) => {
    const { basemapCsp, googleBasemapDocument } = await import('../../src/google-basemap.js');
    const { mapCentre } = await import('../../../../packages/canonical-model/src/map-viewport.js');
    const viewport = { x: 3324, y: 7175, zoom: 8, size: 'small' };
    const centre = mapCentre(viewport);
    const app = 'https://map-test.invalid';
    const display = 'https://display-test.invalid';
    const requests = [];
    let referrer;
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        requests.push(url.href);
        if (url.origin === app && url.pathname === '/')
            return route.fulfill({
                contentType: 'text/html',
                body: '<div class="surface-grid" data-surface-archetype="map"><h1 data-map-state="/?private=stop#map"></h1><svg><foreignObject width="320" height="240"><div xmlns="http://www.w3.org/1999/xhtml" data-map-frame="/map/display?image=test"></div></foreignObject><g data-map-overlay visibility="hidden"></g></svg><p data-map-status>Map background unavailable.</p></div><script>' +
                    SURFACE_CLIENT_SCRIPT +
                    '</script>',
            });
        if (url.origin === app &&
            url.pathname === '/map/display' &&
            route.request().method() === 'POST')
            return route.fulfill({
                json: {
                    frame: display + '/basemap/google-maps-js',
                    title: 'Google Maps',
                    camera: {
                        key: 'fixture-browser-key',
                        center: { lat: centre.latitude, lng: centre.longitude },
                        zoom: viewport.zoom,
                    },
                },
            });
        if (url.origin === display && url.pathname === '/basemap/google-maps-js')
            return route.fulfill({
                headers: {
                    'content-type': 'text/html',
                    'content-security-policy': basemapCsp(new URL(app)),
                    'referrer-policy': 'origin',
                },
                body: googleBasemapDocument(new URL(app)),
            });
        if (url.origin === 'https://maps.googleapis.com' &&
            url.pathname === '/maps/api/js') {
            referrer = route.request().headers().referer;
            return route.fulfill({
                contentType: 'text/javascript',
                body: `
        window.google = {maps:{version:'3.66.0',Map:class {
          constructor(el,options) { window.camera=options; }
          getCenter() { return {lat:()=>window.camera.center.lat, lng:()=>window.camera.center.lng}; }
          getZoom() { return window.camera.zoom; }
          addListener(name,callback) { if(name==='tilesloaded') callback(); }
        }}};
        initBasemap();`,
            });
        }
        return route.abort();
    });
    await page.goto(app + '/?private=stop');
    await expect(page.locator('[data-map-overlay]')).toHaveAttribute('visibility', 'visible');
    expect(referrer).toBe(display + '/');
    const urls = requests.filter((href) => ![app, display].includes(new URL(href).origin));
    expect(urls).toHaveLength(1);
    expect(Object.fromEntries(new URL(urls[0]).searchParams)).toEqual({
        key: 'fixture-browser-key',
        v: '3.66',
        loading: 'async',
        callback: 'initBasemap',
        auth_referrer_policy: 'origin',
    });
    const child = page
        .frames()
        .find((frame) => frame.url() === display + '/basemap/google-maps-js');
    expect(await child.evaluate(() => Reflect.get(window, 'camera').center)).toEqual({ lat: centre.latitude, lng: centre.longitude });
    expect(await child.evaluate(() => {
        try {
            return Boolean(parent.document);
        }
        catch {
            return false;
        }
    })).toBe(false);
    await child.evaluate(() => Reflect.get(window, 'gm_authFailure')());
    await expect(page.locator('[data-map-overlay]')).toHaveAttribute('visibility', 'hidden');
});
