# BFF Overview

## Purpose

This document describes the existing Next.js BFF and its remaining legacy auth/cookie behavior. Paths below are relative to `web/` unless stated otherwise.

As of 2026-11-29, the own NestJS backend implements only the three public registration endpoints listed below, plus health/readiness. Login, logout, current-user sessions, OAuth and the other legacy product APIs are not implemented there. A frontend route or form is not proof that its backend scenario works.

## Agreed migration direction

The owner approved retiring the custom BFF gradually; see the [decision](docs/DECISIONS.md#2026-11-29-постепенный-отказ-от-bff). The target browser contract is `/api/v1/*` on the application's origin, routed by a proxy to NestJS. This proxy contract and session authentication are planned, not active replacements for today's routes.

NestJS will own authorization, persistent HttpOnly session cookies, session renewal/revocation and CSRF protection. The browser will hold an opaque session secret in its cookie; PostgreSQL will hold its hash. The accepted policy is renewal during use and expiry after 90 days without activity; the cookie, activity and concurrency details still need implementation and verification.

Migrate one complete scenario at a time, beginning with login, logout and the current user. Implement its backend contract, update browser callers and any SSR cookie forwarding, verify the complete flow, then remove the obsolete BFF routes. Check persistence across browser restarts, logout/revocation and compatibility with registration/confirmation. Do not add a dedicated Next handler merely to duplicate a new backend endpoint.

All existing BFF routes remain until their replacement is ready. Keep shared token/refresh helpers while unmigrated consumers use them; OAuth, admin and realtime require their own migration contracts. This documentation change removes no routes or runtime code.

Scope:

- `app/api/**` route handlers
- `src/shared/api/server/bffFetch.ts`
- `src/shared/api/server/cookies.ts`
- `src/shared/api/server/bffResponse.ts`

## High-Level Flow

1. Client calls local Next.js API route (for example `/api/auth/*`, `/api/posts`, `/api/public-user`, `/api/notifications`).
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

The map records existing frontend contracts, including legacy integrations. Except for registration/confirmation/resending, it does not describe implemented own-backend endpoints.

Auth routes:

- `POST /api/auth/login` -> backend `/api/v1/auth/login`
- `POST /api/auth/logout` -> backend `/api/v1/auth/logout`
- `GET /api/auth/me` -> backend `/api/v1/auth/me`
- `GET /api/auth/socket-token` -> returns current access token from HttpOnly cookie to bootstrap Socket.IO on the client
- `POST /api/auth/update` -> backend `/api/v1/auth/update`
- `POST /api/auth/registration` -> backend `/api/v1/auth/registration`
- `POST /api/auth/registration-email-resending` -> backend `/api/v1/auth/registration-email-resending`
- `POST /api/auth/registration-confirmation` -> backend `/api/v1/auth/registration-confirmation`
- `POST /api/auth/password-recovery` -> backend `/api/v1/auth/password-recovery`
- `POST /api/auth/new-password` -> backend `/api/v1/auth/new-password`
- `GET /api/auth/github/login` -> backend OAuth entrypoint
- `POST /api/auth/github/update-tokens` -> backend `/api/v1/auth/github/update-tokens`
- `POST /api/auth/github/accept` -> local cookie set from provided access token
- `POST /api/auth/google/login` -> backend `/api/v1/auth/google/login`

### Registration and email confirmation (own backend)

The three registration routes are public and call `bffFetch` with `withAuth: false`: they do not attach an access token or attempt the legacy refresh flow. Existing cookie forwarding is preserved, although these endpoints issue no authentication cookies.

- Registration forwards only `{ email, password, userName }`. The BFF neither accepts nor derives an email-link `baseUrl`; the backend uses its configured `PUBLIC_WEB_URL`. A new registration and an existing email both return `202 { ok: true }` without exposing an account ID.
- Confirmation forwards only `{ confirmationCode }` and preserves the backend's empty `204` response. Invalid, expired or already consumed codes return `400` with code `INVALID_CONFIRMATION`.
- Resending forwards only `{ email }` and preserves generic `202 { ok: true }` responses, including addresses that do not need another email and cooldown cases.

Validation errors use `{ error: { code, message, fields? } }`, where `fields` can contain `email`, `password` or `userName` messages. An unavailable username returns `409` with `USERNAME_UNAVAILABLE`. The frontend handles this shape locally; the legacy login error contract remains separate. Rate limiting and temporary unavailability are reported by the backend as `429` and `503`.

After signup, the localized `/email-verification?email=...` screen explains that a confirmation email may arrive and offers resending. Emailed `/email-verification?code=...` links display an explicit confirmation button: loading a page never consumes the code. The legacy home-page `?code=...` handler follows the same rule. Successful confirmation displays a sign-in action and does not establish a session. The sign-in form still targets the legacy login contract; it cannot authenticate against the own backend yet. The user flow and manual check are documented in [registration](docs/features/registration.md).

Other routes:

- `GET /api/public-user` -> backend `/api/v1/public-user`
- `GET /api/profile` -> backend `/api/v1/users/profile` (fallback: `/api/v1/profile`)
- `POST /api/posts` -> backend `/api/v1/posts`
- `POST /api/posts/image` -> backend `/api/v1/posts/image`
- `DELETE /api/posts/image/:uploadId` -> backend `/api/v1/posts/image/:uploadId`
- `GET /api/posts/public` -> backend `/api/v1/posts/public`
- `GET /api/subscriptions/my-payments` -> backend `/api/v1/subscriptions/my-payments`
- `GET /api/notifications` -> backend `/api/v1/notifications` or `/api/v1/notifications/:cursor`
- `PUT /api/notifications/mark-as-read` -> backend `/api/v1/notifications/mark-as-read`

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

## Legacy Socket.IO Note

- Notifications use REST as the source of truth and Socket.IO as a realtime trigger.
- Because the current app stores the access token in HttpOnly cookie, `GET /api/auth/socket-token` exists as a narrow bridge for Socket.IO client bootstrap.
- If socket bootstrap fails, frontend falls back to polling and continues to use REST notification endpoints.

## Operational Rules For Unmigrated BFF Endpoints

While maintaining an existing BFF scenario:

1. Proxy backend calls through `bffFetch`.
2. Normalize responses via `buildJsonResponse`.
3. Preserve `Set-Cookie` using `forwardSetCookie`.
4. Keep token/cookie logic server-side only unless a task explicitly requires a narrow client bridge.
5. Update this document when route map or auth/cookie behavior changes, identifying migrated routes and remaining legacy consumers.

New own-backend scenarios follow the migration direction above; these maintenance rules do not require creating another BFF wrapper.
