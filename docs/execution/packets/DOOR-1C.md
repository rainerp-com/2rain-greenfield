# DOOR-1C: a role for an app, a yes that names what it reads, reports, the kit

Status: BUILDING. Branch `packet/DOOR-1`, on 1b (accepted at 8002dd73b). Closed: nothing opens. Critical: rights.
CI tier: pull request

## 1. A role for an app (the general role block)
- Two more ticks on a role that a company makes in Customize: `app` ("This role is for an app, not for a person") and `appShared` ("The app reads the whole of lists that all your companies share"). Ticks have all that is needed: they are versions of the role, fewer hold at the go-live, more wait for an assignment, the approver reads each in one sentence, and staff cannot use one before its own yes (`roleForApps`).
- A role with `app` holds reads and nothing else, no other tick, no shared names. Do and Ask come with slice 2, in the same place.
- The database keeps the two apart: a person never holds such a role, an app never holds another role of the company.

## 2. The yes names the rights, and only they count
- The owner chooses a role for an app in the list "Connected apps" ("What it may read"). That gives nothing. The yes with the passkey names the lists, what is new since the last yes, and the fields of a confidential class.
- What was signed is kept as pairs of a right and a type (`connection_program_rights`). **The database counts a right of an app only when its role holds it AND the last signed yes names it:** in the rule of every table (`program_type`) and in the rule by which the answering part reads the rights at all. So a wider version, another role, a role put in by hand and "Turn on again" give nothing that was not signed. Fewer hold at once: at the go-live, or when the owner chooses a narrower role.
- An app that was signed when the page said "Nothing yet" has signed nothing, and reads nothing until the next yes.
- A new field of a type that was signed is told, as the yes says, but for one of the class `confidential` or `restricted`: that waits for a yes that names it, and the answer says that it is not given.

## 3. Reports
Every way to a figure that runs a function with rights of its own is closed to this login (it may run none), so it is told as "not given". The test lists them; one that is opened has to ask for the live call and the tick first.

## 4. The kit
One more source, "What apps can ask", worked out from the running design: a row for each list a signed app may ask, with the address, an example call, the fields of the answer and what is not given; and a row for each refusal in words. Any company puts it on a page of its own. Nothing is written by hand for a type.

## 5. What a taken-over answering part can do to the pages, and its bounds
To be measured: `lock_timeout`, `statement_timeout` and `idle_in_transaction_session_timeout` of that login, beside staff pages.
