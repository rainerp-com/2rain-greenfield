"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = require("node:http");
const node_net_1 = require("node:net");
const node_test_1 = __importDefault(require("node:test"));
const close_fixture_app_js_1 = require("../helpers/close-fixture-app.js");
/**
 * CI-7 item 3. A browser fixture is stopped while its page is open. On the
 * pinned Node a plain `server.close()` does not return while a client holds a
 * socket that connected and sent nothing; `closeFixtureApp` closes the sockets
 * first and bounds the wait.
 */
async function listening() {
    const server = (0, node_http_1.createServer)((_request, response) => response.end('ok'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const app = {
        server,
        close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
    };
    return { app, port: server.address().port };
}
async function silentSocket(port) {
    const socket = (0, node_net_1.connect)(port, '127.0.0.1');
    socket.on('error', () => undefined);
    await new Promise((resolve) => socket.once('connect', () => resolve()));
    // Let the server accept it.
    await new Promise((resolve) => setTimeout(resolve, 100));
    return socket;
}
(0, node_test_1.default)('a fixture whose page holds a silent socket still stops promptly', async () => {
    const { app, port } = await listening();
    const socket = await silentSocket(port);
    const started = Date.now();
    try {
        await (0, close_fixture_app_js_1.closeFixtureApp)(app, 'test', 5_000);
        strict_1.default.ok(Date.now() - started < 4_000, 'the stop waited on the socket');
    }
    finally {
        // A failing case must not leave a listening server holding the runner.
        socket.destroy();
        app.server.closeAllConnections();
        app.server.close();
    }
});
(0, node_test_1.default)('a stop that cannot finish fails by name at its bound instead of hanging', async () => {
    const { app } = await listening();
    const stuck = {
        server: app.server,
        close: () => new Promise(() => undefined),
    };
    await strict_1.default.rejects((0, close_fixture_app_js_1.closeFixtureApp)(stuck, 'stuck-fixture', 200), /stuck-fixture: the application did not close within 200 ms/u);
    app.server.closeAllConnections();
    await app.close();
});
// CI-8: an idle keep-alive socket and a request the server never answered
// print differently, and the unanswered one is named by method and URL.
(0, node_test_1.default)('the stop tells an unanswered request from an idle socket', async () => {
    const server = (0, node_http_1.createServer)((request, response) => {
        if (request.url === '/never')
            return; // never answered
        response.end('ok');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    (0, close_fixture_app_js_1.trackFixtureRequests)(server);
    const app = {
        server,
        close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
    };
    const port = server.address().port;
    const idle = await silentSocket(port);
    const hung = (0, node_net_1.connect)(port, '127.0.0.1');
    hung.on('error', () => undefined);
    hung.write('GET /never HTTP/1.1\r\nHost: x\r\n\r\n');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const printed = [];
    const original = console.error;
    console.error = (...parts) => {
        printed.push(parts.join(' '));
    };
    try {
        await (0, close_fixture_app_js_1.closeFixtureApp)(app, 'probe', 5_000);
    }
    finally {
        console.error = original;
        idle.destroy();
        hung.destroy();
    }
    strict_1.default.match(printed[0] ?? '', /2 open connection\(s\), 1 unanswered request\(s\): GET \/never/u);
});
(0, node_test_1.default)('a server whose requests are not tracked says so', async () => {
    const { app } = await listening();
    const printed = [];
    const original = console.error;
    console.error = (...parts) => {
        printed.push(parts.join(' '));
    };
    try {
        await (0, close_fixture_app_js_1.closeFixtureApp)(app, 'untracked', 5_000);
    }
    finally {
        console.error = original;
    }
    strict_1.default.match(printed[0] ?? '', /requests not tracked/u);
});
// CI-8: a serve child that hits the bound error must exit, not set a code and
// stay alive on stdin; the other two fixtures exit through an unhandled
// rejection.
(0, node_test_1.default)('the planner-map child exits after a bound error', () => {
    const source = (0, node_fs_1.readFileSync)('test/helpers/planner-map-fixture.ts', 'utf8');
    strict_1.default.match(source, /console\.error\(error\);\n\s*(?:\/\/.*\n\s*)*process\.exit\(1\);/u);
    strict_1.default.doesNotMatch(source, /process\.exitCode/u);
});
