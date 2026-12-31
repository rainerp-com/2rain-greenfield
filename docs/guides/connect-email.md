# Connect your email: what a real try needs

For the owner of the platform and the owner of a company. No programming is needed to follow it.

**Today nothing leaves.** Sending real email is closed in the program itself, not only by a switch. Before the first real try a builder has a small piece of work to do, named below. Until then every email a person approves stays inside.

## The rules that hold for every try

- Only your own addresses. No customer gets anything until every step below has gone well once.
- A password or a key is never put into a message, a ticket or this page. A person types it into the form, or puts it into a file on the server.
- The part that sends mail runs first. The first mailbox is connected after that. The other way round, what people approve waits, and after a day it is closed as not sent.
- Nothing goes without a person's yes.

## Way 1: an ordinary mail server

**What you need**
1. One mailbox at your mail provider that you can spare for the try, and one address somewhere else that receives.
2. From the provider's help page: the name of its mail server for sending, and whether it uses 465 or 587. Other numbers do not work here.
3. The user name, often the address itself, and the password. Where you sign in with a second step, most providers want an "app password", made in the settings of the mailbox.
4. From a builder, once: the way out opened for this one company, the part that sends started, and the file with the key that seals passwords put on the server.

Is your mail at Microsoft? Take way 2. Microsoft takes passwords away from sending, step by step from the end of January 2027.

**Step by step**
1. Open the list "Mailboxes" and press "Connect a mailbox". Fill in the address, the mail server, the user name and the password.
2. Open Decisions, choose "Connect a provider account", read the address and the server, and sign with your passkey.
3. Press "Send a test". It goes to the mailbox itself. Look whether it arrived, and who it is from.
4. Make a paper for your own second address and send it by email. Read the page before you say yes.
5. Look in the inbox, and in the spam folder, of the second address. Look in "Mail sent".
6. Try what goes wrong: change the password at the provider and send again. The mailbox has to say that it is paused. Give the new password; what waited goes on.
7. Send to an address that does not exist. It has to stand in "Mail that did not arrive".

**What it costs:** nothing to register and nothing to us. You pay your provider for the mailbox, as you do now.

## Way 2: Outlook

**What the owner of the platform does once**
1. Sign in to the Microsoft Entra admin center with a work account that may register apps. A private account is not enough.
2. Register one app, for accounts of any company and private accounts. Enter the one return address, which ends in `/steps/back`.
3. Give it four rights and no more: `openid`, `email`, `offline_access` and `Mail.Send`. With these it can send, and cannot read any mail.
4. Make a client secret. Copy its value, not its ID. **Write the day it ends into your calendar, with a reminder a month before.** It can be good for two years at most. When it has ended no mailbox at Outlook sends: the log then says `MAIL_APP_KEY_REFUSED`, and the emails say that the app's own key is not accepted. Make a new one and put it into the file; no company has to do anything. Emails that waited for more than a day by then are closed as not sent and have to be sent again.
5. Put the secret into a file on the server.

**What a builder does once:** let the program read that file, open the way to Microsoft, and start the part that sends.

**What you need for the try:** one mailbox of Microsoft 365 for business, one free private Outlook account, and one address somewhere else that receives.

**Step by step**
1. In "Mailboxes" press "Connect Outlook", then "Sign in at Microsoft". Choose the business mailbox and write down what the page there asks you. In some companies the administrator has to agree first.
2. You come back to a page that says after a few seconds what became of it. If it did not work it says why, and what to do.
3. Sign with your passkey in Decisions.
4. Press "Send a test". Open the email where it arrived and read **which address it is from**.
5. Press "Who the test is from" and type that address. No paper goes before this. If it is another address than the mailbox's, stop, end the mailbox, and tell the builder what you saw.
6. Send a paper of about 100 KB to your second address, then one just under 2 MB. Look in the inbox, and in "Sent" at Outlook.
7. Take the app away at Microsoft (myaccount.microsoft.com, "Apps"). Send again: the mailbox should pause. This can take up to an hour.
8. Press "Sign in again" and choose the wrong account. It has to refuse. Then choose the right one: what waited goes on.
9. Do steps 1 to 5 again with the private account.

**What it costs**
- Registering: we found no fee. Microsoft calls its free directory free of charge, but asks for a credit card to check who you are, and one of its pages also asks for an Azure subscription. Look at what it shows before you agree.
- The business mailbox: a paid licence for one person, unless you have one. Look the price up at Microsoft.
- The private account: nothing.
- "Verified publisher", for many companies later: no fee found. It needs a partner account at Microsoft and a web address of your own. Until then its page calls the app "unverified".

## What was not found out

No mail server and no Microsoft service was ever called. All tests run against a stand-in of our own. Only the real try shows:
- which sender Outlook puts on an email when a private account was made with another provider's address;
- whether Outlook changes the name, the sender or the number of a message;
- how large one email may really be, and how long Microsoft asks us to wait when it is busy;
- the exact words and the number of lines on Microsoft's page;
- whether an Azure subscription is needed to register the app;
- how soon a mailbox stops after the app was taken away;
- whether your emails land in the spam folder. That depends on settings of your web address, which your provider can tell you about.

## Where the facts come from

Microsoft's pages on registering an app (`learn.microsoft.com/entra/identity-platform/quickstart-register-app`) and on its free directory (`learn.microsoft.com/azure/cost-management-billing/manage/microsoft-entra-id-free`), read through a search on 29 December 2026. The two years of a secret come from answers of users and a page of another company, not from an official page. Everything else stands with its sources in `docs/execution/packets/MAIL-1.md`.
