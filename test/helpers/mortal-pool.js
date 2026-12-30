"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Killed = void 0;
exports.mortalPool = mortalPool;
class Killed extends Error {
    code = '57P01';
}
exports.Killed = Killed;
function mortalPool(pool, dies, answered) {
    const life = { said: 0, dead: false, marked: false };
    const own = pool.connect;
    const connect = own.bind(pool);
    const clients = new Set();
    const cut = (client) => client.connection.stream.destroy();
    pool.connect = (async () => {
        if (life.dead)
            throw new Killed();
        const client = await connect();
        if (clients.has(client))
            return client;
        clients.add(client);
        const query = client.query.bind(client);
        const die = () => {
            life.dead = true;
            cut(client);
            throw new Killed();
        };
        client.query = (async (...input) => {
            if (life.dead)
                throw new Killed();
            life.said += 1;
            const [text] = input;
            const words = typeof text === 'string' ? text : text.text;
            const mine = dies(life.said, words, life.marked);
            if (words.includes('bulk_job_mark'))
                life.marked = true;
            if (mine && !answered)
                die();
            const answer = await query(...input);
            if (mine)
                die();
            return answer;
        });
        return client;
    });
    return {
        life,
        end: async () => {
            for (const client of clients)
                cut(client);
            pool.connect = own;
            // The server notices that they are gone, and lets go of their locks.
            await new Promise((done) => setTimeout(done, 200));
        },
    };
}
