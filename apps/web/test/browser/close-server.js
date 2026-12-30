/**
 * Close a per-test HTTP server without waiting on idle or in-flight sockets.
 * `server.close` only calls back once every connection is gone; a page that is
 * still open holds keep-alive sockets (stylesheet, lazily requested fonts), so
 * a bare `close` can hang until the test timeout.
 */
export async function closeServer(server) {
    server.closeAllConnections();
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
}
