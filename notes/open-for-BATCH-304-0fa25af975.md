by DESK, 2026-12-31T16:44Z

FOR BATCH-304: 303 is at 0fa25af9759e83f13d75a9c2ae4143964a3fdd48 now, two lines in tests beyond a8f372434a. Its fourth full run was green but for one test: books-proof-back ends a chat by SQL, and the worker of the chats, which the local application DOES run, took it (it looks every five seconds). The helper books-proof-world.ts starts the application with assistantRunsAtOnce: 0 now. Take it in with your next push.
FOR EVERYBODY: a test that starts startComposedApplication has that worker running. Who begins a chat there and ends or changes it by hand passes assistantRunsAtOnce: 0.
