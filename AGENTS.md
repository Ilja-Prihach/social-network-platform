# AGENTS.md

Project-specific operating guide for coding agents in this repository (v2 strict mode).

## Scope

- Applies to the entire repository unless a nested `AGENTS.md` overrides it. Frontend paths and layer rules below are relative to `web/` unless stated otherwise.

## Operating Mode

- Default mode: strict..
- Principle: everything is allowed only when in-task and explicitly requested or clearly required to complete the task.

### Current phase: restore existing application behavior

- Restore the full functionality of the existing frontend by implementing its backend. Existing screens, controls, and user flows define the restoration target; a backend stage is not a completed frontend scenario while its existing actions are disabled or unavailable.
- Preserve the existing frontend by default. Do not redesign, simplify, replace with placeholders, hide, disable, or delete its functionality merely because the corresponding backend is not implemented yet. Any temporary restriction requires the owner's explicit agreement and remains tracked as unfinished restoration work.
- Prefer adapting the backend to the existing frontend contract. Change frontend code only where necessary to connect our API/authentication or fix a confirmed incompatibility; explain the specific reason before changing it and preserve the screen's existing behavior. Do not use API migration as authorization to rewrite components or remove working controls.
- Before deleting frontend code, trace its consumers and verify that the replacement preserves the existing scenario. Retire a legacy request or BFF handler only after its complete replacement is connected and verified. Keep unrelated functionality and modules intact.
- The current objective is to restore the existing application's working scenarios with our backend, not to expand the product. Do not invent new features, screens, fields, or user flows during this phase.
- Start each task from the existing UI, code, documentation, and the owner's agreed behavior. Identify what is broken or disconnected and restore that specific scenario. An existing interface is a reference for intent, not proof that its backend already works.
- Reuse existing components and contracts where practical. Add backend endpoints, schema changes, validation, or other technical code only when necessary to restore the agreed scenario safely and correctly; explain why they are needed.
- Do not redesign working behavior, add speculative abstractions, or implement adjacent capabilities as part of a restoration task. A new product capability requires an explicit request and an agreed task scope.
- If intended behavior is unclear or conflicts with the existing implementation, investigate first and discuss the concrete choice with the owner before inventing a replacement. Preserve decisions already explicitly agreed in this session.

## Workflow Orchestration

### 1. Plan Node Default

- Enter plan mode for ANY non-trivial task (3+ steps or architectural decisions)
- If something goes sideways, STOP and re-plan immediately — don't keep pushing
- Use plan mode for verification steps, not just building
- Write detailed specs upfront to reduce ambiguity

### 2. Subagent Strategy

- Use subagents liberally to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

### 3. Self-Improvement Loop

- After ANY correction from the user: update `tasks/lessons.md` with the pattern
- Write rules for yourself that prevent the same mistake
- Ruthlessly iterate on these lessons until mistake rate drops
- Review lessons at session start for relevant project

### 4. Verification Before Done

- Owner preference (2026-12-02): the owner performs manual/browser acceptance and reports concrete issues. Do not proactively launch browser automation, screenshots, repeated test scenarios, full test suites, or rebuild loops. Fix the reported problem with minimal changes and report what changed; run only a narrow necessary check when warranted, once. Do not claim owner acceptance before it is given. Keep existing CI intact and do not manually duplicate it.

- Never mark a task complete without proving it works
- Diff behavior between main and your changes when relevant
- Ask yourself: "Would a staff engineer approve this?"
- Run tests, check logs, demonstrate correctness
- Run the smallest required checks once for the changed code. Reuse recorded successful results while that code is unchanged; repeat or broaden checks only after relevant edits, a failure, a concrete unresolved concern, or an explicit owner request.
- Before changing an API/DTO contract, use `rg` to find its consumers and exact-shape assertions (`Object.keys`, `deepEqual`, field allowlists, snapshots), including tests outside the feature's own suite. Update affected types, mappings, documentation and assertions together; cover nested fields, nullability and legacy records without weakening privacy or exact-field checks. Run the directly affected contract suites once before push, reusing already successful unchanged checks; this does not require the full test suite.
- Documentation-only edits do not require rebuilding or retesting unchanged application code. Keep local validation and automatic CI results distinct; do not manually duplicate successful CI without a concrete reason.
- Batch independent reads and checks. Avoid repeated status polling and repeated reviews of the same evidence; fetch a result when it is needed for the next action. Do not create extra commits merely to record check or CI status.

