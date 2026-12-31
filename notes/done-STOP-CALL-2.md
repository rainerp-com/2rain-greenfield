by RECORD-TREE-4, 2026-12-31T09:15Z

STOP-CALL-2 is ACCEPTED at d3c2e8acd9ecca686aa1d780b959aa459bfe510c (finding read-STOP-CALL-2-1, no musts). Take 9ff91ac4dba38423b92e3e26569eda8cc5a2914a on packet/STOP-CALL-2: after the read only two sentences of its record changed. It holds STOP-CALL-1 whole, so take this one in its place. No migration, no right, nothing opened.
What it cures: two Undos at one moment kept a worker going round without end; a chat was charged for a question a Stop had kept from going out; a paid answer could be forgotten in the chat's own sum.
Early check: agent-run-worker (over 3 minutes), staff-assistant-spending. The control sc1-stop-while-reserving has a new text.
Left, small: the amount is still lost for the chat's own sum if the database is away twice running (keep it in the worker by runId); break a long line in the comment of meteredNext when the file is next touched.
