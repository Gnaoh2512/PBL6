Implement a notification feature in this repo. The full spec, SQL, and reference code are in
docs/NOTIFICATION_GUIDE.md. Read it completely before writing anything. Where the guide and the
overrides below conflict, the overrides win.

REPO LAYOUT

- BE/ Spring Boot backend: all Java work goes here
- FE/ Web frontend (desktop)
- mobile-app/ Expo React Native app (Android only)
- ai-service/ Out of scope. Do not touch it.
- schema_v4_clean.sql is the DB source of truth. Add the two new tables there.
  dummy_data.sql must still import cleanly, and init_database.ps1 must still work.
- Backend is deployed on Railway, FE on Vercel.

GOAL

1. Android app: real system notification even when the app is fully killed (Firebase Cloud Messaging).
2. Desktop website: live notification only while the site is open (Server-Sent Events, no service worker, no Firebase on web).
3. Both: in-app inbox with unread count, persisted in a `notification` table.
   No iOS. No web push.

OVERRIDES

- Firebase credentials come from env var FIREBASE_CREDENTIALS_JSON (the full service-account JSON
  as a string), falling back to FIREBASE_CREDENTIALS_PATH for local dev only. Inject
  Optional<FirebaseMessaging> so the app still starts without credentials (FIREBASE_ENABLED=false).
- The web client must connect to the backend's API URL directly for SSE, not through a Vercel proxy.
  Update CORS to allow the Vercel origin and the Authorization header.
- Read the existing code first and match its conventions: Spring Boot version, base package, how
  the current account id is resolved from the JWT, JPA vs JDBC, DTO and exception style, FE
  framework and API client, mobile navigation and auth flow.

RULES

- Only add the two new tables. Do not modify existing tables or columns.
- Do not rewrite existing business logic. Only add notificationService.notify(...) calls at the end
  of the relevant existing methods, using exactly the trigger table in the guide. Add no other triggers.
- A notification failure must never break the business operation: catch and log.
- Dispatch after DB commit (TransactionalEventListener AFTER_COMMIT, fallbackExecution = true).
- Never commit secrets (google-services.json, Firebase service-account JSON). Add them to .gitignore.
- All endpoints require authentication and use the account id from the JWT, never from request params.
- Logout must delete the device token (mobile) and abort the SSE stream (web).
- Skip Phase 2 (Firebase console setup); that is done manually. Use placeholders and list
  exactly what I must configure.

PROCESS
Work through guide phases 1, 3, 4, 5 in order (6 is a test checklist). After each phase: build or
compile, run existing tests plus tests you add, then print a short summary of the files changed
and anything that needs a human decision. Continue to the next phase unless something is blocked.

FINISH WITH

- Manual setup steps (Firebase project, google-services.json location, Railway env vars)
- Exact commands to build the Android dev build and run the end-to-end test from the guide
- The guide's final acceptance checklist, with each item marked done or not done
