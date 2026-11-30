# Social Network Platform

> A social network monorepo based on a six-person team frontend, now being extended with its own NestJS backend. It includes a multilingual user application, a separate administration console, shared workspace packages, and the original frontend integrations.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Backend in development](https://img.shields.io/badge/status-backend%20in%20development-6C63FF)](#project-status)

This repository started as a security-sanitized portfolio edition of the original team project. It preserves the authors, timestamps, commit messages, and merge history while excluding secrets, generated output, and private deployment configuration. Development now continues with a local NestJS + PostgreSQL backend.

**Implemented by the current backend:** registration, email confirmation/resending, login/logout, current-user lookup, and persistent server sessions with daily renewal during activity. Backend checks, a clean production web build, and local HTTP/HTTPS browser checks have passed. **Not yet implemented:** OAuth, password recovery, full profiles, devices, and the remaining product backend. Existing screens and API clients for those features do not establish a working end-to-end flow.

Start with the [documentation index](docs/README.md), [current project state](docs/project-status.md), [backend setup](backend/README.md), and [registration guide](docs/features/registration.md), and [session guide](docs/features/session-auth.md).

## At a glance

|                      |                                                                              |
| -------------------- | ---------------------------------------------------------------------------- |
| Applications         | User-facing web app, a separate admin app, and a NestJS backend              |
| Architecture         | Next.js App Router, existing BFF routes, modular NestJS backend              |
| Product scope        | Authentication, profiles, posts, media, notifications, payments, moderation  |
| Internationalization | English, Russian, French, Spanish, Italian, and Hebrew with RTL support      |
| Data layer           | PostgreSQL, Drizzle, TanStack Query, Zustand, legacy Apollo/GraphQL clients  |
| Repository           | npm workspaces with shared authentication, localization, and layout packages |

## Product functionality

The sections below describe frontend coverage inherited from the team project. Except for registration, confirmation, resending, and the login/current-session flow, their backend integrations still target the previous external contracts. They have not been implemented by the new NestJS backend.

### Authentication and account security

- Email registration with verification and resend flow
- Email/password sign-in and sign-out
- Google and GitHub OAuth callbacks
- Password recovery and new-password flow
- Optional Google reCAPTCHA protection
- Current-user hydration for server and client rendering
- Active device sessions with individual and bulk termination
- Account-management settings

Registration, confirmation, and resending still reach NestJS through the Next.js BFF and issue no session cookie. Login, logout, `/me`, and renewal now use `/api/v1/auth/*` through one same-origin rewrite directly to NestJS. NestJS issues a persistent HttpOnly cookie and stores only its secret hash in PostgreSQL. Renewal writes occur at most daily during activity; `/me` and SSR do not renew. The other legacy token/refresh consumers remain until their scenarios migrate.

### Profiles and social content

- Public and authenticated profile pages
- Editable personal information and location fields
- Avatar upload with interactive crop, zoom, and positioning
- Public post feed and per-user post collections
- Post viewer with paginated navigation
- Create, edit, and delete operations
- Multi-step post creation: upload, crop, filters, description, and publishing
- Multiple images, location suggestions, and recoverable local draft state
- Responsive reusable UI primitives for forms, modals, tabs, pagination, and media controls

### AI-assisted translation

The frontend offers on-demand post translation into the active interface language and switching between the translated and original versions. Its integration includes:

- language-aware request parameters;
- loading, retry, unavailable, and unchanged-text states;
- TanStack Query caching to avoid repeated translation calls;
- a Next.js endpoint that keeps provider calls on the server.

The repository contains the frontend integration and a Next.js route that calls external translation providers. Provider configuration is required; translation has not been migrated into the NestJS backend.

### Real-time notifications

The existing client integration expects the legacy REST and Socket.IO services:

- Authenticated Socket.IO connection using a short-lived socket token
- Infinite notification history loading
- Mark-as-read behavior and unread state
- Polling fallback when the socket transport is unavailable
- Cross-tab synchronization through `BroadcastChannel`
- Connection cleanup and reconnect error handling

### Payments and subscriptions

The profile settings area displays paginated payment history, subscription periods, providers, prices, and status mappings. Stripe and PayPal values returned by the backend are normalized for presentation; payment processing itself belongs to the external API.

### Administration console

The admin workspace has its own application shell, authentication screens, GraphQL client, and route tree. Its existing user-management UI provides:

- user search and status filtering;
- sortable columns and URL-backed query state;
- configurable pagination;
- user details navigation;
- ban, unban, and delete actions with confirmation dialogs.

These operations require the legacy GraphQL backend; the new NestJS backend does not implement them. Routes for statistics, posts, payments, and detailed user views remain scaffolded from the original roadmap.

## Architecture

```mermaid
flowchart LR
    Browser[Browser] --> Web[Next.js web app]
    Browser --> Admin[Next.js admin app]
    Web --> BFF[Same-origin BFF route handlers]
    BFF -->|Registration and email confirmation| Backend[NestJS backend]
    Web -->|Session API via same-origin rewrite| Backend
    Backend --> Database[(PostgreSQL / Drizzle)]
    Backend --> Mail[SMTP / local Mailpit]
    BFF -.->|Legacy contracts| REST[External REST API]
    Web -.-> Socket[Legacy Socket.IO service]
    Admin -.-> GraphQL[Legacy GraphQL API]
    Web --> Shared[Shared workspace packages]
    Admin --> Shared
```

The solid paths describe the implemented registration and session APIs. Registration was previously verified end to end; production-web and browser validation of the session flow is in progress. Dashed paths describe retained legacy contracts. See [architecture](docs/architecture.md) and the [verification history](docs/verification-history.md) for the distinction between implementation and verification.

```text
.
├── backend/                 NestJS, Drizzle schema, migrations, and tests
├── docs/                    Current state, decisions, guides, and verification history
├── web/
│   ├── app/                 Next.js routes and BFF endpoints
│   └── src/
│       ├── app/             Providers and application composition
│       ├── pages/           Route-level screens
│       ├── widgets/         Composite interface blocks
│       ├── features/        User interactions and business flows
│       ├── entities/        Domain models, APIs, and entity UI
│       └── shared/          Infrastructure, utilities, and UI kit
├── admin/
│   └── src/
│       ├── app/             Admin route tree
│       ├── screens/         Admin screens
│       ├── features/        Authentication and moderation actions
│       ├── entities/        Admin domain models
│       └── shared/          GraphQL, utilities, and reusable UI
└── packages/
    ├── auth-core/           Shared authentication API and hooks
    ├── auth-ui/             Reusable authentication screens and forms
    ├── i18n-ui/             Locale-aware controls
    └── layout-ui/           Shared application shells
```

The source follows a Feature-Sliced-inspired dependency direction:

```text
app → pages/screens → widgets → features → entities → shared
```

ESLint boundary rules enforce these imports. Domain API code stays near its entity, business interactions live in features, and route files remain thin composition points.

## Important implementation decisions

### Backend-for-Frontend

Existing route handlers cover authentication, sessions, profiles, posts, uploads, notifications, payments, and translation. Most still describe legacy backend contracts. Shared server utilities forward requests, propagate cookies, normalize errors, and handle responses.

The custom BFF will be retired one scenario at a time: implement and verify its NestJS replacement, update browser/SSR callers, then remove the obsolete routes and unused helpers. Login, logout, and current-user sessions are the first implemented migration; their three BFF wrappers have been removed. See [BFF.md](BFF.md) for the current behavior and migration boundary.

### Server and client data

- Server components perform initial public-profile and feed requests where appropriate.
- TanStack Query manages asynchronous client state, caching, pagination, and mutations.
- Zustand stores transient multi-step post creation state.
- Apollo Client is isolated to the admin GraphQL integration.

### Internationalization

Intlayer dictionaries are colocated with their components instead of being kept in one global translation file. Locale-prefixed routes are generated for six languages, and Hebrew layouts support right-to-left rendering.

### Styling and quality controls

- Sass Modules and shared design tokens
- Typed reusable controls and SVG sprite assets
- ESLint architecture boundaries
- Stylelint and Prettier formatting
- Husky and lint-staged pre-commit checks
- Independent production builds for both applications

## Technology stack

| Area               | Technology                                           |
| ------------------ | ---------------------------------------------------- |
| Framework          | Next.js 16, React 19, TypeScript 5.9                 |
| Backend            | NestJS, PostgreSQL 17, Drizzle, SMTP outbox          |
| Server integration | App Router route handlers, REST BFF, secure cookies  |
| Client data        | TanStack Query, Apollo Client, GraphQL               |
| Local state        | Zustand, React Hook Form                             |
| Real time          | Socket.IO client, BroadcastChannel, polling fallback |
| Localization       | Intlayer, locale-prefixed routes, RTL support        |
| Styling            | Sass Modules, design tokens, SVG sprite system       |
| Tooling            | npm workspaces, ESLint, Stylelint, Prettier, Husky   |

## Running locally

### Requirements

- Node.js 24.x (required by the backend workspace)
- npm
- Docker for local PostgreSQL and Mailpit
- The legacy REST/GraphQL services only if testing integrations not yet migrated to the new backend

Install the monorepo:

```bash
npm ci
```

Follow [backend/README.md](backend/README.md) to start PostgreSQL and Mailpit, apply migrations, set the backend environment, and start NestJS. The backend does not automatically load `.env` files.

Start the user application in another terminal:

```bash
API_URL=http://127.0.0.1:4000 npm run dev
```

Open [registration](http://localhost:3000/en/sign-up) and check confirmation emails in [Mailpit](http://localhost:5580). Mailpit captures mail locally; it does not deliver it to the real mailbox. Full steps and expected results are in the [registration guide](docs/features/registration.md), and [session guide](docs/features/session-auth.md). After confirmation, use the sign-in form; see the [session guide](docs/features/session-auth.md) for restart/logout checks and the current validation status.

The admin app requires `NEXT_PUBLIC_API_URL` for its legacy GraphQL client. Copy its placeholder configuration and set that variable to a compatible API before starting it on port `3001` in another terminal:

```bash
cp admin/.env.example admin/.env.local
npm run dev:admin
```

The current NestJS backend does not provide the admin GraphQL API or admin authentication. Pointing admin at the local backend does not make those operations work.

### Environment variables

| Variable                         | Used by       | Purpose                                               |
| -------------------------------- | ------------- | ----------------------------------------------------- |
| `API_URL`                        | Web server    | Private backend base URL used by server-side requests |
| `NEXT_PUBLIC_API_URL`            | Web and admin | Public backend base URL                               |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID`   | Web           | Google OAuth client identifier                        |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | Web           | Optional reCAPTCHA site key                           |

The example files contain placeholders only. Backend variables, including `DATABASE_URL`, `PUBLIC_WEB_URL`, `SMTP_URL`, `MAIL_FROM`, and `MAIL_OUTBOX_KEY`, are documented in [backend/README.md](backend/README.md). Never commit real tokens, credentials, or environment values.

## Available commands

| Command                            | Purpose                                                        |
| ---------------------------------- | -------------------------------------------------------------- |
| `npm run dev`                      | Start the user application                                     |
| `npm run dev:admin`                | Start the admin application on port 3001                       |
| `npm run build`                    | Build the user application                                     |
| `npm run build:admin`              | Build the admin application                                    |
| `npm run lint`                     | Lint the user workspace                                        |
| `npm run lint:admin`               | Lint the admin workspace                                       |
| `npm run stylelint`                | Validate Sass styles                                           |
| `npm run db:up`                    | Start local PostgreSQL and Mailpit; requires POSTGRES_PASSWORD |
| `npm run db:migrate`               | Apply backend database migrations; requires DATABASE_URL       |
| `npm run dev:backend`              | Build and start the backend                                    |
| `npm run test:backend`             | Run backend unit tests                                         |
| `npm run test:integration:backend` | Run backend integration tests against TEST_DATABASE_URL        |

## Team and attribution

This is a collaborative project with clearly documented ownership. In the original product history, **Ilya Prihach was the principal contributor with 296 commits (52.8%)**, while **Artem Bedash was the second-largest contributor with 111 commits (19.8%)**. Together they authored 72.5% of the product commits and led the broadest architectural and feature tracks.

See [CONTRIBUTORS.md](CONTRIBUTORS.md) for the complete contribution breakdown, methodology, and each team member's main areas of work, or inspect the history locally:

```bash
git shortlog -sne HEAD
```

The portfolio preparation only removed generated files, environment configuration, personal email addresses, and private infrastructure artifacts. Product commits were not squashed into a single re-publication commit.

## Project status

The original frontend team project is preserved with its history, while development of the new backend is active. Registration and email confirmation have been tested locally; the remaining backend scenarios are still planned. Several screens remain scaffolds, and legacy integrations require services that are not supplied by the new backend.

Use [current state](docs/project-status.md) for implemented behavior, [verification history](docs/verification-history.md) for dated evidence, and the [delivery board](https://github.com/users/Ilja-Prihach/projects/2) for task progress.

No open-source license is granted at this time. The source is publicly available for portfolio review; copyright remains with the respective contributors.