### 5. Demand Elegance (Balanced)

- For non-trivial changes: pause and ask "is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"
- Skip this for simple, obvious fixes — don't over-engineer
- Challenge your own work before presenting it

### 6. Autonomous Bug Fixing

- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests — then resolve them
- Zero context switching required from the user
- Go fix failing CI tests without being told how

## Task Management

### OpenSpec and Superpowers

- OpenSpec is configured for Codex in `openspec/config.yaml`; project skills live in `.agents/skills/`. Usage and installation are documented in `docs/workflow.md`.
- For non-trivial behavior changes, keep the agreed requirements and scenarios in OpenSpec, then derive the design and task checklist. Inspect the existing frontend and API consumers first. Record uncertainties instead of inventing behavior.
- `openspec/specs/` holds maintained requirements; `openspec/changes/` holds proposed deltas, design and tasks. A specification is not proof of implementation or owner acceptance. Adopt existing scenarios incrementally; do not generate a speculative specification for the entire product.
- Link the change from `tasks/todo.md` and the GitHub Projects card. Keep the detailed checklist in the change rather than maintaining duplicate plans.
- Superpowers supplements the method of working; use the official Codex plugin when installed. Neither its workflow nor OpenSpec authorizes bypassing owner decisions, frontend preservation, teaching steps, branch rules or manual acceptance. Do not execute a whole plan, run broad checks, delete implementation to enforce TDD, or merge automatically because a skill suggests it.
- Archive a completed change after merge and confirmation of its acceptance criteria. Leave partially restored scenarios open. Keep `docs/README.md` as the documentation entry point and update relevant current-state/API documents with behavior changes.

1. **Plan First**: Write plan to `tasks/todo.md` with checkable items
2. **Verify Plan**: Check in before starting implementation
3. **Track Progress**: Mark items complete as you go
4. **Explain Changes**: High-level summary at each step
5. **Document Results**: Add review section to `tasks/todo.md`
6. **Capture Lessons**: Update `tasks/lessons.md` after corrections

### Branches, commits, and pull requests

- Every new task starts in a new dedicated branch from the latest `origin/main`.
- Work sequentially: one task branch, push, PR, owner merge, then the next task from updated main. Do not accumulate unrelated tasks in one branch or open dependent PRs in parallel.
- Commit each completed and verified stage with a focused message. Check the staged diff and let Git hooks pass before publishing.
- Commit only changes directly required by the current task. Review every staged file and hunk; exclude generated files, local notes, temporary artifacts, unrelated fixes, speculative code, and cosmetic churn.
- Keep commits meaningful: do not create separate commits merely for planning chatter, checklist/status updates, or trivial wording changes. Include necessary documentation with the relevant verified stage; a specifically requested documentation task may have its own focused commit.
- Do not implement the next task before the current PR is merged. Read-only investigation and planning may continue.
- If the owner explicitly extends an open PR's scope, add the related changes in that PR's branch and update its title, description, acceptance criteria, and linked cards.
- Never push directly to main or merge a PR without the owner's explicit instruction.
- Treat the owner's statement that they merged a PR as confirmation of the merge. Do not query GitHub again to verify that statement or repeat already completed checks. Updating local main and moving the card are normal follow-up actions; investigate only a concrete conflict, failure, or an explicit request to verify.

### GitHub Projects

