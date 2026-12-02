# Notification Feature Handoff

## What was built

- **Phase 1 — database:** added `device_token` and `notification` to `schema_v4_clean.sql`.
- **Phase 2 — Firebase project:** skipped; Firebase Console setup remains manual.
- **Phase 3 — backend:** Firebase initialization and the `FIREBASE_CREDENTIALS_BASE64` configuration are in `BE/src/main/java/com/example/pbl6/config/FirebaseConfig.java` and `BE/src/main/resources/application.properties`. Notification persistence, REST, after-commit dispatch, SSE registry, and business triggers are in `BE/src/main/java/com/example/pbl6/{controller/NotificationController.java,service/NotificationService.java,service/NotificationDispatcher.java,service/SseRegistry.java}` and the related service/repository/entity/DTO files. Tests were added under `BE/src/test/java/com/example/pbl6/`.
- **Phase 4 — Android:** FCM token registration, background handler, and tap/foreground handling are in `mobile-app/src/services/notifications/`, `mobile-app/App.tsx`, and `mobile-app/index.ts`. The inbox and unread badge are in `mobile-app/src/screens/portal/NotificationsScreen.tsx` and `mobile-app/src/store/useNotificationStore.ts`; native setup is in `mobile-app/app.json`.
- **Phase 5 — desktop web:** authenticated direct-backend SSE and abort/retry behavior are in `FE/src/services/notificationStream.js`; `FE/src/contexts/NotificationsContext.jsx` starts the stream for the authenticated session and refreshes unread count. The inbox is `FE/src/pages/notifications/NotificationInboxPage.jsx`; its navigation badge is `FE/src/components/notifications/NotificationLink.jsx`, included in `FE/src/components/layout/PortalLayout.jsx` and `FE/src/components/layout/Navbar.jsx`. `FE/src/services/api.js` exposes the configured API base URL.

## Verification

- **Phase 5, verified in this step:** `cd FE && npm test -- --run` — 5 files, 18 tests passed; `npm run lint` — completed with existing project warnings; production `npm run build` with `VERCEL=1` — passed. The build was directed to `FE/dist`, not the backend static directory.
- Added FE tests cover the direct backend URL, bearer header, event handling, stream cancellation, and stream restart on token change/logout.
- **Phase 4, previously verified:** Expo public config validation and Android and web exports passed. `npx tsc --noEmit` reported existing errors in `Motion.tsx`, `ChatScreen.tsx`, and `HomeScreen.tsx`; it reported no errors in the Phase 4 files.
- **Not verified live:** real MySQL import/operation, backend-to-browser SSE delivery in a browser, live Android FCM delivery, Android notification behavior after a full app kill, or a live end-to-end inbox/unread-count session.
- The backend notification test classes are present, but this handoff does not claim a successful backend test run or real-MySQL run.

## Remaining manual steps, in order

1. In Firebase Console, register an Android app with package ID `com.azurebay.hotelbookingapp`.
2. `mobile-app/google-services.json` is already present, ignored by Git, and its configured Android package name is `com.azurebay.hotelbookingapp`; keep the Firebase Console registration and this file aligned.
3. Set `FIREBASE_CREDENTIALS_BASE64` to the base64-encoded service-account JSON in `BE/.env` and in Railway. Keep the source JSON outside Git.
4. Set Vercel's `VITE_API_BASE_URL` to the Railway backend API origin (absolute `https://...` URL); the SSE client intentionally rejects a missing or relative URL so it cannot use a Vercel proxy.
5. Build and install the Android development client:

   ```bash
   cd mobile-app
   eas build --profile development --platform android
   ```

6. On a real Android device, log in, confirm a `device_token` row exists, swipe the app away from recents, trigger an assignment from the web as a manager, and verify the system notification arrives and opens the app when tapped.
7. Set Railway `CORS_ALLOWED_ORIGINS` to include the exact Vercel production domain (and any deployed preview/custom domain that must connect). `SecurityConfig` already permits the `Authorization` header; the origin must be configured before live browser SSE testing.

## Phase 6 test script from the guide

- **Backend:**
  1. `POST /api/devices` with a dummy token; confirm one row is created and repeating the token does not duplicate it.
  2. Assign a maintenance request and confirm the intended account gets a `notification` row.
  3. Check `GET /api/notifications/unread-count`, mark a notification with `PATCH /api/notifications/{id}/read`, then check the count again.
- **Desktop:** log in as `maintenance1` (dummy-data password `123456`) in a browser. In another session, log in as `manager` and assign a maintenance request to `maintenance1`; verify the first browser shows the live toast without a refresh.
- **Android:** install the development build, log in as `maintenance1`, confirm `device_token` exists, swipe the app away from recents, assign a maintenance request as `manager` from the web, and verify a system notification appears and its tap opens the relevant app screen.
- **FCM isolation:** Firebase Console → Messaging → send a test message to the token in `device_token`. If that succeeds but backend-triggered delivery does not, investigate Spring dispatch/configuration.

## Acceptance checklist

- [ ] **Not done:** two new tables are in the schema and existing schema is untouched; clean MySQL 8 import with `dummy_data.sql` has not been run in this handoff.
- [x] **Done:** Firebase credential files are not tracked; `mobile-app/google-services.json` is ignored.
- [x] **Done in code:** notifications persist before after-commit push/SSE dispatch, and each delivery channel is isolated from persistence/business work by dispatch error handling.
- [x] **Done in code:** dispatch uses the after-commit transaction phase.
- [x] **Done in code:** mobile logout attempts device-token deletion; web logout/token changes clean up the SSE connection. FE tests verify stream cancellation and token-change restart; live backend deletion was not verified.
- [ ] **Not done:** killed-app notification on a real Android device has not been tested.
- [ ] **Not done:** live desktop toast delivery in a browser has not been tested against the deployed backend.
- [ ] **Not done:** inbox and unread count have not been verified live against MySQL on both clients.

## Known issues

- `mobile-app` dependency installation reported 12 npm audit findings: 3 moderate, 8 high, and 1 critical. Review with `cd mobile-app && npm audit` before release.
- The FE currently has no token-refresh endpoint/handler. The SSE provider reconnects whenever `AuthContext` receives a changed token; a future refresh flow must update that context token. A stream 401 logs the user out.
- The backend SSE registry is in memory and supports one backend instance; multi-instance deployment needs a shared pub/sub mechanism.
- Production Vercel origin configuration and direct backend URL configuration remain deployment tasks.
