YOUR ID: DOOR-1
ONE DOOR FOR PROGRAMS. CRITICAL. DESIGN ONLY for now. Migration 0450.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

Four designs each need a way in for something that is not a person: devices (lane-briefs/READINGS-1-design.md, section 3), webhooks of outside systems (ADR-0080), a workflow another system starts, and a company's own programs (lane-briefs/APPS-1-design.md, sections 2 to 6; slices 1 to 3 are approved by the owner). They share ONE program door. The door for people from outside (packet/OUTSIDE-1, slice 5) stays apart.
STANDS TODAY: tables for connections, sealed keys, links, inbox and webhooks (0150, 0151), used by no product code; the one way out (packages/postgres-provider/src/connector-transport.ts); the two gateways with channel API and actor kind SERVICE; an adapter over them (packages/runtime/src/semantic-gateway-api-adapters.ts); five general tools of the assistant with fixed forms (packages/operations-agent/src/tools.ts), which an outside AI could use over the same door (MCP); what workflows ask of a person is stored and listed (0394, workflow-sources.ts).
DESIGN, at most 200 lines:
1. **Two halves, one front.** Half 1: leave a message (checked, stored once, answered 202, handled later); its login can find a connection and store, nothing else. Half 2: ask and get an answer, through the gateways with the app's ticks, and that person's rights where a person is there. Shared: company, key and its change-over, limits, off switch, list of failed calls. An address and a process of its own.
2. **Ticks as an ordinary role** given to the app's account, so that there is one system of rights; or say why not.
3. **Read, Ask, Do** (APPS-1 section 3): which acts ask no yes of a person, decided from what the platform already knows of each act (reversibility.ts), the worst case where it is not known. What is asked stands in the ONE list where workflows ask.
4. **Told of changes**, signed, repeated until received, only what the app may read; "what changed since".
5. **Reading for a report tool:** whole lists and the company's own reports and queries, never SQL on the database. ADR-0096 point 8 needs one more reader: write the line.
6. **MCP** over half 2 with the same ticks, written by ourselves if it is small; say what outside AIs need for signing in.
7. What 0150 must change: the inbox keeps bodies for ever, a link cannot end, a worker may read every key.
8. Threats line by line: stolen key, replay, a flood, one company's app at another company's door, an app that shows 100.00 and books 1,000.00, a message that steers an AI.
9. The slices, smallest useful first, what each opens, all new logins and grants with one plain sentence each.
Push "DESIGN READY DOOR-1" and stop there: the read comes before code. Everything in tests and the local demo only.

Names: do not call tables `outside_doors`, `outside_notes` or `outside_plans`; packet/OUTSIDE-1 has them for its door for people.
