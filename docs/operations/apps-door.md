# The door for apps of others

A program that a company had made elsewhere can call this application: read lists, do the few acts it may do
alone, and ask a person for the rest. Two services stand behind that address. Why it is built so:
[DOOR-1](../execution/packets/DOOR-1.md); what was tried in the real sign-in:
[PROGRAMS-APPS-SIGNED-1](../execution/packets/PROGRAMS-APPS-SIGNED-1.md).

**Setting this up opens nothing.** Where people sign in with a passkey, programs of a company are closed by one word
in the database (`programs`, migration 0499). While it is off, both services say so in one line and end, and no
setting changes that. Only a new version of the platform, with the owner's yes, turns it on.

| Service | What it does | Login | Reached by |
|---|---|---|---|
| `staff door` | reads what strangers send, asks the database whether the key counts, hands the call on | `north_star_door`: three functions and two yes or no; no table | the internet, over HTTPS |
| `staff answer` | works out the answer as that app, with the rights an owner signed for it | `north_star_program`: a short list of rights, each held to the call that is open | the door alone, by a socket on this server |

## Set it up (as root, once)

1. Two accounts that nobody signs in with, and one group for the socket. Neither holds another login, key or password
   file, and no setting accepts one beside it:
   `groupadd --system erp-apps`, then
   `useradd --system --no-create-home --shell /usr/sbin/nologin -g erp-apps erp-door` and the same for `erp-answer`.
2. A password for each of the two logins, set by the installer in the database. They come without one.
3. An address of its own for the door, such as `https://apps.example.test`, on no name that passkeys belong to, with a
   certificate. Only `erp-door` may read the key file.
4. Copy [the](apps-door/erp-answer.service) [two](apps-door/erp-door.service) unit files to `/etc/systemd/system/` and
   put this server's paths in. Each login stands in a file that its own account alone can read
   (`/etc/erp/answer.env`, `/etc/erp/door.env`: mode 0600).
5. `systemctl daemon-reload && systemctl enable --now erp-answer erp-door`

They say `PROGRAM_ANSWER_STARTED` and `PROGRAM_DOOR_STARTED`, or one sentence that names what is missing, never what a
setting holds.

## Settings

`staff door`: `PROGRAM_DOOR_DATABASE_URL`, `PROGRAM_ANSWER_SOCKET`, `PROGRAM_DOOR_ORIGIN` (the address alone; its port is
the one it listens on), `PROGRAM_DOOR_TLS_KEY_FILE`, `PROGRAM_DOOR_TLS_CERT_FILE`, `PROGRAM_DOOR_BIND_ADDRESS` (default
`127.0.0.1`), `PROGRAM_DOOR_PROXY_ADDRESSES`.

`staff answer`: `PROGRAM_ANSWER_DATABASE_URL`, `PROGRAM_ANSWER_SOCKET` (a whole path, the same in both), and
`CODE_ROOM_SOCKET` where the company has rules or calculations of its own ([the room](code-room.md)); without it a call
that needs one is refused, and nothing is run here.

**With a server of yours in front,** name its address in `PROGRAM_DOOR_PROXY_ADDRESSES`, and let that server overwrite
`X-Real-IP` with who called. Else everybody counts as one caller, and one stranger with wrong keys shuts out all apps
for a minute. If it does not say who called, the door answers 503 and writes `PROGRAM_DOOR_FAILED {"what":"proxy"}`.

## Watch it

The door writes at most one line a minute for each: `PROGRAM_DOOR_FAILED {"what":"database"}` (it does not answer),
`{"what":"answer"}` (`staff answer` does not), `{"what":"proxy"}`. No key, address of an app or call is ever written.
What was refused, and why, the owner reads in the company's list "Refused calls of apps".

## Update it, stop it

Stop the door first, then `staff answer`; start them the other way round. At a stop, calls under way may end (up to 70
seconds). An app whose call was cut reads that it is not known whether it was done, and sends the same key again: it is
done once. **To shut out all apps at once, stop the door.** One app is turned off by the owner on its row.

## Limits

20 connections of one address, 200 in all; 30 refused calls a minute of one address; 120 calls a minute of one app, two
at once; 600 of one company, three at once; four at once of all companies together, and 16 that wait.
