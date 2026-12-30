"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const map_viewport_js_1 = require("../../packages/canonical-model/src/map-viewport.js");
const map_imagery_js_1 = require("../../packages/postgres-provider/src/map-imagery.js");
const companyA = {
    tenantId: 'tenant',
    environmentId: 'env',
    companyId: 'A',
    principalId: 'dispatcher',
    releaseId: 'release',
    fence: '4',
    policyVersion: '7',
    surfaceId: 'map',
    installationId: 'A-install',
};
const companyB = { ...companyA, companyId: 'B', installationId: 'B-install' };
const stop = { latitude: 53.51, longitude: -113.49 };
const v = (0, map_viewport_js_1.fitMap)([stop], 'small');
(0, node_test_1.default)('single-stop fit sends a coarse viewport even at the cell centre', () => {
    const exactCentre = (0, map_viewport_js_1.mapCentre)(v);
    for (const points of [[stop], [exactCentre], [exactCentre, exactCentre]]) {
        const p = points[0];
        const view = (0, map_viewport_js_1.fitMap)(points, 'small'), centre = (0, map_viewport_js_1.mapCentre)(view), box = (0, map_viewport_js_1.mapExtent)(view);
        strict_1.default.notDeepEqual(centre, p);
        strict_1.default.ok(box.east - box.west >= 0.04);
        const pos = (0, map_viewport_js_1.projectPin)(view, p);
        strict_1.default.ok(pos.x >= 0 && pos.x <= 320 && pos.y >= 0 && pos.y <= 240);
    }
});
(0, node_test_1.default)('image request binds its company before cache lookup', async () => {
    const service = new map_imagery_js_1.MapImagery(undefined, () => 0), handle = service.issue(companyA, v);
    const bytes = await service.image(handle, companyA, async () => { });
    strict_1.default.equal(bytes.readUInt32BE(16), 320);
    for (const field of Object.keys(companyA)) {
        // Keep every other identity, read grant, installation and fence identical.
        await strict_1.default.rejects(service.image(handle, { ...companyA, [field]: 'different' }, async () => strict_1.default.fail()), /unavailable/);
    }
});
(0, node_test_1.default)('separately authorized companies reuse public bytes', async () => {
    let reserves = 0, calls = 0;
    const fake = new map_imagery_js_1.FakeMapImageryProvider();
    const service = new map_imagery_js_1.MapImagery({
        contract: fake.contract,
        async raster(input) {
            calls++;
            return fake.raster(input);
        },
    }, () => 0);
    const handles = [service.issue(companyA, v), service.issue(companyB, v)];
    const results = await Promise.all(handles.map((handle, index) => service.image(handle, index === 0 ? companyA : companyB, async () => {
        reserves++;
    })));
    strict_1.default.deepEqual(results[0], results[1]);
    strict_1.default.equal(calls, 1);
    strict_1.default.equal(reserves, 1);
});
(0, node_test_1.default)('each preset returns a deterministic PNG of the requested dimensions', async () => {
    const provider = new map_imagery_js_1.FakeMapImageryProvider();
    for (const size of ['small', 'medium', 'large']) {
        const image = await provider.raster({ ...v, size });
        strict_1.default.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], map_viewport_js_1.MAP_SIZES[size]);
        strict_1.default.deepEqual(image, await provider.raster({ ...v, size }));
    }
});
(0, node_test_1.default)('a cold refusal makes no provider call and leaves the viewport retryable', async () => {
    let calls = 0, time = 0;
    const fake = new map_imagery_js_1.FakeMapImageryProvider();
    const service = new map_imagery_js_1.MapImagery({
        contract: fake.contract,
        async raster(input) {
            calls++;
            return fake.raster(input);
        },
    }, () => time);
    const handle = service.issue(companyA, v);
    await strict_1.default.rejects(service.image(handle, companyA, async () => {
        throw new Error('quota');
    }), /quota/);
    strict_1.default.equal(calls, 0);
    await service.image(handle, companyA, async () => { });
    strict_1.default.equal(calls, 1);
    time += 120001;
    await strict_1.default.rejects(service.image(handle, companyA, async () => { }), /unavailable/);
});
(0, node_test_1.default)('keyboard pan reaches the next coarse cell on every size at maximum zoom', () => {
    for (const size of ['small', 'medium', 'large']) {
        const view = { x: 9000, y: 4500, zoom: 13, size };
        const [, height] = map_viewport_js_1.MAP_SIZES[size];
        const north = (0, map_viewport_js_1.panMap)(view, 0, -height / 3);
        strict_1.default.ok(north.y > view.y);
        strict_1.default.deepEqual((0, map_viewport_js_1.panMap)(north, 0, height / 3), view);
        strict_1.default.deepEqual((0, map_viewport_js_1.panMap)({ ...view, y: 8999 }, 0, -1), { ...view, y: 8999 });
    }
});
(0, node_test_1.default)('a timed-out adapter is cancelled and an issued navigation reserves at most once', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const started = Promise.withResolvers();
    const fake = new map_imagery_js_1.FakeMapImageryProvider();
    let reserves = 0;
    const service = new map_imagery_js_1.MapImagery({
        contract: fake.contract,
        raster(view, signal) {
            if (reserves > 1)
                return fake.raster(view);
            started.resolve(signal);
            return new Promise(() => { });
        },
    }, () => 0);
    const handle = service.issue(companyA, v);
    const reserve = async () => {
        reserves++;
    };
    const refused = strict_1.default.rejects(service.image(handle, companyA, reserve), /unavailable/);
    const signal = await started.promise;
    strict_1.default.equal(signal.aborted, false);
    t.mock.timers.tick(fake.contract.deadlineMs);
    await refused;
    strict_1.default.equal(signal.aborted, true);
    await strict_1.default.rejects(service.image(handle, companyA, reserve), /unavailable/);
    strict_1.default.equal(reserves, 1);
});
(0, node_test_1.default)('late, oversized and mismatched rasters never populate the public cache', async () => {
    const fake = new map_imagery_js_1.FakeMapImageryProvider();
    const valid = await fake.raster(v);
    const changed = (offset) => {
        const bytes = Buffer.from(valid);
        bytes[offset] = bytes[offset] ^ 1;
        return bytes;
    };
    for (const invalid of [
        valid.subarray(0, 32),
        Buffer.concat([valid, Buffer.alloc(fake.contract.maxBytes)]),
        changed(0),
        changed(12),
        changed(19),
        changed(23),
        valid,
    ]) {
        let clock = 0;
        let calls = 0;
        const service = new map_imagery_js_1.MapImagery({
            contract: fake.contract,
            async raster() {
                if (++calls === 1) {
                    if (invalid === valid)
                        clock += fake.contract.deadlineMs + 1;
                    return invalid;
                }
                return valid;
            },
        }, () => clock);
        const first = service.issue(companyA, v);
        await strict_1.default.rejects(service.image(first, companyA, async () => { }), /unavailable/);
        const second = service.issue(companyB, v);
        strict_1.default.deepEqual(await service.image(second, companyB, async () => { }), valid);
        strict_1.default.equal(calls, 2);
    }
});
(0, node_test_1.default)('browser display binds the live installation and reserves once across concurrent loads', async () => {
    const service = new map_imagery_js_1.MapImagery(undefined, () => 0);
    const handle = service.issue(companyA, v);
    let calls = 0;
    const reserve = async () => {
        calls++;
    };
    for (const field of Object.keys(companyA)) {
        await strict_1.default.rejects(service.browserViewport(handle, { ...companyA, [field]: 'changed' }, reserve));
    }
    strict_1.default.equal(calls, 0);
    const pending = service.browserViewport(handle, companyA, reserve);
    await strict_1.default.rejects(service.browserViewport(handle, companyA, reserve));
    strict_1.default.deepEqual(await pending, v);
    strict_1.default.equal(calls, 1);
});
