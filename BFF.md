# BFF Overview

## Purpose

This document describes the existing Next.js BFF and its remaining legacy auth/cookie behavior. Paths below are relative to `web/` unless stated otherwise.

As of 2026-12-05, signed-in foreign profile viewing and follow/unfollow with notifications are merged in PR23/24 by owner confirmation. The current task connects follower/following lists to the existing profile counters. Existing guest-readable published posts/avatar files retain their visibility.

## Agreed migration direction

The owner approved retiring the custom BFF gradually; see the [decision](docs/DECISIONS.md#2026-11-29-постепенный-отказ-от-bff). The target browser contract is `/api/v1/*` on the application's origin, routed by a proxy to NestJS. The first stage is implemented: one external Next rewrite routes `/api/v1/*` to `${API_URL}/api/v1/*`; login/logout/me/renew use it without per-endpoint BFF handlers. Other scenarios remain on the old BFF.

NestJS owns persistent HttpOnly session cookies, session checks/renewal/revocation and CSRF protection for the new routes. The browser holds an opaque secret only in its cookie; PostgreSQL holds SHA-256. Renewal writes occur at most daily during foreground activity, with up to one day of idle-accounting granularity. GET `/me` and SSR never renew. The cookie expires 90 days from the last recorded renewal; revocation and account state are checked independently of renewal frequency.

Migrate one complete scenario at a time, beginning with login, logout and the current user. Implement its backend contract, update browser callers and any SSR cookie forwarding, verify the complete flow, then remove the obsolete BFF routes. Check persistence across browser restarts, logout/revocation and compatibility with registration/confirmation. Do not add a dedicated Next handler merely to duplicate a new backend endpoint.

The three obsolete Next handlers `app/api/auth/{login,logout,me}/route.ts` and the unused `useAuthStatus` hook have been removed. Their callers use the new session API. Registration/confirmation/resend now use the same-origin Nest API directly; their three Next handlers are removed. Update, OAuth and shared token/refresh helpers retain remaining consumers. Devices and notifications now use the same-origin NestJS API; socket-token and the notification BFF handlers have been retired. Admin remains a separate restoration task.

Scope:

- `app/api/**` route handlers
- `src/shared/api/server/bffFetch.ts`
- `src/shared/api/server/cookies.ts`
- `src/shared/api/server/bffResponse.ts`

## High-Level Flow

1. Client calls local Next.js API route (for example `/api/public-user`, `/api/subscriptions/my-payments`).
2. Route handler proxies request via `bffFetch(...)`.
3. `bffFetch` calls backend at `${API_URL}<backend_path>`.
4. BFF forwards backend `Set-Cookie`, keeps auth token logic server-side, and normalizes response payloads.

## Core Components

### `bffFetch` (`src/shared/api/server/bffFetch.ts`)

- Supports two forms:
  - `bffFetch('/path', options)` -> `{ res, setCookie }`
  - `bffFetch(nextResponse, '/path', options)` -> writes cookies to `nextResponse`, returns `Response`
- Reads access cookie (`access_token` in dev, `__Host-access_token` in prod) and sets `Authorization: Bearer <token>`.
- Handles refresh on `401` with single-flight (`refreshPromise`), then retries original request.
- Extracts `accessToken` from auth JSON responses, removes it from payload, persists it in HttpOnly cookie.

### `cookies` helpers (`src/shared/api/server/cookies.ts`)

- `getSetCookie(...)`: safely reads all `Set-Cookie` headers.
- `rewriteAccessCookieForProd(...)`: rewrites access cookie to `__Host-access_token` in production.
- `forwardSetCookie(...)`: appends rewritten cookie headers to `NextResponse`.

### `buildJsonResponse` (`src/shared/api/server/bffResponse.ts`)

- Normalizes backend responses to stable JSON output.
- Preserves status and handles empty/non-JSON bodies safely.

## Route Map

The remaining BFF map records legacy frontend contracts plus implemented public registration. New session routes below bypass these handlers through the rewrite. Opaque session secrets stay in HttpOnly cookies and must not enter JavaScript or legacy Bearer/refresh flows.

Remaining BFF auth routes:

- `POST /api/auth/update` -> backend `/api/v1/auth/update`

### Session API through the same-origin rewrite

| Browser/backend endpoint          | Response                                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/auth/login`         | `200 {ok:true}` + new session cookie; generic `401 INVALID_CREDENTIALS` for invalid credentials or unavailable account |
| `GET /api/v1/auth/me`             | `{userId:string,profileId:number,userName,email,isBlocked:false,usernameSetupRequired:boolean}`; no access is `401 UNAUTHENTICATED`                  |
| `POST /api/v1/auth/logout`        | Idempotent `204`, current-session revocation and expired cookie; database failure is not successful logout             |
| `POST /api/v1/auth/session/renew` | `200 {renewAfterSeconds}`; `Set-Cookie` only when the server actually extends the session                              |

Mutations require the exact configured `PUBLIC_WEB_URL` Origin, `X-CSRF-Protection: 1` and JSON content type. Missing/null/foreign Origin is rejected; no credentialed cross-origin CORS is enabled. Headers such as Host/X-Forwarded-Host do not establish the trusted origin. Responses use `Cache-Control: no-store`.

For HTTPS the host-only cookie is `__Host-session; Secure; HttpOnly; SameSite=Lax; Path=/`; local HTTP uses `session` without Secure. The cookie contains a random 32-byte secret; no session secret appears in JSON or client storage. `PUBLIC_WEB_URL` alone enables session auth without SMTP. Without it, session endpoints return `503`.

SSR calls NestJS directly in the explicit `serverApi` session mode, forwarding only the session cookie with `cache: no-store`; it does not run legacy refresh or renew cookies. Browser login succeeds only after `/me` is confirmed. Logout network errors are reported instead of replacing the user with a guest; explicit guest null cannot fall back to stale SSR initial data.

The activity hook has no polling timer. It uses foreground entry/focus/trusted input and the server's remaining cooldown, including no-op responses, so a browser restart does not restart a full daily delay. The database independently limits writes across tabs. Account blocking, expiry and revocation are checked during authorization; a late renew response cannot revive a revoked row. See the [session guide](docs/features/session-auth.md).

### Posts API: creation/viewing accepted; editing/deletion connected in current branch

Viewer precondition (web integration step): browser feed readers send optional `X-Expected-Viewer` (current /auth/me userId, or `guest` for public guest reads). Personal feed and public all routes compare it with the viewer obtained from the session; mismatch returns409 VIEWER_CHANGED before reading posts. This header never grants identity or rights, carries no session secret and changes no DTO. Requests without it preserve the existing server/SSR contract. Browser409/401 clears the actor feed and resets /me to unknown before rechecking; failed recovery cannot retain old actor data. Personal SSR snapshots are not visible initialData: first display requires the browser feed request to validate the expected viewer. Public preview/guest SSR data remain usable.

`POST /api/v1/posts` requires the existing session guard, exact Origin/custom CSRF header and JSON. It accepts `{description,location?,childrenMetadata:[{uploadId}]}`: description1–500characters,1–10distinct canonical photo IDs, owner only from session, no arbitrary fields. After locking owned upload rows in stable order, it rechecks wall-clock expiry/attachment and file existence, then creates the post, ordered links and expires_at=NULL in one transaction. Invalid/foreign/expired/missing/already-used photos return400 IMAGE_UNAVAILABLE without a partial post; an exact retry by the same owner with the same ordered IDs, description and location returns the existing post instead of creating a duplicate. Different data or attachment order remains an error. Unexpected database failures roll back and use the sanitized500 response.

`POST /api/v1/posts/image/render` requires the existing session/Origin/CSRF/JSON checks. It accepts `{uploadId,aspectRatio,zoom,filterId}` with the existing editor ratios, zoom1–2.2 and nine known presets. Only an owned, unexpired, unattached source can be processed. Sharp crops centrally and applies the ordered sRGB filter operations; the response is a new temporary image DTO. The original remains intact. Processing reuses the storage concurrency/pixel/time limits, with no new dependency or public access to drafts.

Guest-readable endpoints: GET `/api/v1/posts/:postId`, `/api/v1/posts/:postId/images/:uploadId`, `/api/v1/posts/all/:cursor` and `/api/v1/posts/user/:profileId[/:cursor]`. Published content is public by owner decision; missing/unverified/blocked-owner content returns404 or is excluded from feeds. Temporary photos retain the private image API. Public DTOs include numeric ownerId/profileId, username, description/location, ordered image metadata and timestamps, never account UUID/email/session data. Responses use no-store; files also nosniff. Posts return the current author avatar and real like count/state; guest isLiked is false.

Personal feed (restore-personal-feed, backend step implemented): GET `/api/v1/posts/feed/:cursor` requires a session and returns the existing `{items,totalCount,pageSize,nextCursor}` page with the unchanged public post DTO. It selects only the session actor's own posts and followed authors, applying the existing visibility rules to rows, count and cursor. Personal ordering is createdAt/id descending (asc is rejected400); pageSize defaults to12, max50. The endpoint reuses PostImagesGuard for a read-only session check without renewal or mutation CSRF; the guard sets private no-store/nosniff headers including errors. No Next handler is added. Guest requests return401; unknown/unavailable/out-of-scope cursors return400 INVALID_CURSOR. Cursor validity is checked after reading the page so a concurrent boundary deletion cannot appear as an exhausted feed. Public endpoints remain guest-readable. Web SSR and browser /feed now select this endpoint for a confirmed signed-in viewer; preview and confirmed guests keep public data. Unknown SSR session in feed mode skips post loading and reports postsError for the UI recovery step. SSR uses the unchanged session-cookie forwarding/no-store path; browser requests pass AbortSignal and reject late results for another viewer. Exact requested page sizes and explicit null nextCursor avoid skipping a post or inventing another page. Follow success clears only the actor personal page chain before invalidation, preserving independent public detail. UI now distinguishes loading, empty, end and error states. Next-page retry preserves loaded cards; INVALID_CURSOR restart cancels and clears the actor page chain then reloads cursor0, without restoring SSR initialData. Failed queries pause interval/focus/reconnect refetch until manual recovery; closing the viewer resumes a cancelled initial read. Owner manual acceptance is pending.

Feeds accept pageSize1–50, sortBy=createdAt and asc/desc; defaults are12for global and8for profile. The profile cursor can be supplied in the existing path or query form; contradictory cursors are rejected. Stable createdAt+id comparison stays in PostgreSQL to retain microsecond precision, totalCount is real, images are hydrated in one batch query. A missing/unavailable/wrong-profile cursor returns400 INVALID_CURSOR. This does not open the foreign-profile screen.

The existing editor now requests processed copies, publishes their ordered IDs with description/location, and refreshes the home/profile queries. Browser feed readers and SSR use the NestJS public endpoints. Three replaced Next handlers (POST posts, GET posts/public and posts/user/[userId]) are removed after tracing callers. The replaced PUT/DELETE posts/[postId] handler is also removed in the current branch; translate and shared BFF helpers remain. Draft originals/location/dimensions survive a failed publication; prepared IDs are reused for an uncertain-response retry. Preview keeps the selected ratio through crop/filter/publish. Creation/viewing passed owner manual acceptance and PR18 is merged; editing/deletion passed owner acceptance in PR19 and are merged.

### Post image API through the same-origin rewrite

NestJS now implements `POST /api/v1/posts/image` (multipart `files`, up to 10 JPEG/PNG/WebP files, 20 MiB each), `GET /api/v1/posts/image/:uploadId` and `DELETE /api/v1/posts/image/:uploadId`. POST returns `{images:[{uploadId,url,width,height,fileSize,createdAt}]}` in input order; URLs use the application origin. The session guard runs before multipart parsing, requires the configured Origin and `X-CSRF-Protection: 1` for mutations, and bounds concurrent uploads. Multipart POST requires a boundary; DELETE keeps the existing JSON Content-Type requirement. Session/login JSON checks are unchanged.

Previews require a current session and ownership of an unexpired upload. Missing, foreign and expired IDs return `404 IMAGE_NOT_FOUND`; preview responses are private/no-store, nosniff and same-origin resource policy. Deletion checks ownership and locks the database row; a failed file removal leaves its metadata for retry. Failed batches remove their processed files, and incoming files are cleaned after handling. Disk and database operations are not a single atomic transaction; crash recovery and scheduled cleanup remain the next lifecycle step.

The existing editor now uses these same-origin session endpoints directly. Image uploads are sent sequentially, one file per request, keeping the Next proxy limit at 21 MiB rather than buffering a 200 MiB batch. A failed batch rolls back known successful uploads; abort on unmount/account change stops subsequent sends. The two replaced image BFF handlers have been removed after tracing their only callers. Remaining BFF routes and shared Bearer/refresh helpers are preserved. Creation of posts and public image access remain separate. `GET /api/v1/posts/image/draft?uploadId=...` returns available owned images without renewal; JSON `POST /api/v1/posts/image/draft` with `{uploadIds:string[]}` extends only unexpired owned uploads to 30 days from server time. Both accept up to 10 IDs and omit unavailable/foreign IDs without revealing their status. A minute worker deletes up to 50 expired records per pass with row locks/skip-locked; it keeps metadata when unlink fails and scans bounded portions of managed directories for abandoned files. Draft locking and post-lock wall-clock expiry prevent reviving an expired upload.

Draft text/settings remain in browser storage, keyed by account UUID. Saving also renews the owned server images; opening only checks availability. A failed request preserves local text, and missing/expired photos are removed from the draft with a localized request to select them again. A legacy global draft is adopted only after all image IDs prove current ownership; the unchanged source is cleared only after the account-scoped copy succeeds. The editor is inert only while requests are in progress to avoid overwriting concurrent input. Post creation and the processed crop/filter results passed owner acceptance in merged PR18.

### Registration and email confirmation (own backend)

The three registration routes are public NestJS endpoints. Browser adapters call same-origin `/api/v1/auth/{registration,registration-confirmation,registration-email-resending}` through the rewrite, with no Next BFF handler or legacy access/refresh flow. These endpoints issue no authentication cookies and do not create or renew a session.

- Registration sends `{ email, password, userName }`. Nest validation selects these fields and does not trust a client email-link `baseUrl`; the backend uses its configured `PUBLIC_WEB_URL`. A new email returns `202 { ok: true }`. An existing email returns `409 EMAIL_ALREADY_REGISTERED` with `fields.email`, without an account ID or verified/blocked state; it creates no new mail and does not change the existing account.
- Confirmation forwards only `{ confirmationCode }` and preserves the backend's empty `204` response. Invalid, expired or already consumed codes return `400` with code `INVALID_CONFIRMATION`.
- Resending forwards only `{ email }` and preserves generic `202 { ok: true }` responses, including addresses that do not need another email and cooldown cases.

Validation errors use `{ error: { code, message, fields? } }`, where `fields` can contain `email`, `password` or `userName` messages. An unavailable username returns `409` with `USERNAME_UNAVAILABLE`. The frontend handles this shape locally; the legacy login error contract remains separate. Rate limiting and temporary unavailability are reported by the backend as `429` and `503`.

After signup, the localized `/email-verification?email=...` screen explains that a confirmation email may arrive and offers resending. Emailed `/email-verification?code=...` links display an explicit confirmation button: loading a page never consumes the code. The legacy home-page `?code=...` handler follows the same rule. Successful confirmation displays a sign-in action and does not establish a session. The sign-in form now calls the own session API below; email confirmation itself still creates no session. The user flow and manual check are documented in [registration](docs/features/registration.md).

Other routes:

- `GET /api/public-user` -> backend `/api/v1/public-user`
- `GET /api/profile` -> backend `/api/v1/users/profile` (fallback: `/api/v1/profile`)
- `GET /api/subscriptions/my-payments` -> backend `/api/v1/subscriptions/my-payments`

## Legacy Refresh Path Rules

These rules describe the retained access/refresh implementation, not the planned server-session model. There are two different refresh paths and they must not be mixed:

- BFF route path (inside Next app): `/api/auth/update`
- Backend path (inside API_URL service): `/api/v1/auth/update`

`bffFetch` performs server-to-backend calls, so its internal refresh request must use backend path.

## Fix Applied (2026-02-17)

Issue:

- Users could be logged out after access token expiration because refresh did not work reliably.
- Root cause: refresh request in `bffFetch` used backend host + BFF path (`${API_URL}/api/auth/update`) instead of backend path.

Changes made in `src/shared/api/server/bffFetch.ts`:

1. Added explicit constants:
   - `REFRESH_BFF_PATH = '/api/auth/update'`
   - `REFRESH_BACKEND_PATH = '/api/v1/auth/update'`
2. Switched internal refresh fetch to `${API_URL}${REFRESH_BACKEND_PATH}`.
3. Updated 401 guard to skip refresh recursion for both path forms.

Expected effect:

- After access token expires, BFF refresh uses correct backend endpoint and session remains authenticated when refresh token is valid.

## Notification transport migration

Notifications now use private REST history/read state and native EventSource through the same-origin rewrite. The replaced notification BFF handlers, socket-token bridge and Socket.IO/polling adapters were removed after tracing their consumers. Existing shared BFF helpers and dependencies remain for other scenarios; no dependency or lockfile change was required. Owner UI acceptance is pending.

## Operational Rules For Unmigrated BFF Endpoints

While maintaining an existing BFF scenario:

1. Proxy backend calls through `bffFetch`.
2. Normalize responses via `buildJsonResponse`.
3. Preserve `Set-Cookie` using `forwardSetCookie`.
4. Keep token/cookie logic server-side only unless a task explicitly requires a narrow client bridge.
5. Update this document when route map or auth/cookie behavior changes, identifying migrated routes and remaining legacy consumers.

New own-backend scenarios follow the migration direction above; these maintenance rules do not require creating another BFF wrapper.

## Own profile with a numeric address

`/profile/<profileId>` uses the existing session `/me`, where `userId` remains the internal UUID and `profileId` is the separately generated positive PostgreSQL integer. `/profile` and `/my-profile` lead to the current account’s numeric address. The numeric page and metadata no longer fall back to the old public-user/posts API. The general-information GET/PUT scenario is also migrated below; the avatar scenario is migrated below; public profile viewing remains separate.

`HEAD /api/v1/profiles/:profileId` uses the same rewrite, without a new Next handler. With an active session it returns `200` with no body for a verified, unblocked profile, `404` for missing/hidden profiles or invalid numeric IDs, and `401` without valid authentication. Success and errors are `no-store`; database failure remains 5xx. It discloses existence to authenticated users, which the owner accepts. It never returns email, username or session secrets and never renews the session. A matching session-required GET is now implemented in this branch; it is described below. Browser and SSR callers now use the session-required GET; guests retain the existing sign-in prompt.

SSR session requests support only GET/HEAD, forward session cookies and use `no-store`; mutations remain browser requests with CSRF protection. The owner page checks the requested ID against `/me.profileId`, including after client cache changes. Signed-in users can view another visible profile through the new GET; missing profiles still display a real404. Guests see the existing sign-in prompt. Deployment requires migration `0002_profile_public_id.sql` before the new backend. See the [profile plan](docs/plans/own-profile-uuid.md).

## General information: migrated scenario

`GET /api/v1/users/profile` now reads the authenticated owner’s general information, with session-cookie authorization and no-store on success/errors. It returns the existing form fields using numeric `id`, stable nullable country/city codes and a nullable YYYY-MM-DD birth date, without email or session secrets. Account selection uses only the UUID from the current session; query parameters do not select another owner. GET does not renew or write the session. Migration0003 is required first.

The existing settings form calls GET/PUT directly through the same-origin rewrite. The obsolete `app/api/users/profile/route.ts` handler is removed, including migration of the direct own-profile reader in the create-post widget. The avatar POST/DELETE handler is also retired in the current branch; no new per-endpoint BFF is added.

`PUT /api/v1/users/profile` now saves the authenticated owner’s allowed general-information fields in one atomic UPDATE, returning204. It requires the existing exact Origin/custom-header/JSON CSRF check. Unknown fields are rejected, string input is validated and normalized, username uniqueness uses the existing database index, location uses the existing selector codes, and nullable date-of-birth is a YYYY-MM-DD calendar date with the existing minimum age13 rule evaluated in UTC.400 includes error.fields; a taken name returns409 USERNAME_UNAVAILABLE, without partial writes; database errors remain5xx. Account identity, email and session state cannot be supplied as update fields. General-information and device controls are connected; avatar controls are restored in the current branch. Payment/account-management remain separate scenarios. The client scopes query data and drafts by account UUID, sends selector codes instead of translated labels, clears optional values explicitly, and refreshes the form plus /me after success. A PUT failure preserves the draft; PUT204 followed by failed reload is reported as saved-but-refresh-failed.

## Active sessions migration

NestJS implements owner-only `GET /api/v1/sessions` through the existing same-origin rewrite. It returns `{current, others}` with UUID, nullable connection IP/User-Agent and recorded activity; no secret/hash, no renewal or cookie writes, no-store including errors. This backend stage preserves the old `/api/v1/auth/*` URLs. The existing devices cards and both termination actions now use this API. `DELETE /api/v1/sessions/:sessionId` revokes an owned other session; `DELETE /api/v1/sessions/terminate-all` preserves the current login. Both enforce Origin/CSRF/JSON; clients send X-Session-Id from the displayed current entry to reject stale cross-tab actions with409. The three legacy `/api/auth/sessions*` handlers (GET, DELETE-one, DELETE-all) are removed after migrating their callers. UUIDs remain identifiers, not credentials. The account-scoped query/mutations hide prior data after logout/account changes; failures of revocation or list refresh are visible, with no false success.

## Existing profile frontend restoration

The preserved profile header/grid/viewer and URL handlers are connected again. Owner header data still uses session-authenticated `/api/v1/users/profile`, without falling back to the legacy public-profile API. Posts and selected-public-post loaders retain their existing legacy contracts until their backend tasks are implemented; loading failures remain local to the relevant section. The public-post server mapper retains the existing ownerId field so a post does not gain owner controls merely by appearing on the owner's profile URL. No BFF route is added or removed by this frontend restoration.

## Post description and deletion restoration

NestJS now implements owner-only `PUT /api/v1/posts/:postId` with session, Origin/CSRF and strict `{description}` validation (trimmed 1–500 characters). An atomic owner-scoped update changes description/updatedAt and returns 204; missing and foreign posts both return 404. The existing frontend calls PUT/DELETE directly through the same-origin rewrite with the CSRF header; no per-endpoint BFF remains. Successful mutations refresh home/profile queries, and description updates refresh SSR viewer data. Late callbacks after account/post changes do not alter the current editor.

Owner-only `DELETE /api/v1/posts/:postId` returns 204 with the same session/CSRF checks and 404 for missing/foreign posts. Upload rows are locked in creation order, then the post; removal of links/post and expiration of its image metadata commit atomically. Existing cleanup runs after commit and retains failed unlinks for its next pass. Expired photos cannot be renewed as drafts or republished. No schema migration is required.

## Avatar restoration: backend API

Migration0006 adds profiles.avatar_upload_id referencing shared image metadata. Existing draft/file cleanup and post attachment paths exclude current avatars independently of expiry. The existing avatar controller/modal/crop now call the same-origin NestJS API with CSRF. Both callers are migrated and the obsolete avatar POST/DELETE BFF is removed. Public avatar visibility is agreed, while mutations remain owner-only.

NestJS implements owner-only POST/DELETE `/api/v1/users/profile/avatar` and public GET `/api/v1/users/profile/avatar/:uploadId`. POST reuses the session/Origin/CSRF guard before multipart: one `file`,10MiB, JPEG/PNG matching decoded content, square crop up to512pixels. It returns the existing `{avatars:[{url,width,height,fileSize,createdAt}]}`. Replacement locks the owner profile and atomically switches its file reference; the prior file expires and existing cleanup retries deletion after commit. DELETE is owner-only/idempotent204. Only the current avatar of a verified/unblocked account is publicly served (no-store/nosniff); old/unknown/unavailable URLs return404. Profile DTO and posts.avatarOwner read the current file without extra per-post queries. No new storage provider/dependency is added.

The controller keeps profile data as the confirmed avatar source, scopes late callbacks to the current account and aborts upload on unmount. Confirmed upload/delete updates the existing owner profile cache and refreshes profile/home feeds, without resetting general-information text drafts. Crop failure is explicit; the original is never silently uploaded instead of the selected crop. Manual acceptance remains pending.

## Post likes: backend API

Migration0007 adds post_likes with a unique account/post pair and cascade on post deletion. The existing feed/viewer heart buttons now call this API through the shared proxy; no per-endpoint BFF is added. The replacement API will use the shared same-origin proxy, session and CSRF checks; no new Next handler is planned. Notifications/SSE remain a separate subsequent task.

PUT/DELETE `/api/v1/posts/:postId/like` reuse the session/Origin/CSRF guard and return `{likesCount,isLiked,likesAvatars,likesUserName}`. A visible post row lock serializes changes with deletion, and the unique pair makes repeated requests idempotent. Public detail/global/profile feeds return real counts, at most3 public avatar URLs and nullable likesUserName of the latest visible liker, using the same two batch aggregate/rank queries without per-post queries. The name is returned even if the liker has no avatar; blocked/unverified names remain excluded. Independent avatar ranking preserves the existing three avatar URLs. Optional valid session cookies personalize isLiked without renewing the session; missing/invalid cookies remain guest reads, while database errors remain errors. No profile/account UUID or email is exposed.

Public SSR post readers use serverApi session:'optional': forward only session-cookie when present, allow cookie-free guest reads, never send legacy Bearer tokens or renew from GET. Existing session:true retains its missing-cookie rejection. Feed/profile caches include viewer UUID and prevent stale account queries from fetching for another logged-in user. Initial home data is bound to the SSR viewer; the existing /me read is memoized within server rendering. Confirmed mutations update account-scoped lists and viewer, then invalidate active queries; guests use the existing sign-in route. Manual acceptance remains pending.

## Like notifications: persistence and private REST API

Migration0008 adds notifications. A newly inserted foreign like creates a recipient-owned notification within the same transaction, with a snapshot of the actor username. Self-like and retries create no notification; unlike/re-like preserve the existing timestamp/read state. Unique(actor,post) enforces deduplication. Post deletion clears only the FK, preserving history; no existing likes are backfilled. Existing like HTTP response/session/CSRF behavior is unchanged.

The existing header widget calls the private REST API and SSE stream directly through the same-origin rewrite. Its layout, pagination, dismissal and automatic read after three seconds at 75% visibility are preserved; activation also confirms read through the existing PUT API. Replaced notification BFF/socket callers and handlers have been removed; owner UI acceptance is pending.


GET /api/v1/notifications[/cursor] requires a valid session and returns the existing page/item DTO plus kind:'post-like'|'follow'|'post-comment'|'comment-reply'|'comment-reaction'|'message'/actorName for frontend localization. Each record contains id/message/isRead/notifyAt/createdAt; notifyAt derives from createdAt and isRead from readAt. Only the authenticated recipient is queried; no actor/account UUID or secret is returned. Responses/errors are private/no-store/nosniff, GET never renews the session.

Query: pageSize1–50/default12, sortBy=notifyAt, sortDirection=asc|desc/defaultdesc, optional isRead=true|false, and a positive numeric cursor in path or query. Contradictory/foreign/unknown cursors return400 without revealing ownership. Stable PostgreSQL createdAt+id comparison preserves microsecond precision, including a cursor whose read-state changed. totalCount respects isRead, notReadCount covers the owner's entire unread history.

PUT /api/v1/notifications/mark-as-read requires session/Origin/CSRF/JSON and {ids:number[]} (1–100 positive integer IDs; duplicates deduplicated). One atomic owner-scoped UPDATE changes only unread rows, returns204, and preserves existing readAt on retry. Foreign/missing IDs are ignored without disclosure. Unexpected database failures remain sanitized5xx and do not produce partial updates. No new migration is required beyond0008 from the previous step.


GET /api/v1/notifications/stream uses the existing cookie session, authenticated by NotificationsGuard before any SSE response. The stream route precedes the numeric cursor route. It returns text/event-stream with private/no-cache/no-store/no-transform semantics and X-Accel-Buffering:no. No session secret/token/account identifiers are returned in SSE payloads.

ready is emitted after subscription with {}. After commit of a new recipient notification, changed carries only {notificationId}; a real mark-as-read update emits changed with {}. Failed transactions, self-like, retries, unlike/re-like and already-read IDs do not emit false changes. Connections are isolated by recipient; REST remains the source of persisted history after reconnect.

Limits are10streams/account and1000/process (429/503 before SSE headers), with a16Ki-character pending-event cap through NestJS. Heartbeat/session validation runs every15seconds without renewal; failure/revocation/expiry/block ends the stream. Abort before subscription, disconnect/unsubscribe and application shutdown release resources. retry is5000ms. This is in-process delivery for one backend instance; distributed delivery is outside this stage. The frontend replacement is connected; obsolete notification BFF/socket code is removed.

The header uses UUID-scoped query keys and remounts on account changes. EventSource ready/changed signals trigger a coalesced REST refresh; ready also refreshes after reconnect. Native reconnect handles network failures; a closed HTTP stream retries after five seconds, with all listeners/timers/connections disposed on cleanup. Opening the panel refetches history. Read state updates only after server success; each concurrent read request has its own error handler, without restoring an old whole-list snapshot over new SSE data. Localization uses plain React text and the existing content dictionary.

The owner accepted the original SSE scenario on 2026-12-05 and requested a four-second toast for new foreign likes. For a newly committed notification, changed contains only {notificationId}; read-only changes and ready keep empty objects. The existing Alert is reused after a successful REST refresh, consuming queued IDs exactly once per mounted stream lifecycle, including IDs received during initial synchronization. Account/session secrets and text remain outside SSE. ready/reconnect does not replay old toasts; REST contracts are unchanged. The owner accepted the updated scenario on 2026-12-05. The shared named like summary is connected below posts in both the feed and viewer, including general/profile/SSR mapping and mutation responses. No per-endpoint BFF or migration was added.

## Authenticated profile view: connected browser and SSR

GET /api/v1/profiles/:profileId requires the existing session and returns only id/userName/aboutMe/avatars/userMetadata (publications/following/followers) and isFollowing/isFollowedBy for the session viewer. Guests and invalid/revoked/expired/blocked/unverified viewer sessions receive401 before target lookup. Authenticated requests with malformed/missing/blocked/unverified target IDs receive404; database failures remain sanitized500. Responses/errors are no-store, GET does not renew or set cookies.

One query selects the permitted profile fields, existing public avatar metadata and real post count, using the existing post-owner index. It does not expose email/account UUID/first or last name/location/birth date/session data, paid status or private relationship identifiers. Follow counts and booleans are now derived from the database, not invented defaults. Existing own-profile GET/PUT stay separate. HEAD retains its lightweight existence query and shares target validation/visibility with GET.

The owner chose signed-in-only profile pages; published post/avatar file reads remain guest-readable by the prior contract. The existing screen now uses this API: SSR forwards only the session cookie with no-store, supplies initialProfile tied to the checked visitor, and replaces the previous HEAD preflight with one GET. Browser queries use viewer-scoped keys, AbortSignal and before/after account checks;401 revalidates /me,404 refreshes the server route, and failed access does not render cached profile data. The owner screen keeps its separate own-profile reader. No migration/dependency/env/infra change is needed.

Foreign-profile integration preserves the existing header/grid/pagination/viewer and forwards likesUserName to the viewer. SSR postId loading verifies ownerId against the profile URL; a mismatched post is not displayed. Changing accounts remounts the profile view and refreshes SSR data; guests cannot receive initialProfile. The replaced Next handler app/api/public-user/profile/[profileId] was removed after both callers migrated; /api/public-user and other BFF routes/helpers remain. The new backend stage adds real follower/relationship fields; mutation callbacks and owner counter rendering are connected. noindex is unchanged; subscriptions/messages/OpenGraph remain separate tasks. Owner acceptance and merge of this profile integration were confirmed in PR23.

## User follows: backend stage

Migration0009_user_follows adds one directed follower/followed relation with a composite primary key, self-follow check, account FKs and reverse index; createdAt is preserved on retries. Apply0009 before starting this backend version: profile/post reads reference this table. It is applied to isolated test databases and now to the local working database after a private backup; the updated local backend is ready, existing data is preserved.

PUT/DELETE /api/v1/profiles/:profileId/follow require the existing session/Origin/CSRF/JSON checks and return204. Omit the body or send {}; nonempty fields, null and arrays return400. Actor UUID comes only from the session; malformed/missing/blocked/unverified targets return404, self-follow400 SELF_FOLLOW_FORBIDDEN. Valid repeats do not add duplicates or change the date. A transaction and shared lock on the target account keep it available during the write while allowing parallel followers; unique constraints/rollback handle retries/failures. Errors are sanitized/no-store, no renewal/Set-Cookie is introduced. A newly inserted edge now creates a follow notification in the same transaction; duplicate PUT on an existing edge does not.

Own-profile GET now includes userMetadata.following/followers. Session-required profile GET also includes those counts and isFollowing/isFollowedBy; post detail/global/profile feeds return isFollowing for the optional session viewer (false for guests). These use shared indexed SQL expressions within existing read queries, not extra per-post requests. Counts exclude blocked/unverified counterpart accounts; stored links remain and become visible again when the account is available. Internal IDs/email/session data are not exposed.

The profile button and existing post-menu callbacks are connected through one useFollow hook. The button is absent on the owner profile; guests use the existing localized sign-in route for actions. A confirmed204 updates only the current actor’s target profile/post flags, then rereads actual counters; no client counter arithmetic or whole-cache rollback is used. Followers/following lists are tracked separately for a subsequent PR; the broader follow direction remains open. No new BFF handlers/dependencies/env/infra are added.

Follow mutation pending state is shared by actor/target, suppressing duplicate clicks across controls. Cache updates/cancellation/invalidation are actor-scoped for public-profile, profile-posts, home-posts and own settings; late results do not alter another account. A changed/unmounted target prevents stale navigation/toasts. Follow failure preserves prior cached state;401 revalidates /me and uses the existing sign-in flow. The real ownerId/isFollowing are carried through browser/SSR/feed/profile-viewer mappers, so Unfollow reflects the outgoing edge even without mutual following. Own header counters preserve backend metadata while deriving publications from the existing posts query. The preview fallback clears the prior account’s new isFollowing field. Lists remain a separate next PR; follow notifications/SSE are connected with the existing neutral four-second toast; cross-browser live count guarantees are not implemented. The owner accepted this UI stage and confirmed PR24 merged; its CI passed.

## Follow notifications and event types

Migration0010_follow_notifications adds kind with default post-like and database checks (post-like/follow; follow has no postId). Existing like history/dates/read state are preserved. No actor/recipient uniqueness is added for follow: unlike likes, a new subscription after DELETE creates a new unread notification while previous records remain. Duplicate PUT while the edge exists produces no new record/signal; DELETE does not delete or change history. Pre-existing subscriptions are not backfilled.

FollowsService snapshots the actor username and inserts a kind:follow record atomically with the new edge. Failure rolls back both; changed{notificationId} is emitted only after commit to the recipient. One explicit NotificationEventsModule is imported by identity/app and exports the same registry used by likes/history/SSE; there is no second event bus, new dependency or infrastructure.

REST returns the persisted kind and uses the existing owner/cursor/read-state contract. The header row and toast share a localized plain-text formatter; follow uses the person-add icon, likes retain heart, legacy message is a fallback. Alert’s optional icon argument preserves existing callers and four-second neutral styling. Existing SSE pending IDs/cleanup/account guards remain unchanged. After a private backup,0010 is applied locally and backend ready. The owner accepted the scenario and confirmed PR24 merged; lists are the current separate task, sounds remain deferred.


## Followers/following lists

PR24 is merged by owner confirmation. GET /api/v1/profiles/:profileId/followers and /following require the existing session and return no-store without session renewal or Set-Cookie. The existing profile availability check returns404 for missing/blocked/unverified targets. Invalid list parameters return400; database failures remain sanitized500.

Parameters: pageSize defaults to20, maximum50; cursor is the previous nextCursor, passed unchanged. Unknown, repeated or malformed parameters are rejected. Response: {items:[{id,userName,avatars}],nextCursor:string|null}; no internal account IDs, emails or session data. Visibility matches the existing counters. Newest links come first, ties by descending public profile ID. The cursor preserves PostgreSQL microseconds and its position survives removal of the preceding link. New links above the cursor appear after reload; pages are not a frozen snapshot of a changing social graph. Each read fetches at most pageSize+1 rows, using the existing direction indexes; no per-member queries or full graph response. No schema changes, BFF route, dependencies or infrastructure added. The profile counters link to separate follower/following pages; the owner authorized publishing the PR after removal of the standalone reload button.


List client integration uses the same-origin proxy directly, without a new Next API handler. Entity getProfileFollows forwards the untouched nextCursor through URLSearchParams and AbortSignal. Routes /profile/:id/followers and /following share a page-level component and validate direction/ID before rendering; SSR reuses the existing authenticated profile read, producing404 for an unavailable target and preserving noindex. Guests see the sign-in action. The prior modal presentation was rejected by the owner and replaced.

The page scopes InfiniteQuery by viewer/profile/direction, guards late results against account changes, revalidates /me on401, preserves loaded rows on a failed next page, and removes list cache on leaving. There is no standalone reload control; entering the page reads fresh data, and retry after an error can reset pages and reread counters. The existing profile counters/layout/follow actions remain, with counters now linking to the pages. Account changes remount content and do not reuse another viewer’s SSR profile. No backend, cookie, CSRF, infrastructure or migration change in this UI correction.


## Post comments

GET /api/v1/posts/:postId/comments is guest-readable for an available post. Query pageSize defaults to20/max50; cursor is the preceding nextCursor (positive comment ID belonging to the same post). Unknown/repeated/invalid fields return400, unavailable posts404. DB timestamp/id ordering returns newest first; the UI will render chronologically and prepend older pages. Response {items:[{id,ownerId,userName,avatarOwner,text,createdAt}],commentsCount,nextCursor}; ownerId is a public profile number, no account UUID/email/requestId. Counts and rows exclude blocked/unverified comment authors. Existing post detail/global/profile DTOs include commentsCount without per-post requests. Reads/errors are no-store, no renewal.

POST /api/v1/posts/:postId/comments reuses the existing session/Origin/CSRF/JSON guard. Body {text,requestId}; text is trimmed,1–2000 Unicode code points, no NUL/invalid Unicode, rendered as plain text. requestId is UUIDv4, unique per actor. Repeating the same post/text/key returns the original comment/count; reusing the key for changed post/text returns409. Other author/time fields are rejected. Responses return201 {comment,commentsCount}; author/date come from server. Share locks keep the post/owner/actor available through the transaction and coordinate with deletion/blocking. Post deletion cascades comments.

Migration0011_post_comments is required before this backend runs: comments and indexes, post-comment notification kind, partial actor/post uniqueness only for post-like. Legacy like/follow records/read state remain. Each new foreign comment inserts a notification atomically; own comments and retries do not. Existing singleton SSE sends changed{notificationId} after commit; a notification write failure rolls back the comment and emits nothing. Stored kind returns through notification REST with actorName and fallback message, post removal keeps history with null postId. Frontend forms/list/localized bell/toast are connected; no live cross-browser comment-list sync, edit/delete, new BFF handlers/dependencies/env/infra added.


The existing feed and viewer inputs call one usePostComments mutation with account/post/text-scoped drafts and UUID request keys. Unchanged retry preserves the key; changed text receives a new one. Late results do not affect a different actor/target or erase newly typed text. Only cached feeds containing the target post are cancelled before count updates; unrelated initial loads remain active. History is requested only for the open viewer. Latest20 are rendered chronologically; older pages prepend, a confirmed POST resets to a bounded fresh window and scrolls to the submitted ID once. Failed reread is a list error, not another POST.

Home media/comments controls now open the existing viewer above the still-mounted feed at ?postId=ID, including guests. URL back/close preserves loaded feed position; polling/focus-refresh and infinite loading pause during viewing. The direct link reads the public post through the existing Nest endpoint, without bypassing profile auth. Empty/invalid targets show a return action. Detail cache is actor-scoped and integrated into existing follow cache updates, so menu state remains current. Comment history/author fields are plain React text; notification kind:post-comment is localized by the shared bell/toast formatter with message-circle and existing four-second neutral styling. No sound or cross-browser comment-list SSE sync is introduced. Owner manual acceptance and push remain pending.


## Comment editing/deletion

PR26 is merged by owner confirmation. PUT /api/v1/posts/:postId/comments/:commentId accepts only {text} with the existing trimmed1–2000 Unicode validation; only the comment author may edit. DELETE accepts no body or {}, author or post owner may delete. Existing session/Origin/CSRF/JSON guard applies, guests401 and unavailable/foreign targets404. Hidden/unverified comment authors are unavailable for both reads and mutations. PUT returns {comment,commentsCount}; DELETE returns {commentsCount}. Creation date/order is unchanged, no new notifications/read-state changes occur.

Migration0012_comment_actions adds an immutable request_hash (backfilled from existing UTF8 text) and deleted_at. Deletion clears the body and keeps a marker/id/key/date; list/count exclude it, cursor boundaries may still use it. Authorized repeated DELETE is safe; PUT and old POST never revive a deleted record. After edit A→B, retry of the original A returns the same resource in its current state, B with that key is rejected. Hash/marker/internal IDs never enter public DTO. Shared row-lock transaction serializes edits/deletion, count SQL is reused. Existing comments/notifications are preserved by migration; local0012 is applied after private backup, frontend is connected and PR27 merge was confirmed by the owner. Backend must be updated together with0012; replies are connected below; reactions stay in a following PR.


Frontend actions use existing session viewer/post-owner data, without per-row auth requests or trusting browser roles. CommentItem renders scoped ⋯/inline editor and shared confirmation;2000Unicode validation and six locales remain. Cache cancellation/count updates are shared with creation. Per-actor/post mutation scope serializes create/edit/delete; patches preserve loaded pages/cursors, clear only the submitted unchanged draft, and never affect a different actor/target. Counts update in feed/profile/detail and comments caches without client arithmetic. Empty-positive windows recover via next page or a once-per-window bounded latest-page reread; zero counts have only the existing empty state. Initial detail/comments reads are awaited rather than cancelled without data. Read errors cannot turn confirmed server mutation into false failure. Reply support is described below; reactions remain a future PR. No new notification/SSE transport was added for edit/delete.


### Replies (0013)

Migration0013 adds nullable root_id/reply_to_id, self-FK, pair/not-self checks and a thread cursor index. Existing comments remain roots, text/hash/date/history/read state are preserved. Notifications permit kind:comment-reply and nullable comment_id=target with SET NULL. Its FK is DEFERRABLE INITIALLY DEFERRED so both post/comment references can clear during a post cascade regardless of trigger order. Drizzle does not model deferrability: one explicit ALTER CONSTRAINT supplements generated SQL; the generated snapshot is untouched.

GET /api/v1/posts/:postId/comments returns roots only, including neutral anchors with id/unavailable/createdAt/repliesCount when available replies remain under a deleted/hidden root. Normal entries add rootId/replyToId/replyToName/repliesCount. GET /api/v1/posts/:postId/comments/:rootId/replies reads available replies, latest20/max50 with earlier cursors; non-root or foreign cursor is rejected. Hidden target names are NULL. Counts include available roots+replies, never anchors.

POST /api/v1/posts/:postId/comments/:targetId/replies reuses session/Origin/CSRF/no-store and text/requestId validation. Server resolves the same-post root, target visibility and request identity (original text hash+post+replyTo); no caller-defined graph. PUT/DELETE apply unchanged author/post-owner rights to replies. Mutation responses add rootId/root canonical state (nullable if the root has no visible content or replies), preserving loaded root history without a full reset.

Inserted foreign reply creates kind:comment-reply with recipient=actual target author and commentId=target. The ordinary root comment still notifies the post owner. Own/retried replies emit nothing; notification failure rolls back the reply, SSE.changed follows commit. Existing private REST/bell/neutral toast formatter handles the new kind in six locales; no new transport or BFF handler.

Frontend expands a flat thread, paginates older replies and reuses the current item/editor/delete/composer. Reply mode shows the target and cancellation; draft/requestId are actor/post/target bound, unchanged target keeps the key. Success rereads only the target thread and canonical root/counts; loaded roots/feed scroll remain. Empty-positive threads fetch an older page or one guarded latest page. Editing/removing a root/reply updates canonical root state, and removed target names become neutral in cached replies. Cross-browser SSE updates notifications, not the comment lists. Local0013 applied after private backup; owner manual acceptance and push remain pending.


### Notification targets and exact comment context (0014)

New post-comment/comment-reply notifications store sourceCommentId=id of the created row atomically; existing commentId remains the reply recipient target. Old history has NULL source, without inferred backfill. Deferred SET NULL FK preserves history/read-state on post cascade; generated snapshot is untouched and explicit deferrability is in SQL.

Private notification REST adds target:{postId,commentId|null}|null. Post availability is checked through its author; unavailable/deleted posts and follow records have no post target. Source ids are joined only to the same post, legacy rows fall back to postId without inventing a comment. All target metadata remains recipient-scoped/private and IDs are public numeric IDs; the client builds the localized href. GET stays read-only. By owner clarification, clicking an inbox record calls existing PUT mark-as-read; passive75%/3sec remains.

GET /api/v1/posts/:postId/comments/:commentId/context is public/no-store like comments. It returns {root,comment,commentsCount}: one canonical root/neutral anchor and the exact available selected row, both nullable, without downloading a history page. Missing/hidden/deleted comment has no author/body; an available branch can remain, unavailable post404. A specifically addressed unavailable root can return a neutral zero-reply marker; ordinary lists still omit such empty anchors. Same-post lookup and existing projection/visibility/counts are reused. Normal cursor chains are unchanged.

Inbox links use the existing localized home/feed viewer at ?postId=ID&commentId=ID, scroll=false and panel dismissal. Context has its own actor/post/target query; root/reply rendering merges it without writing fake pages into normal cursor chains. Mutations patch both caches, including cleared bodies/target names and real counters. The selected thread opens and scrolls to the record with a temporary highlight. A repeated click invalidates only the exact context; a fresh client focus token reopens a collapsed thread while count-only patches preserve the token. Deleted targets remove stale focused rows and show neutral availability. Close cleans both query parameters; Back preserves mounted feed state. Legacy source-less notices open the known post.0014 applied locally after private backup, owner acceptance/push pending. No new BFF handlers, transport, dependency or infrastructure.


### Comment reactions (0015)

Migration0015 adds post_comment_reactions(comment_id,account_id,emoji), PK(comment,actor), source-controlled six-emoji CHECK and comment CASCADE/account RESTRICT FKs. notifications permits kind:comment-reaction with partial actor/comment uniqueness; existing kinds/constraints/history are preserved. Existing nullable comment/source references and deferred SET NULL retain history after post deletion. Generated snapshot is untouched.

PUT /api/v1/posts/:postId/comments/:commentId/reaction {emoji} sets a canonical choice, DELETE with no body/{} removes only the session actor choice. Existing session/Origin/CSRF/no-store guard, strict six-emoji validation and same-post/author visibility apply to roots and replies; unavailable targets404. Response {commentId,reactions:[{emoji,count}],myReaction} has only positive available-actor counts. PUT/DELETE retries are idempotent, not server toggles; visible replies under deleted roots remain valid targets. Actor is never accepted from the request body.

Comment read/create/edit DTOs include reactions/myReaction. Public comments/replies/context reuse optional viewer resolution once per request (no renewal, invalid session reads as guest); guest myReaction=null. Summary queries aggregate selected normal IDs in a batch and exclude blocked/unverified reactors. Neutral anchors retain their minimal shape and no reaction actions. Existing cursor/context contracts and top-level notification fields are unchanged; exact field assertions are updated/checked.

First foreign PUT stores notification atomically with the reaction, recipient=target comment author, commentId/sourceCommentId=target. Partial uniqueness preserves original history/date/readAt across PUT retry/replacement/remove-readd; own/delete actions emit no notice. Existing changed signal follows commit only for a newly inserted notice; source target/bell/toast6locales and click/passive read reuse the existing infrastructure. Notification failure rolls back the reaction, without a signal.

Shared EmojiPicker owns presentation/selection only; comments own API/auth/target rules. Existing root/reply renderer shows positive emoji counters and selected state; same selected click sends DELETE, another sends PUT. Writes share the existing actor/post mutation scope with edit/delete/create to prevent stale response overwrite. Reads/caches for affected comments/replies/context are cancelled/patched; unrelated feed/detail reads are left alone, focusToken/cursors/scroll/draft are preserved. Failed writes leave confirmed state and show the existing error alert. Guest action uses sign-in.0015 applied locally after private backup, owner acceptance/push pending. No new BFF handlers/dependencies/env/infra.


## Direct messaging PR01 — backend read stage (in progress)

PR01 merged as PR35 by owner confirmation. PR02 additions below supersede its original status/DTO limits.

No new Next BFF handlers: the existing same-origin `/api/v1/*` rewrite targets NestJS. All implemented messaging endpoints require a valid session and `X-Expected-Viewer` equal to the current `/me.userId`; this header verifies the session actor and grants no permissions. Missing/invalid header returns 400, another valid UUID returns 409 `VIEWER_MISMATCH`. Responses, including authentication/access failures, are `Cache-Control: no-store`; no session/account secrets are returned.

- `POST /api/v1/messaging/direct`, JSON `{profileId:number}` → 200 Conversation. Registered users can start a single shared dialog without following. Recipient must have an available verified, unblocked profile; self is 400, unavailable recipient 404. Reject unknown body fields. Existing Origin/CSRF checks apply; 10 creation/open requests per minute per session actor, bounded per-process limiter, then 429 `RATE_LIMITED`.
- `GET /api/v1/messaging/conversations?cursor=...` → `{items:Conversation[],nextCursor:string|null}`, 20 items, most recent activity first with deterministic creation/id tie-breaks. Only actor-owned dialogs.
- `GET /api/v1/messaging/conversations/:id` → Conversation, for directly opening an older dialog without loading every list page. Same actor/participant checks and identical foreign/missing 404.
- `GET /api/v1/messaging/conversations/:id/messages?cursor=...` → `{items:Message[],nextCursor:string|null}`, 30 items, newest first. UI reverses for chronological display; nextCursor loads older rows exclusively. Foreign and nonexistent dialog return identical 404 `CONVERSATION_NOT_FOUND`.

Conversation: `{id,peer:{profileId,userName,avatarUrl},lastMessage:null|{id,text,createdAt,isOwn},createdAt,unreadCount}`. Message: `{id,conversationId,authorProfileId,clientMessageId,text,createdAt,deliveredAt:string|null,readAt:string|null}`. No account UUID/email/session metadata in response. Existing history is participant-only; blocking/unverified recipient prevents new get-or-create requests, while prior conversation history is retained.

Cursors are opaque to callers: list encodes activity timestamp, creation timestamp and UUID; history encodes conversation scope, timestamp and UUID. Microseconds remain intact. Wrong scope, extra/duplicate query fields and malformed IDs/timestamps return 400; pageSize is fixed. List may move when a message arrives; client must deduplicate by id and refresh its first page.

`POST /api/v1/messaging/conversations/:id/messages`, JSON `{clientMessageId:UUIDv4,text:string}` → 200 Message, with the same precise timestamp/DTO as history. Only these two fields are allowed. Text is preserved as entered; reject blank text, more than 10 000 Unicode code points, NUL or unpaired UTF-16 surrogates. Author and creation time are server-owned. Session/expected-viewer and Origin/CSRF are required, participant access is checked before insert. A repeated author/clientMessageId with identical dialog/text returns the same saved message; changed text/dialog returns 409 `MESSAGE_ATTEMPT_CONFLICT` without another write. The key is scoped to the author; another participant's identical key is independent. A lost response must be retried with the original key/body. Limit 30 valid send requests/minute per session actor (including retries); 429 uses the existing per-process limiter. Client retains the original attempt until successful retry, including after a temporary limit failure.

Web UI now uses these endpoints: profile Message action, direct dialog URL, cursor list/history and composer. Private reads are browser-only after me, actor-scoped and tagged with a current-mount validation token. Unknown send outcomes retain the original UUID/body; confirmed sends preserve newly typed text. Late mutation acknowledgements wait for an active history read with cancelRefetch=false before patching its current cache. On session expiry/viewer mismatch the actor cache is removed and me is reset to unknown. Migration0016 is now applied to the working local DB after a verified private backup. The backend was restarted from the checked build; /ready is200 and unauthenticated POST direct through web-proxy is401 (previously route404). Authenticated manual acceptance is still pending. PR02 implements realtime/read status below; groups remain a later card.


## Messaging PR02 — WebSocket and receipts

HTTP remains the source of message text/history and the send transport. `GET /api/v1/messaging/undelivered` returns at most30 incoming undelivered Message DTOs as `{items,nextCursor:null}`; clients drain until fewer than30 after acknowledging each batch. `GET /api/v1/messaging/unread` returns `{count}` across all actor conversations. Both reject query fields, require the same session/expected-viewer and no-store policy. Conversation adds `unreadCount`; Message adds nullable `deliveredAt/readAt`. Existing records backfill unknown timestamps as NULL, not inferred reads. Recipient receipt updates are monotonic; read implies delivery.

Socket.IO4 uses websocket only at `/api/v1/messaging/socket` with `addTrailingSlash:false` on both client and gateway (avoids the Next308 redirect) through the existing Next external rewrite, without a new route handler. Middleware validates exact configured Origin, the HttpOnly session cookie and `auth.expectedViewer` before dispatch; expectedViewer is a precondition, not authentication. Session state is rechecked on frames and every30s while idle, without renewal. Limits:16KiB payload,1000 connections/process,10/account,60 frames/10s/socket; heartbeat15s/10s timeout. ACKs are `{ok:true,...}` or `{ok:false,error:{code,message}}`, never raw errors.

Client frames: `message.delivered` / `message.read` with `{ids:UUID[]}` (1–100 distinct incoming IDs), `presence.watch` with `{profileIds:number[]}` (at most100 accessible profiles), `typing.set` with `{conversationId,typing:boolean}` (participant-only). Mixed foreign/unknown batches fail atomically without identifying the offending ID. Server events: `messaging.ready {profileId}`, `messaging.changed {conversationId?}`, `presence.changed {profileId,online}`, `typing.changed {conversationId,profileId,typing,expiresAt}`. Hints contain no message text; protected HTTP refreshes actor caches and pending deliveries on ready/reconnect. Lost read ACKs retry idempotently; bounded reconnect exposes recovery UI.

The global AppShell provider keeps one connection per tab. Online means at least one authenticated active connection; unknown/disconnected presence is shown as unavailable. Typing expires after5s and clears on stop/disconnect; client refresh is capped at one per3s. Delivery means a recipient client fetched the message, even outside the chat. Read requires the specific incoming message to occupy at least50% of its height (or50% of the viewport when oversized), continuously1s in a focused visible tab. Container mount, focus/scroll/keyboard viewport changes and unmount are tracked; opening a chat or bell is not itself a read.

Migration0017 adds durable per-message receipts, nullable notification message FK/constraints and historical backfill; the direct pair is immutable. New sends atomically persist message+receipt+one `kind:message` notice targeting `{conversationId}`. Existing notification SSE/bell receives it; optional X-Expected-Viewer is checked for browser notification reads/mutations. Message-read marks its notice read; notice-read does not mark the message read. Localized bell/toast links open the existing dialog, with no popup while that conversation is actively visible/focused. Groups, editing, attachments, push and E2EE remain later tasks. In-memory gateway/presence fanout assumes one backend process; durable recovery uses PostgreSQL, multi-instance fanout is not implemented.

Local PR02 runtime: migration0017 applied after a private backup verified with pg_restore --list; backend restarted and /ready200. Authenticated HTTP plus WebSocket upgrade/ready/presence ACK through localhost:3000 verified after the trailing-slash fix. PR02 owner manual acceptance and push/PR approval remain pending.


## Messaging PR03 — editing and deletion

This section supersedes the earlier Message/preview text contract. Message adds `editedAt:string|null`, `deletedAt:string|null`, `version:number`; `text:string|null` is NULL only for a global deletion tombstone. LastMessage adds `deletedAt:string|null` and nullable text. Original send timestamps/receipt fields remain; internal original-text fingerprints and account IDs are never selected into DTOs.

- `PATCH /api/v1/messaging/conversations/:id/messages/:messageId`, JSON `{text,expectedVersion}` →200 canonical Message. Only author, nondeleted and not hidden for actor, strictly before4h after createdAt by DB wall clock checked after row lock. Same text is a no-op; real edits increment version/set editedAt.409 MESSAGE_VERSION_CONFLICT preserves draft for explicit rebase;409 MESSAGE_EDIT_EXPIRED for expiry. Same Unicode/blank/10000 text limits as send.
- `DELETE` on the same URL, JSON `{scope:'self'|'everyone'}`. Self hides any participant-visible message for that actor, idempotent204. Everyone is author-only with no time limit; returns200 canonical tombstone even on repeat. Text is removed, identifiers/receipts retained. Returning the tombstone lets the client immediately clear history/preview even if the subsequent GET fails. Foreign/missing/unavailable message failures are identical404 MESSAGE_NOT_FOUND.

Existing session, expected-viewer, exact Origin/CSRF, no-store and sanitizer remain;30 valid lifecycle requests/minute per actor use existing limiter. Unknown body fields are rejected. Reads filter hides before pagination and select the last actor-visible preview; all-hidden retains an empty conversation. Deleted/hidden incoming messages do not contribute unread/undelivered and do not receive fabricated readAt. Related notice is dismissed/read and target:null; edit/delete create no notice. Late legitimate recipient receipt ACK remains idempotent and reveals no content.

Edit/global-delete send existing post-commit hints to both participants; self-hide to actor tabs only. Current actor caches clear/patch all loaded representations immediately, then refresh; send reconciliation uses a fresh protected GET instead of injecting a potentially superseded HTTP snapshot. Original send retry compares an internal SHA-256 fingerprint and returns current canonical state, never restoring edited/deleted/hidden content. Migration0018 backfills existing fingerprints/version0 and adds message_hides/lifecycle constraints. No new dependency, BFF handler, polling, socket frames, env or infrastructure.

Local PR03 runtime: migration0018 applied after a private verified backup, backend ready. Authenticated send/edit/everyone tombstone/self-hide plus WS hints through localhost:3000 PASS after restarting the local Next dev process; temporary fixtures removed. Owner manual acceptance and push/PR remain pending. Message menu/copy are frontend-only, forwarding remains PR04.


## Messaging PR04 — reply context, forwarding and reactions

Message extends the PR03 canonical DTO with `replyTo:null|{id,author:null|{profileId,userName},text:string|null,state:'available'|'deleted'|'unavailable'}`, `forwardedFrom:null|{profileId,userName}`, `reactions:{emoji,count}[]`, `myReaction:string|null`. Quotes are current actor-visible fragments (160characters), not historical text snapshots. Deleted/hidden source content is not returned; a tombstone message itself has null context/attribution and empty reactions. Internal forward source/account IDs remain server-only.

POST messages accepts optional `replyToId` for a live visible anchor in the same conversation. Original clientMessageId/text/context retries return canonical state without revalidating a now-deleted source for an already-persisted attempt; changed context conflicts409. `GET conversations/:id/messages/:messageId/context` returns `{anchorId,items,olderCursor,newerCursor}` with up to30 messages around an accessible anchor. Optional direction older/newer and scoped cursor page bounded windows; fetching does not acknowledge read. Unknown queries/cross-anchor cursors400, unavailable anchor404; hide filter precedes LIMIT.

All routes retain required session/expected-viewer, no-store, exact Origin/CSRF for mutations and existing per-actor limiter. Context/summary queries are batched and return only public profile fields. Migration0019 preserves original message text/lifecycle/receipts/notices, adds context/attribution and one reaction per actor/message; generated snapshot is retained but excluded from ordinary AI-review. Forward/reaction route details are recorded with their implementation stages.


PR04 forwarding: `POST /api/v1/messaging/conversations/:id/forward`, exact JSON `{messageId,clientMessageId}` →200 canonical Message. Target membership and live nonhidden source membership are required; content/public original author are server-owned. Source is locked during copying, personal visibility rechecked after the wait. Chain forwarding retains original public author; the private source ID and reply quote never leave the server. Original removal/edit does not revoke a saved copy. Editing forwarded text clears its public attribution, keeping internal retry identity. Same author/attempt with another target/source conflicts409; a saved retry resolves before revalidating a now-hidden source and never revives a hidden/deleted target. One normal message receipt/notice, post-commit hints only, existing shared30 send requests/minute limit.


PR04 reactions: `PUT conversations/:id/messages/:messageId/reaction` with exact `{emoji}` sets one active emoji, `DELETE` on that route removes it (empty body or `{}`); both return `{messageId,reactions,myReaction}`. No server toggle: retries are idempotent. One supported Unicode RGI sequence is validated with native Node24 properties/NFC (text-presentation forms get VS16 when needed), not the comments6emoji allowlist; plain text/multiple emoji/overlong input400. Shared comment picker default behavior is unchanged.

`GET .../:messageId/reactions?emoji=...&cursor=...` returns up to20 `{profileId,userName,avatarUrl,emoji}` and nextCursor bound to message/filter. Only a participant of a live actor-visible message can mutate/read; foreign/hidden/deleted target404. Counts/list consistently exclude unavailable profiles. Existing limiter60 reaction requests/minute, session/expected-viewer and mutation Origin/CSRF apply. Global deletion clears reactions transactionally; personal hide preserves peer-visible reaction state. Reactions emit private messaging hints after commit, never new bell notices or text edit versions.

### Messaging PR05: preferences (код проверен, runtime отдельно)

PATCH /api/v1/messaging/conversations/:id/preferences меняет персональные настройки, GET conversations?folder=hidden даёт скрытые. ConversationDTO.settings={hiddenAt,muteUntil,mutedForever,pinnedAt}; main/hidden cursor scopes раздельны. Membership/session/expected-viewer/Origin/CSRF проверяет NestJS; same-origin proxy прежний, новых Next handlers/cookies нет. Hidden исключается из global message unread, direct URL не восстанавливает чат. WS actor hints сохраняются.

PR05 PATCH preferences также принимает mute:null|"forever"|{seconds:3600|86400}|{until:future ISO Z}. Duration считается сервером, expiry проверяется при отправке. Hide/mute подавляют только новый bell notice; receipt/message/actor WS hint не зависят от noticeId, прежняя история bell не удаляется.

PR05 PATCH preferences принимает pinned:boolean, лимит3 суммарно по папкам, 409 CHAT_PIN_LIMIT. Row lock account сериализует limit/notice eligibility. Первая страница выдаёт до3 pins и20 обычных чатов; cursor только по обычным, pins следующих страниц не дублируются.

PR05 message pins: GET conversations/:id/pins?cursor scoped pins:id, PUT/DELETE conversations/:id/messages/:messageId/pin (empty body). Direct participants share pins; session/viewer/CSRF/membership/live visibility обязательны. MessageDTO.isPinned:boolean, tombstone=false; bounded20 list. Global delete атомарно снимает pin, self-hide фильтрует reader only. Existing actor WS hints, без bell.

### Messaging PR06 uploads (код проверен, runtime подготовлен)

POST conversations/:id/uploads {id:clientUUID,name,size} резервирует owner/conversation-scoped файл, PUT uploads/:id принимает application/octet-stream, GET uploads/:id возвращает private status, DELETE отменяет только unclaimed upload. Prefix /api/v1/messaging, session/X-Expected-Viewer/Origin/CSRF сохраняются; same-origin proxy прежний, новых Next handlers нет. Сначала auth/target/size, затем bounded disk upload≤20MiB image/document или100MiB video. Reserve/ready идемпотентны,20pending/actor,2active/process, expiry24h. Filename/ext/header signatures проверяются; archives opaque/download-only, без распаковки/анализа/внешнего сервиса.

PR06 native media: GET/HEAD uploads/:id/file?viewer=actorUUID (только owner/unclaimed/unexpired) и conversations/:id/messages/:messageId/attachments/:attachmentId?viewer=actorUUID (participant/visible/live message). Query viewer — сверка текущего session actor для native img/video, не способ авторизации; HttpOnly cookie обязательна. Optional download=1; документы/архивы всегда attachment. private no-store/CORP/nosniff, безопасный filename, single Range206/416. Доступ проверяется до диапазона/метаданных, file handle открыт под DB locks. Next proxy buffer limit105MiB поддерживает single100MiB upload; backend route limits20/100MiB и posts20MiB прежние. Другие proxy requests могут буферизоваться до105MiB — не считать настройку route-specific.

PR06 send POST conversations/:id/messages принимает optional attachmentIds:UUID[0..10] в заданном порядке; text может быть пустым только с1..10 media. Original ordered IDs fingerprint неизменяем, retry проверяет canonical attempt до expiry/claim и не оживляет удалённое сообщение. Ownership/conversation/ready/unexpired/unclaimed проверяются под upload row locks, claim/links/message/receipt/notice атомарны. MessageDTO.attachments всегда array (deleted=[]), nested{id,filename,kind,mimeType,size,width,height}; internal upload IDs/path/owner/source не выдаются.

PR06 caption PATCH остаётся {text,expectedVersion}; пустой text разрешён только при existing ready attachments, окно4h/row version/author checks прежние. Attachment set не редактируется. Reply к media без caption показывает current filename как безопасный text summary; hidden/deleted source не раскрывает filename/attachment URL.

PR06 forward создаёт новые attachment associations с собственными media URLs и общими immutable blobs. Source delete не отзывает доступ copy; retry сохраняет source attempt. Global message delete атомарно убирает associations (hash остаётся), self-hide только закрывает reader access. Bounded background cleanup удаляет20 unreferenced claimed/expired pending blobs под row locks и старые incoming directories без чтения содержимого файлов.

PR06 list/quotes/pins/forward previews use caption or first attachment filename, без приватных source URLs. Notification kind/message receipt/WS protocol прежние; hidden/mute подавляют только новый bell, не delivery. При неизвестном результате COMMIT upload immutable file не удаляется вслепую: ready row может быть committed; иначе pending expiry/повтор очищают файл.

PR06 binary PUT использует session/X-Expected-Viewer и assertSessionOrigin (Origin + X-CSRF-Protection), без JSON-only assertSessionMutation; остальные JSON mutations сохраняют прежний guard. Локальная0022 применена после отдельно разрешённой проверенной backup-копии, backend актуален. Web-proxy PNG reserve/PUT/send/native GET/Range/foreign404 и forward после source deletion PASS; messenger page200. Ручная UI-приёмка и публикация PR впереди.

### Messaging PR07: voice (код и локальный runtime проверены)

Reuse private PR06 reserve/binary PUT/status/cancel and native GET/HEAD/Range, same session/viewer/Origin/CSRF. Допущены voice.weba (WebM/Opus) и voice.m4a (MP4/AAC) до20МиБ; сервер проверяет audio-only container/codec и bounded packet/sample timing, unknown/over300000ms отвергаются. WebM Opus framing и MP4 AAC-LC tables/fragments/mdat coverage проверяются независимо от заявленной duration. Это не entropy decoder; реальные browser codecs проверяет владелец. New dependency music-metadata13.3.0 отдельно разрешена; proxy/env/infra прежние.

MessageAttachment и upload DTO получают durationMs:number|null, kind расширен voice. Старые media durationMs=null. LastMessage/replyTo получают attachmentKind nullable для captionless previews; unavailable/deleted quote kind/text/author скрываются. Forward/claim/retry/delete/cleanup общие с PR06, receipts остаются read без отдельного played. Локальная0023/journal24 применена по отдельному разрешению после одной проверенной backup-копии, актуальный backend healthy; voice HTTP smoke через web proxy PASS. Browser/microphone приёмка владельцем.

PR07 UX revision: upload reservation accepts optional waveform:number[64] (integers0..1000), voice-only. Private upload/attachment DTO waveform:null|number[]; immutable reserve identity includes waveform. Display metadata is untrusted and never controls duration/auth. Additive0024 prepared; existing uploads null, forwards share protected waveform, tombstone attachments remain empty. Direct voice send reuses existing upload/message endpoints and stable attempt, not the general composer queue.

Local PR07 UX runtime:0024/journal25 applied under owner runtime approval after one verified backup; current backend /ready healthy. Voice waveform reserve/send/private read/Range/foreign denial/forward-after-delete through web proxy PASS. Optional waveform omission preserved for legacy uploads. Dev page PostCSS cache failure recovered by targeted generated dev cache invalidation, page200. No new handlers/env/infra/deps changes.
# PR08: messaging search

`GET /api/v1/messaging/search?q=...&conversationId=...&cursor=...` принадлежит NestJS, новых Next handlers нет. Обязательны session, `X-Expected-Viewer`, no-store; limiter30/min/actor. Query exact allowlist: q после trim2..200 Unicode code points, optional conversationId UUIDv4/cursor. Буквальная case-insensitive подстрока по текущему text/caption; `%`, `_`, backslash не становятся шаблоном. Общий поиск исключает hidden conversations; локальный явно открытый hidden chat доступен без восстановления. Membership/message_hides/deleted фильтруются до LIMIT.

Ответ `{items:[{messageId,conversationId,authorProfileId,peer:{profileId,userName,avatarUrl},text,createdAt}],nextCursor}`; максимум20 от новых к старым, микросекундный createdAt+id. Курсор связан с actor/query/scope. Invalid query/cursor400, чужой explicit conversation404, timeout503, throttle429. Read-only transaction со statement_timeout1500ms, без новой schema/миграции. Search не отправляет read ACK и не возвращает internal account IDs, attachments или приватные source IDs. Реализация HTTP добавлена; результаты проверок отдельно в verification-history.

# PR08: private link previews

NestJS `GET /api/v1/messaging/conversations/:id/messages/:messageId/link-preview` принимает пустой query и возвращает `{version,url,title,imagePath}|null`. URL берётся только из текущего текста; публичный raw-URL proxy отсутствует. `GET .../link-preview/image?version=N` выдаёт ограниченный image/webp с no-store/nosniff/Content-Length. Для обоих обязательны session/expected-viewer, membership, live message, отсутствие personal hide; authorization/version проверяются до cache и после загрузки. Limiter30/min/actor общий для metadata/image. Недоступное сообщение/старая image version404; неудача metadata —200 null; unsafe/недоступная image404. Прежние Message DTO/send/WS неизменны.

Transport разрешает только публичные HTTP(S)80/443 без credentials/cookies/referrer, проверяет literal/DNS IPv4/IPv6, mixed DNS/redirect targets и соединяется с проверенным numeric IP с исходным Host/TLS servername. До3 redirects/5sec на ресурс/512KiB HTML/2MiB image, reject compression,4 concurrent outbound. Metadata inert, images только JPEG/PNG/WebP single frame<=16MP, преобразование sharp→WebP<=640x360; SVG/animation не выдаются. Process-local actor/message/version/url cache128/16MiB,TTL10min/negative60sec,in-flight dedup; без DB migration/new dependency/env. Cookies и содержимое переписки не уходят внешнему сайту, но сайт видит сам запрос URL от сервера. Browser получает image Blob через same-origin fetch с expected-viewer, внешнего image src нет. Итоговые проверки/приёмка отдельно.


## PR09 — group conversations (verified implementation, owner acceptance pending)

`POST /api/v1/messaging/groups` принимает `{clientGroupId,title,memberProfileIds}` (title trim1..100 Unicode,1..99 других участников). Creator-bound attempt/hash идемпотентен, different payload409, removed/deleted retry404. Общий root/membership, direct UUID/pair сохраняются. Все group mutations session/expected-viewer/Origin/CSRF, rate30/min; reads session/expected-viewer/no-store, rate60/min.

`GET groups/candidates?q=&cursor=` — узкий username selection2..100,20/page, только verified/unblocked public `{profileId,userName,avatarUrl}` кроме себя. Готового общего user search API не было; общий search screen не расширен. `GET conversations/:id/members?cursor=` даёт20 `{profileId,userName,avatarUrl,role}`, online через existing presence. POST members `{profileIds}` и DELETE members/:profileId owner-only, cap100 с сериализацией root, direct add без confirmation; rejoin всю историю, без старого unread/bell, hidden и прежний chat pin сброшены, mute сохранён (общий cap3 не превышается).

PATCH conversations/:id/group `{expectedVersion,title?,avatarUploadId?}` owner-only; ready private image group/owner/unclaimed, bounded PNG/JPEG/WebP avatar512px, private GET conversations/:id/avatar. POST ownership `{profileId,expectedVersion}`, POST leave `{}`, DELETE group `{expectedVersion}`; owner сначала передаёт права active member либо удаляет группу, в том числе оставшись один. Stale409, owner-required403, lost membership/deleted404.

Conversation discriminated union: common id/settings/unreadCount/lastMessage/createdAt + direct `{kind:'direct',peer}` либо group `{kind:'group',group:{title,avatarUrl,ownerProfileId,memberCount,myRole,version}}`. Message получает `author:{profileId,userName,avatarUrl}`, `readCount`, `myReadAt` (личный read marker для visibility ACK без повторов); group singleton deliveredAt/readAt=null, direct прежние. GET messages/:messageId/readers?cursor=20publicprofiles, readCount/list исключают автора и unavailable profiles, включают past readers после выхода. ACK нового active member может upsert receipt старого сообщения без old unread backlog. SearchHit теперь содержит `author` и discriminated `conversation` summary вместо обязательного peer; notices group target получает optional group.title, direct target прежний.

Все send/forward/reply/reaction/voice/media/Range/search/preview/prefs/pins проходят current alive membership, source/target отдельно. Message pins group owner-only; personal prefs и общий cap3 pinned chats для любого member. Owner delete everyone чужого сообщения без времени, tombstone; edit толькоauthor4h. После removal/leave/delete новые HTTP/WS запросы закрыты; контрольный hint очищает UI, будущие hints только current members. Saved forwarded copies в других чатах сохраняются. Архивы opaque; SSRF/voice validators не ослабляются. Новых Next handlers/env/deps/infra нет. Локальная0025 применена после одной проверенной резервной копии; backend и frontend обновлены для ручной приёмки. Результаты и ограничения — docs/verification-history.md.

PR09 direct delivery compatibility: запоздалый message.delivered ACK после personal hide/global message delete принимается только для прежнего direct recipient с существующей receipt и текущим доступом к живому чату; readAt не выставляется. message.read скрытого/удалённого сообщения и group ACK скрытого/удалённого сообщения по-прежнему404, отсутствующие/чужие/свои IDs и lost membership отклоняются атомарно единым MESSAGE_NOT_FOUND.

## PR10 — Web Push subscription API (implementation in progress)

Nest prefix /api/v1/push, existing same-origin rewrite. GET configuration → {available,publicKey}; GET subscription?endpointHash=SHA256hex → {id:null|UUID,enabled:boolean} текущей session/device. PUT subscription exact {endpoint,keys:{p256dh,auth},locale} → {id,enabled:true}, повтор идемпотентен; новая explicit binding того же browser endpoint отзывает старую account/session row, не переносит её jobs. DELETE subscription/:id →204, повтор204; чужой404. Сессия/expectedViewer для всех; Origin/CSRF для PUT и DELETE, no-store/nosniff,20mutations/60reads per minute/actor. Endpoint/key не возвращаются; неверный provider/keys400, missing config503 только для bind. VAPID private key никогда не отдаётся. До завершения worker/UI это не объявляется готовой доставкой.

PR10 GET push/preferences → {showPreview:false,version:0} по умолчанию; PUT exact {showPreview:boolean,expectedVersion:int>=0} → обновлённые {showPreview,version}. Stale409 PUSH_PREFERENCES_CONFLICT; session/expectedViewer/Origin/CSRF/no-store, read60/write20 per minute. Настройка аккаунта не является разрешением браузера на устройстве.

PR10 append/forward создают queued jobs только для active session subscriptions в той же транзакции message notice. Canonical retry/rollback/mute/hidden не создают лишний push; transport failures не влияют на сохранённое сообщение. Новых send/forward DTO полей нет.

PR10 GET push/deliveries/:UUID → exact {title,body,conversationId,locale}. Delivery UUID не bearer; sessionId подписки MUST совпадать с cookie, expectedViewer/session/current membership/mute/hides/read/deletion перепроверяются, inaccessible/foreign одинаковый404 PUSH_NOT_FOUND, no-store. Payload default sender+new-message fact; preview optional current text≤120codepoints, files не читаются. purpose=navigate сохраняет current access/privacy, но допускает read/expired delivery для click navigation; никаких read ACK side effects.120/min/actor.

PR10 config-disable: без валидного PushConfig append/forward продолжают сохранять обычные сообщения/notices, но не создают push jobs. Housekeeping старых jobs продолжает expiry/retention без сетевой отправки; подписки пользователя не отзываются массово из-за временной server configuration.

Notification SSE heartbeat — comment каждые15sec с проверкой сессии без renewal. Интервал ниже стандартного30sec idle timeout Next external rewrite, чтобы /notifications/stream не обрывался200/incomplete chunk до первого heartbeat; Origin/proxy/config не менялись. Web Push transport остаётся независимым от SSE колокольчика.


## UI-09 — approved feed contracts, validation step only

Architecture approved24.12: the future `/api/v1/feed` reader uses `tab=for-you|following|popular`, optional `tag`, `limit`1–50(default12) and a separate opaque cursor. **The handler/query is not implemented yet.** `backend/src/modules/posts/feed.validation.ts` now validates this input, binds cursor version1 to normalized tag/tab, fixes `asOf` across pages and retains PostgreSQL timestamp microseconds. Popular positions must fall inside the inclusive seven-day window; other tabs retain older posts. Invalid filters return400 VALIDATION_ERROR, invalid/incompatible cursor400 INVALID_CURSOR. This module does not authenticate, authorize or execute SQL; existing routes remain unchanged. Raw repeated query values must be rejected before invocation of a future reader. Canonical base64url is pagination data, never a credential.

DTO inventory before saved-state changes: `PostsService.PublicPost` and legacy PostsPage feed/read/profile/create outputs; `backend/tests/posts.integration.test.ts` exact page/post keys (including nested image/like assertions); `web/src/entities/post/{model/types.ts,api/publicPosts.shared.ts,api/getPublicPosts.ts,api/getPersonalPosts.ts,api/postApi.server.ts}`; profile types/API shared/client/server and infinite query; card VM mapper, home SSR/query/viewer mapper, profile viewer mapper, shared viewer/footer and post mutation/like cache updates. Existing client regression fixtures: `web/tests/personal-feed.test.mjs`. No isSaved field or DTO assertions have changed in this step. Before that later change, repeat only the affected symbol search if these sources changed, then update all affected mappings/contracts together.

UI-09 следующий этап: `GET /api/v1/feed`, `/feed/tags`, `/feed/recommendations` реализованы в NestJS. Session/Expected-Viewer сверяются до запроса; private/no-store, no нового Next handler. For-you own+followed для actor/public дляguest, following401guest/безown, popular7дней поlikes/time/id. SQL фильтрует доLIMIT, cursor сохраняет asOf и microseconds. Tags top10(default)/max50: NFC/pg_c_utf8, count distinct visible post; recommendations default5/max50, public profileId/userName/avatar/isFollowing, исключаютself/followed/blocked/unverified, настоящийcursor. Post DTO пока прежний, `byIds` повторно проверяет видимость при загрузке карточек.

UI09 поиск: `GET /api/v1/search?q=&kind=posts|profiles|tags&cursor=&limit=` реализован в NestJS. q trim/NFC2–100codepoints, limit1–50(default12); буквальный case-insensitive strpos без wildcard. Kind+q cursor scopes раздельны, posts/profile keysetIDdesc, tags lexicalC и recent7day distinctposts. Public visibility и public-only profileDTO, session/Expected-Viewer через DiscoveryAccess до SQL, private/no-store. Новый Next handler не добавлен.

UI09 saved реализован: PUT/DELETE `/api/v1/posts/:id/saved` с пустым JSON{}, GET `/api/v1/saved-posts?cursor=&limit=`. SessionGuard/Origin/CSRF/Expected-Viewer, owner-only membership; idempotentPK(account,post), live post key-share lock, cascade post/account delete. Новый additive migration0027 подготовлен, рабочая БД пока не migrated. PublicPost расширен isSaved:boolean (guestfalse), все feed/detail/profile/create пути вычисляют его из sessionactor; API не выдаёт IDs владельцев saved. Frontend DTO/profile/card/viewer/server mappings и exact-shape assertions обновлены совместно; legacy frontend values defaultfalse.

UI09 web share/save: карточки и общий viewer вызывают saved PUT/DELETE с actor header и CSRF. Guest ведёт наsign-in, pending предотвращает повтор, ошибки отображаются. Share использует native navigator.share, иначе localized canonical feed?postId clipboard, cancellation без ложного success. Save изменяет только actor-scoped detail/feed/profile caches и обновляет saved/search; follow и like сбрасывают новые live-ranked cursor chains перед refresh.

UI09 review correction: browser post detail и profile post pages теперь передают `X-Expected-Viewer`; PostsController.read/user проверяют его до SQL. Mismatch409 не выдаёт private isSaved, клиент очищает соответствующий actor cache и сбрасывает/me; profile query также проверяет actor после ответа и использует AbortSignal. Legacy/SSR callers без header совместимы (одна requestcookie), выдача/no-store прежние. NUL/noncanonicaltag и PGyear0000/popularunderflow cursors получают400INVALID_CURSOR до БД.

UI09 visual follow-up25.12: диагностированы404legacyBFF и Nestpublic-user. По явно согласованному восстановлению счётчика добавлен GET /api/v1/public-user → exact{totalCount:number} видимых verified/nonblocked аккаунтов с профилем, no-store/nosniff, безPII/session state. Directsame-origin consumer и SSR используют этот endpoint; старый BFF handler не менялся. Нет новойschema.


### UI09 local runtime25.12

0027 применена локально после одной pg_dump backup с проверкой реального восстановления во временную БД; прежние accounts/posts/images/likes/comments/follows counts сохранены. Последние backend/web сборки успешны, процессы74781/74872 актуальны с прежними mail/VAPID/storage. Read-only same-origin smoke feed/tags/recommendations/search200, saved/auth/me401guest, feed/search/favorites pages200; public-user200{totalCount:19}. Legacy BFF для public-user сохранён без правок, текущие consumers направлены в Nest. Production не изменялся, ручная приёмка владельца впереди.

## Password recovery migration (in progress, 25.12)

Agreed replacements: POST `/api/v1/auth/password-recovery` `{email,locale?,recaptcha?}` and `/api/v1/auth/new-password` `{newPassword,recoveryCode}`. Both require trusted Origin, JSON and X-CSRF-Protection:1, no-store. Request returns neutral204; completion returns204 or400 INVALID_RECOVERY_CODE. TTL30min/cooldown60s; atomic consume/password change/all-session revoke. Local schema0028 applied after a verified restore backup; runtime updated. The recovery adapters now call these same-origin Nest mutations directly; only the two obsolete Next recovery handlers are removed. Shared BFF helpers and other unmigrated auth routes are retained. Targeted recovery/WS/SSE and web checks, production builds and local proxy HTTP smoke passed; owner acceptance was confirmed on26.12; individual devices and a live CAPTCHA provider were not separately verified.

## Author statistics — direct NestJS, 26.12

StatisticsPage calls same-origin GET `/api/v1/statistics` through the existing rewrite directly to NestJS. This scenario has no Next.js BFF handler. SessionsService.me determines the author from the current server session; the endpoint returns only `{postsCount,followersCount,likesCount,commentsCount}`, all nonnegative integers. Query parameters are rejected. Guest/revoked/expired/blocked/unverified →401; supplied X-Expected-Viewer mismatch →409 VIEWER_MISMATCH; query →400; missing session origin →503. private,no-store and nosniff apply to success and errors. GET does not renew or create a session.

The `entities/statistics` adapter uses baseApi and forwards X-Expected-Viewer/AbortSignal. It rejects malformed/extra/unsafe counters; HTTP and cancellation errors remain structured. Page model useAuthorStatistics binds queries to the current actor, checks me before/after HTTP, cancels requests and removes the previous actor cache on account switch/logout;401/409 revalidate me. The screen provides loading/guest/zero/error/retry/refresh/pending states in6locales. Backend/web builds and local route/proxy HTTP checks passed. The owner accepted the result on26.12 and authorized push/PR; individual devices/themes/RTL were not separately confirmed; other unmigrated BFF routes are tracked separately in this document.

## Registration direct API migration (26.12)

Browser adapters signUp, confirmRegistration and resendVerification now POST directly to same-origin `/api/v1/auth/{registration,registration-confirmation,registration-email-resending}` through the existing Nest rewrite. Payloads and202{ok:true}/204/structured errors are unchanged; no session/token refresh logic is introduced. The transport preserves existing HTTP policies; the approved26.12 refinement adds explicit duplicate-email409. Resend remains neutral. The three replaced Next handlers have been removed after tracing all consumers; shared helpers and other BFF routes still have consumers.

## Google OAuth direct transport (source/local runtime configured, real provider acceptance pending, 27.12)

New browser adapters target POST `/api/v1/auth/google/start` `{locale}` → `{authorizationUrl}`, GET `/api/v1/auth/google/link` → `{email}`, and POST the same link path `{password}` →204. Both POSTs send X-CSRF-Protection:1. These adapters are connected to Google-only UI; Nest endpoints and the provider callback are registered and deployed to local runtime after verified-backup migration0029. Google config is loaded into that process from the owner-selected local credentials JSON outside the repository. Start now returns200 and the fixed local cancellation returns302 without a session cookie; actual Google browser acceptance is pending. The provider callback is fixed `/api/v1/auth/google/callback`, redirecting only to locale Google page with an allowlisted result. No Next handler or browser access-token storage is added. The obsolete Google BFF and three GitHub BFF handlers, GitHub callback route/page and unused token adapters/start hook are removed after tracing. Shared bffFetch/cookies/bffResponse and auth/update remain for existing update, subscriptions/my-payments and public-user consumers.

Google-only recovery compatibility is implemented in feat/google-oauth and deployed to local runtime: verified/unblocked accounts with a Google identity can use the existing neutral request and one-time recovery completion to create their first password. The same account lock, token consume, all-session/WS/SSE revoke and foreign-cookie preservation apply. No new recovery DTO/endpoint or BFF handler is added; schema0029 was applied before the runtime update; real Google/manual acceptance is still pending.

## Guided Google username (implemented/local runtime updated28.12, manual pending)

Private GET `/api/v1/auth/me` adds required boolean `usernameSetupRequired`; SSR forwards the unchanged session cookie, public profile DTOs remain unchanged. PUT `/api/v1/users/profile/username` accepts only `{userName}` with session, trusted Origin/JSON/CSRF and exact `X-Expected-Viewer`. Username policy reuses registration, case-insensitive uniqueness;204 atomically sets name/clears pending flag. Exact retry204, occupied409 USERNAME_UNAVAILABLE, completed different name409 USERNAME_SETUP_COMPLETED, actor mismatch409 VIEWER_CHANGED, invalid400 VALIDATION_ERROR/fields.userName. Existing profile PUT remains unchanged and is not used to invent first/last names. 0030 was applied locally after a verified restore backup, then backend/runtime updated. Other environments must apply0030 before this backend. The owner’s existing Google-only profile is explicitly pending, without renaming or recreating it; manual username selection is still pending.