- Track every task on [Social Network Delivery](https://github.com/users/Ilja-Prihach/projects/2). Local `tasks/todo.md` supplements the board; it does not replace it.
- Before implementation, find or create the task card, record its scope and acceptance criteria, and move it to `В работе`.
- When the PR is open, link it on the card and move the card to `Проверка`.
- Move the card to `Завершено` only after merge and verification of its acceptance criteria.
- Keep partially implemented broader tasks open. Do not mark an entire feature complete because one stage is merged.
- Check the actual board at session start and before reporting completion. Check PR state when needed, but do not recheck a merge already confirmed by the owner. If board access fails, report it and record pending updates locally; never claim they were applied.

### Documentation maintenance

- Start with `docs/README.md`; keep it as the documentation index rather than creating competing entry points.
- Update the relevant documentation in the same PR as behavior changes: current state in `docs/project-status.md`, architecture in `docs/architecture.md`, decisions in `docs/DECISIONS.md`, and API/BFF behavior in `BFF.md`.
- Distinguish implemented and verified behavior from plans and legacy frontend integrations. A visible UI control does not prove that its backend scenario works.
- Keep the current-state summary concise; preserve decision history and detailed verification evidence in their relevant documents, task cards, or PRs.
- Add feature guides and runbooks when a concrete scenario needs them; avoid empty documentation trees, duplicated descriptions, and broad moves unrelated to the task.

### Backend learning format

- This project is also the owner's backend learning project. Keep the teaching format across sessions, including when implementation is authorized.
- Work through one small, complete conceptual step at a time: goal → relevant files and request/data flow → reasoning and tradeoffs → code → verification → focused commit.
- Before changing code, explain the step in plain Russian, introduce unfamiliar terms, and connect each change to its purpose. After verification, explain what the result proves and what remains unverified.
- Leave room for the owner's questions before starting the next conceptual step. A request to proceed authorizes the agreed step; it does not replace teaching with a large autonomous implementation and a retrospective summary.
- Subagents may support bounded research, review, and verification. Do not use parallel implementation to skip the owner's learning steps or run ahead of the current explanation.
- Keep planning, written code, tested behavior, commits, and an open PR clearly distinguished. Preserve the existing branch, board, security, and validation rules while teaching.

## Core Principles

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.

## Project Snapshot

- Stack: Next.js (App Router), React 19, TypeScript, Sass modules, Zustand, TanStack Query, Intlayer.
- Package manager: npm (`package-lock.json` is present).
- Web source root: `web/src/`; routing root: `web/app/` (localized routes under `app/[locale]/...` inside web).
- Other workspaces: `admin/`, shared `packages/`, and the NestJS + PostgreSQL/Drizzle server in `backend/`.
- API layer: existing Next route handlers under `app/api/...` proxy through shared BFF helpers. These are being retired scenario by scenario in favor of the NestJS API behind a same-origin proxy.

## Repository Layout

- `app/`: Next.js routes, layouts, and API route handlers.
- `src/pages`: page-level UI modules consumed by `app/[locale]` routes.
- `src/widgets`, `src/features`, `src/entities`, `src/shared`: layered frontend architecture.
- `src/shared/api/server`: server-side BFF helpers (`bffFetch`, cookie forwarding, normalized responses).
- `public/`: static assets and mock images.

## Architecture Constraints

- ESLint `boundaries` plugin is enabled and enforced.
- Allowed imports by layer:

1. `pages` -> `widgets`, `features`, `entities`, `shared`
2. `widgets` -> `features`, `entities`, `shared`
3. `features` -> `entities`, `shared`
4. `entities` -> `shared`
5. `shared` -> `shared`

- Path alias: `@/*` -> `src/*` (from `tsconfig.json`).
- Do not bypass boundaries with relative-import workarounds, barrel hacks, or disabled lint rules unless explicitly requested.

## Localization Rules

- Intlayer is integrated (`next-intlayer`) and middleware-based locale routing is active.
- Supported locales are configured in `intlayer.config.ts`.
- App routes are locale-scoped under `app/[locale]/...`.
- Keep localized content in existing `*.content.ts` files where applicable.

## API/BFF Conventions

- Agreed direction: gradually retire the custom Next.js BFF. The browser will call `/api/v1/*` on the application's origin, with a proxy routing those requests to NestJS. Do not add a dedicated Next route handler merely to duplicate a new backend endpoint.
- NestJS owns authentication, authorization, persistent HttpOnly session cookies, session renewal/revocation, and CSRF protection. Do not move session secrets into client components or browser storage.
- Migrate one complete scenario at a time in its own task branch and PR. First implement its replacement, update callers and any SSR cookie forwarding, and verify the complete flow; then remove its obsolete BFF routes and unused helpers in that same scoped migration.
- Begin with login, logout, and current-user sessions. Verify persistence across browser restarts, logout/revocation, and registration/confirmation compatibility before migrating further scenarios.
- Keep unmigrated BFF routes working. For those routes, continue to use `bffFetch`, `forwardSetCookie`, and `buildJsonResponse`; remove shared legacy token/refresh logic only after its remaining consumers have migrated.
- Before changing an API/BFF scenario, read `BFF.md` as the description of the existing implementation. Update it in the same PR to identify migrated routes, remaining legacy routes, auth/cookie behavior, and the replacement proxy contract.
- Do not remove the entire BFF at once or treat this direction as authorization for unrelated infrastructure, dependency, or environment changes. Keep each migration within the task's scope and run the stronger auth/API validation below.

## Sensitive Areas

- Sensitive paths include:

1. `app/api/**`
2. `src/shared/api/server/**`
3. `middleware.ts`
4. `next.config.ts`
5. `intlayer.config.ts`
6. `.github/**`, `Dockerfile`, `deployment.yaml`, `Jenkinsfile`, `nginx.conf`
7. `.env*`

- Changes in sensitive areas are allowed when explicitly requested by the user.
- For sensitive changes, agent must:

1. Keep changes tightly scoped
2. Run stronger validation (see Validation Policy)
3. Report risks and behavior impact explicitly

## Environment Variables

- Expected keys in this project:

1. `API_URL`
2. `NEXT_PUBLIC_API_URL`
3. `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
4. `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`

- Never hardcode secrets or production URLs.
- Never print or expose secret values in logs or summaries.

## Coding Conventions

- TypeScript strict mode is on; keep types explicit at module boundaries.
- Follow existing style:

1. Prettier: single quotes, semicolons, trailing commas, print width 100
2. SCSS modules for component styles
3. Class naming for SCSS must satisfy stylelint pattern: `^([a-z][a-z0-9]*)(_[a-z0-9]+)*$`

- Avoid broad refactors unless explicitly requested.

## Dependency Policy

- Do not add, remove, or upgrade dependencies unless the user explicitly asks.
- If dependency changes are required to complete the task, call this out before changing `package.json` or `package-lock.json`.

## Forbidden Changes (Without Explicit Request)

- Do not edit:

1. `.env*`
2. CI/CD and infra files (`.github/**`, `Dockerfile`, `deployment.yaml`, `Jenkinsfile`, `nginx.conf`)
3. Lockfiles (`package-lock.json`) as a side effect of unrelated edits

- Do not perform large-scale renames/moves or cross-layer refactors.
- Do not weaken lint/style/type rules to make code pass.

## Commands

- Install deps: `npm ci`
- Run dev server: `npm run dev`
- Build: `npm run build`
- Start prod build: `npm run start`
- Lint: `npm run lint`
- SCSS lint: `npm run stylelint`
- Auto-fix SCSS lint: `npm run stylelint:fix`

## Validation Checklist

- After code changes, run the narrowest relevant checks first.
- Minimum expectation by change type:

1. TS/TSX/JS/JSX only: `npm run lint`
2. SCSS touched: `npm run stylelint` (and `npm run lint` if TS/TSX also changed)
3. Routing/config/middleware/auth/BFF/API changes: `npm run lint && npm run build`
4. Dependency changes: `npm run lint && npm run build`

- If a check cannot be run, state the reason explicitly.

## Change Size Control

- Keep edits minimal and task-scoped.
- If more than 10 files are changed, include a brief justification grouped by feature area.

## Git Hooks

- Husky pre-commit runs `npx lint-staged`.
- Keep staged files passing eslint/prettier/stylelint to avoid commit failures.

## Agent Behavior Expectations

- Make focused changes only in files relevant to the task.
- Preserve existing folder/layer boundaries.
- Prefer reusing existing abstractions/components over introducing parallel patterns.
- In final reports, include:

1. What changed
2. Why it changed
3. Which checks were run and results
4. Any skipped checks and why
5. Sensitive-area impact (only when applicable)
