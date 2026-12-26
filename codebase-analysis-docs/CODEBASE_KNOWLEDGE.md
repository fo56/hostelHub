# HostelHub: codebase knowledge

| | |
|---|---|
| Written against commit | `4c054e4` (short hash; a later commit only touches documents) |
| Branch | `fix/weekly-rule-limits`, based on `fix/smaller-bugs` |
| Working tree | Clean when analysed |
| Date | 2026-12-27 |
| Test run | Backend 196 of 196 passed, frontend 44 of 44 passed, both type checks and the frontend build passed. Details in [section 13](#13-build-run-and-test). |

**How to read this.** Paths are relative to the repo root, and `path:line` points at the commit above. A bare `:line` means the last file named before it. Anything not confirmed in the code is marked *(inferred: reason)*. "Confirmed by running" means the behaviour was reproduced on 2026-12-26 with a throwaway test against an in-memory MongoDB; the test is not part of the repo.

**Changes since last revision.** All fifteen open bugs are fixed and moved to [Recently fixed](#recently-fixed); line references to the files they touched were updated. Before that, the version of 2026-12-26 recorded no commit, so every section was rechecked, restructured and given line references. Four serious bugs found along the way are now fixed and listed under [Recently fixed](#recently-fixed). The gaps the old version listed are kept in section 14 where they still apply. The older [assets/ARCHITECTURE_DIAGRAMS.md](assets/ARCHITECTURE_DIAGRAMS.md) has more diagrams; the ones below live in `codebase-analysis-docs/assets/*.mmd`.

## TL;DR

HostelHub is a web app that several hostels share: admins plan weekly mess (canteen) menus, manage student accounts and close maintenance issues, while students vote on dishes, rate meals and report issues. The backend is an Express 5 and MongoDB API, the frontend is a React single-page app, and the interesting logic is a solver that turns votes, ratings, prices and admin rules into a weekly menu.

**Before changing anything, know this: the only thing separating one hostel's data from another's is a `hostelId` filter written by hand in each query.** Take `hostelId` from `req.user`, never from the request, and add a case to `backend/src/tests/integration/tenantIsolation.test.ts` for every new route. Also read the known gaps in section 14.

## 1. What this system is

- **Purpose:** run the mess menu, maintenance issues and accounts of student hostels in one deployment. Each hostel is a tenant, stored as one `Hostel` document (`backend/src/models/Hostel.ts:3`).
- **Users:** there are only two roles, `ADMIN` and `STUDENT` (`backend/src/models/User.ts:18`).

| Who | How the account is made | What they can do |
|---|---|---|
| Primary admin | Public hostel registration (`backend/src/controllers/auth.controller.ts:61`) | Everything; passes every permission check (`backend/src/middlewares/requirePermission.middleware.ts:21`) |
| Other admins | Created by an admin (`backend/src/controllers/adminUser.controller.ts:70`) | Only their `permissions`: `MANAGE_USERS`, `MANAGE_MENU`, `MANAGE_ISSUES`, `MANAGE_SETTINGS` (`backend/src/models/User.ts:20`) |
| Student | Created by an admin, one at a time or in bulk | Vote, suggest dishes, rate meals, raise issues, see stats |

- **Shape:** two npm packages, `backend/` and `frontend/`, with no root manifest. 149 TypeScript files, about 15,000 lines, of which about 3,700 are tests.

## 2. Features

| Feature | Business purpose | Entry point | Main modules | Depends on |
|---|---|---|---|---|
| Hostel registration | Let a new hostel start by itself | `POST /api/auth/admin/register` (`backend/src/routes/auth.routes.ts:20`) | `backend/src/controllers/auth.controller.ts` | Transactions |
| Sign-in and sessions | Identify users; force a private password | `POST /api/auth/login` (`backend/src/routes/auth.routes.ts:21`) | `backend/src/utils/jwt.ts`, `backend/src/services/password.service.ts` | `JWT_SECRET` |
| User management | Create accounts by room, disable leavers | `/api/admin/users` (`backend/src/app.ts:61`) | `backend/src/controllers/adminUser.controller.ts` | Hostel default password |
| Dish catalogue | Keep the list of dishes; review suggestions | `/api/admin/dishes` (`backend/src/app.ts:62`), `POST /api/dishes` (`backend/src/routes/dish.routes.ts:7`) | `backend/src/controllers/adminDish.controller.ts`, `backend/src/controllers/dish.controller.ts` | Meal plan |
| Voting | Let students steer the menu | `/api/student/votes` (`backend/src/routes/student.routes.ts:13`) | `backend/src/controllers/studentVote.controller.ts` | Active rotating dishes |
| Menu generation | Build a varied, liked, affordable week | `POST /api/admin/menu/generate` (`backend/src/routes/adminMenu.routes.ts:16`) | `backend/src/services/menuComputation.service.ts`, `backend/src/services/menuBuilder.service.ts` | Votes, reviews, rules, past menus |
| Menu rules in plain English | Let admins write rules without code | `POST /api/admin/settings/menu-constraints/preview` (`backend/src/routes/adminSettings.routes.ts:11`) | `backend/src/services/menuConstraintParser.service.ts` | Google Gemini |
| Meal reviews | Feed satisfaction into the next menu | `POST /api/reviews/submit` (`backend/src/routes/mealReview.routes.ts:7`) | `backend/src/controllers/mealReview.controller.ts` | Active dishes |
| Maintenance issues | Report and close repairs; export a PDF | `/api/issues` (`backend/src/app.ts:52`) | `backend/src/controllers/issue.controller.ts` | Issue categories |
| Settings | Meal plan, categories, default password, delete hostel | `/api/admin/settings` (`backend/src/app.ts:65`) | `backend/src/controllers/adminSettings.controller.ts` | |
| Dashboard and stats | Overview for admins, transparency for students | `/api/admin/dashboard` (`backend/src/app.ts:64`), `/api/student/stats` (`backend/src/routes/student.routes.ts:16`) | `backend/src/controllers/adminDashboard.controller.ts`, `backend/src/controllers/studentStats.controller.ts` | Activity log, votes, reviews |

## 3. Tech stack

| Layer | Used here | Where declared |
|---|---|---|
| Backend | Node 22, Express 5, TypeScript compiled to CommonJS, Mongoose 9 | `backend/package.json`, `backend/tsconfig.json` |
| Security | `jsonwebtoken`, `bcrypt`, `helmet`, `cors`, `express-rate-limit` | `backend/package.json` |
| Menu engine | `javascript-lp-solver` (integer programming), `json-logic-js` (rule conditions) | `backend/package.json` |
| AI and PDF | `@google/genai`, `pdfkit` | `backend/package.json` |
| Frontend | React 19, React Router 7, Vite 7, Tailwind CSS 4, Recharts, Lucide, react-hot-toast | `frontend/package.json` |
| Tests | Vitest, Supertest, mongodb-memory-server, Testing Library with jsdom | both `package.json` files |
| CI | GitHub Actions on Node 22 | `.github/workflows/ci.yml:15` |

There is no Docker or compose file, lint script, scheduled job, queue, email or payment code, and no generated source code.

## 4. Architecture

Source: `codebase-analysis-docs/assets/architecture.mmd`

```mermaid
flowchart LR
  browser["Browser<br/>frontend/src/main.tsx"]
  router["Pages and route guards<br/>routes/router.tsx"]
  useapi["API client and cache<br/>hooks/useApi.ts"]
  app["Express app<br/>backend/src/app.ts"]
  guards["Token, role and permission checks<br/>middlewares/"]
  ctl["Controllers<br/>controllers/"]
  score["Dish scoring<br/>menuComputation.service.ts"]
  solver["Menu solver<br/>menuBuilder.service.ts"]
  auto["Automatic draft<br/>menuAutoGenerate.service.ts"]
  parser["Rule parser<br/>menuConstraintParser.service.ts"]
  gemini["Google Gemini API"]
  db[("MongoDB replica set<br/>models/")]

  browser --> router --> useapi -->|"JSON over HTTP, Bearer token"| app
  app --> guards --> ctl
  ctl --> db
  ctl -->|"admin clicks Generate"| score
  ctl -->|"student saves votes, not awaited"| auto
  auto --> score
  auto --> solver
  ctl --> solver
  score --> db
  solver --> db
  ctl -->|"Preview Rules"| parser --> gemini
```

- The backend is one process. `backend/src/server.ts:15` connects to MongoDB, then listens. `backend/src/app.ts` only builds the Express app, which is why tests can import it without a port.
- Requests pass token check, role check, permission check, controller. Controllers talk to Mongoose models directly; `backend/src/services/` holds only the menu engine and password rules.
- **Indirect wiring to watch:**
  - Saving votes starts a menu build that nobody waits for (`backend/src/controllers/studentVote.controller.ts:126`).
  - Deleting a dish runs a Mongoose hook that edits five other collections (`backend/src/models/Dish.ts:24`).
  - The rate limiters and the "build already running" guard live in process memory (`backend/src/middlewares/rateLimit.middleware.ts:9`, `backend/src/services/menuAutoGenerate.service.ts:8`), so they do not work across several server instances.

## 5. Repository map

| Path | What it is for |
|---|---|
| `backend/src/app.ts` | Middleware order and router mounting |
| `backend/src/routes/` | One file per API area; permission checks are attached here |
| `backend/src/controllers/` | Input checks, queries and responses; most business rules |
| `backend/src/services/` | Scoring, solver, rule parser and validator, automatic drafts, passwords |
| `backend/src/models/` | Ten Mongoose schemas with their indexes |
| `backend/src/middlewares/` | Token, role, permission, rate limits, error handler |
| `backend/src/utils/` | Tokens, India-time helper, console logger |
| `backend/src/migrations/` | One manual, one-off migration |
| `backend/src/tests/` | Unit tests; `integration/` runs real requests against an in-memory MongoDB |
| `backend/seed/` | Test-database seed and its dish fixture |
| `backend/e2e-test.ts` | End-to-end script that CI runs against a live server |
| `frontend/src/routes/router.tsx` | All pages and the sign-in guards |
| `frontend/src/hooks/useApi.ts` | Every authenticated API call, with cache and token refresh |
| `frontend/src/contexts/` | Session (`AuthContext`) and light or dark theme |
| `frontend/src/pages/` | Admin and student pages |
| `frontend/src/components/ui/` | Reusable inputs, tables and dialogs |
| `frontend/src/index.css` | Theme tokens and text styles |

`.gitignore:13` to `.gitignore:17` also ignore `docs/`, `.agents/`, `backend/seed.ts`, `archive/` and `backend/src/scripts/`. Copies may exist on a developer's machine; they are not in the repo and were not read for this document. Do not run local scripts from there without reading them, because they can write to whatever `MONGODB_URI` points at *(inferred: from the file names only)*.

## 6. Entry points

### Processes and commands

| Entry | Started by | Notes |
|---|---|---|
| API server | `npm run dev` or `npm start` in `backend/` | `backend/src/server.ts:28` |
| Web app | `npm run dev` in `frontend/` | `frontend/index.html:14` loads `frontend/src/main.tsx:7` |
| Seed | `npm run seed` in `backend/` | Drops and rebuilds a `_test` database (`backend/seed/seedTestDb.ts:61`) |
| Migration | `npm run migrate:published-menus` in `backend/` | `backend/src/migrations/archiveDuplicatePublishedMenus.ts:15` |

### API routes

"Any user" means a valid token of either role. `P:` is the permission an admin needs.

| Method and path | Access | Route line |
|---|---|---|
| `GET /` | Public health check | `backend/src/app.ts:45` |
| `POST /api/auth/admin/register` | Public, 5 per hour per IP | `backend/src/routes/auth.routes.ts:20` |
| `POST /api/auth/login`, `/refresh` | Public, rate limited | `backend/src/routes/auth.routes.ts:21`, `:22` |
| `POST /api/auth/logout` | Public; needs only the refresh token | `backend/src/routes/auth.routes.ts:25` |
| `POST /api/auth/change-password` | Any user, even with a password change pending | `backend/src/routes/auth.routes.ts:28` |
| `GET /api/users/me` | Any user, even with a password change pending | `backend/src/routes/user.routes.ts:8` |
| `PUT /api/users/profile` | Any user | `backend/src/routes/user.routes.ts:10` |
| `POST /api/issues`, `GET /my-issues`, `/categories` | Any user | `backend/src/routes/issue.routes.ts:17`, `:18`, `:19` |
| `GET /api/issues/admin/all`, `/admin/export.pdf` | P: `MANAGE_ISSUES` | `backend/src/routes/issue.routes.ts:22`, `:23` |
| `PATCH /api/issues/:issueId/status`, `DELETE /:issueId` | P: `MANAGE_ISSUES` | `backend/src/routes/issue.routes.ts:25`, `:26` |
| `POST /api/dishes` (suggest) | Any user | `backend/src/routes/dish.routes.ts:7` |
| `POST /api/reviews/submit`, `GET /dish/:dishId` | Any user | `backend/src/routes/mealReview.routes.ts:7`, `:10` |
| `GET /api/student/menu/today`, `/menu/current` | Student | `backend/src/routes/student.routes.ts:9`, `:10` |
| `GET` and `POST /api/student/votes`, `GET /stats` | Student | `backend/src/routes/student.routes.ts:13`, `:14`, `:16` |
| `/api/admin/menu`: `GET /voting/stats`, `POST /generate`, `GET /preview`, `POST /publish`, `PUT /update`, `GET /history`, `DELETE /:menuId` | P: `MANAGE_MENU` | `backend/src/routes/adminMenu.routes.ts:15` to `:21` |
| `/api/admin/dishes`: `GET /`, `POST /`, `POST /:id/approve`, `POST /:id/reject`, `PUT /:id`, `PATCH /:id/toggle-status`, `DELETE /:id` | P: `MANAGE_MENU` | `backend/src/routes/adminDish.routes.ts:16` to `:33` |
| `/api/admin/users`: `POST /`, `POST /bulk`, `GET /`, `GET`, `PUT` and `DELETE /:userId`, `PATCH /:userId/deactivate` and `/reactivate` | P: `MANAGE_USERS` | `backend/src/routes/adminUser.routes.ts:17` to `:41` |
| `GET /api/admin/settings/options` (meal plan and closure remark only) | Any admin, no permission check | `backend/src/routes/adminSettings.routes.ts:9` |
| `/api/admin/settings`: `GET /`, `PUT /`, `POST /menu-constraints/preview` and `/confirm`, `DELETE /hostel` | P: `MANAGE_SETTINGS`; hostel deletion also needs the primary admin and their password | `backend/src/routes/adminSettings.routes.ts:7` to `:13` |
| `GET /api/admin/reviews`, `/reviews/stats` | Any admin, no permission check | `backend/src/routes/adminReview.routes.ts:6`, `:11` |
| `GET /api/admin/dashboard` | Any admin, no permission check | `backend/src/routes/adminDashboard.routes.ts:7` |

### Pages

Public: `/`, `/login`, `/admin/register` (`frontend/src/routes/router.tsx:72`). Admin: `/admin/dashboard`, `users`, `menu`, `issues`, `dishes`, `settings` (`frontend/src/routes/router.tsx:78`). Student: `/student/dashboard`, `voting/status`, `issues`, `stats` (`frontend/src/routes/router.tsx:89`). Pages are loaded lazily, and unknown URLs go to `/`.

## 7. Key flows

### 7.1 Generate and publish a menu (the main flow)

Source: `codebase-analysis-docs/assets/menu-generation.mmd`

```mermaid
sequenceDiagram
  actor Admin
  participant Page as AdminMessMenu.tsx
  participant API as adminMenu.controller.ts
  participant Score as menuComputation.service.ts
  participant Build as menuBuilder.service.ts
  participant DB as MongoDB
  Admin->>Page: Click Generate New Menu
  Page->>API: POST /api/admin/menu/generate
  API->>DB: Delete every DRAFT menu of the hostel
  API->>Score: computeMenuRecommendations(hostelId)
  Score->>DB: Aggregate dishes, votes and reviews
  Score->>DB: Replace MenuRecommendation rows
  loop Standard, then Low Repetition
    API->>Build: buildMessMenu(hostelId, variant)
    Build->>DB: Read hostel, last 60 days of menus, scores
    Build->>Build: Solve the week, together where rules are shared
    alt Rules clash
      Build->>Build: Leave out the clashing rules, record them in solverFailures
    end
    Build->>DB: Create DRAFT menu
  end
  API-->>Page: 200 with menuIds
  Page->>API: GET /api/admin/menu/preview
  Admin->>Page: Click Publish Menu
  Page->>API: POST /api/admin/menu/publish
  API->>DB: Transaction, archive old menu, publish draft, archive other drafts
  API->>DB: Clear every wantsNewMenu request
  API-->>Page: 200 Published
```

1. **Start.** The admin clicks Generate (`frontend/src/pages/admin/AdminMessMenu.tsx:111`). The button is disabled until somebody has voted (`:149`); the API itself has no such rule.
2. **Clear drafts.** `generateFinalMenu` deletes all of the hostel's drafts, including hand-edited ones (`backend/src/controllers/adminMenu.controller.ts:34`).
3. **Score dishes.** `computeMenuRecommendations` scores every `ACTIVE`, `ROTATING` dish (`backend/src/services/menuComputation.service.ts:30`) as 40% votes, 20% rating, 20% health, 20% cost (`:205`). Each student counts once per dish (`:59`), and votes are relative to the most-voted dish (`:174`). Ratings count less as they age, and a dish with no reviews gets 3 out of 5 (`:139`, `:167`). The old scores are deleted and replaced without a transaction (`:231`).
4. **Load history.** `buildMessMenu` notes how many days ago each dish was last served, using menus in service during the last 60 days (`backend/src/services/menuBuilder.service.ts:302`).
5. **Lay out the week.** Inactive meals and inactive categories are skipped (`backend/src/services/menuBuilder.service.ts:362`, `:389`). `FIXED` dishes go on every day (`:366`). Off-days become `CLOSED` (`:381`).
6. **Solve.** `planWeek` plans every meal and category (`backend/src/services/menuBuilder.service.ts:247`, `:416`). Those that share a limit or a requirement are solved together (`:225`), the rest one by one. The solver picks one dish per open day to maximise `score x 200` minus a penalty for recent serving (`:172`); the "Low Repetition" variant triples that penalty (`:170`). A variety cap stops one dish filling the week, unless nothing else is possible (`:136`, `:84`). To stay fast, only the best few of the dishes that every rule treats alike reach the solver (`:177`).
7. **Apply rules.** `ALLOW_IF` removes dishes from days (`backend/src/services/menuBuilder.service.ts:53`). `LIMIT` caps the servings of all matching dishes together, per week or window of days, on the days its condition covers (`:61`, `:158`). `REQUIRE_IF` asks for at least one matching dish that day (`:151`). Both count across every meal and category the rule covers, so "paneer twice a week" means twice in the whole menu, and "dal on Monday" is met by one dal that day. A rule can name a tag or one dish (`:34`), and a limit of 0 means never.
8. **Handle clashes.** If the rules can't all be met, `planWeek` adds them one at a time in the admin's order and leaves out each one that has no solution (`backend/src/services/menuBuilder.service.ts:247`), so the earlier of two clashing rules wins. Each rule left out, and each category that the rules leave without a dish on some days, is named in `solverFailures` (`:422`, `:427`), which the page shows as a toast (`frontend/src/pages/admin/AdminMessMenu.tsx:35`).
9. **Review.** Two drafts are saved. Moving a dish between days saves at once through `PUT /update` (`frontend/src/pages/admin/AdminMessMenu.tsx:76`), which accepts only drafts and only active dishes of the hostel (`backend/src/controllers/adminMenu.controller.ts:97`, `:102`).
10. **Publish.** One transaction archives the live menu, publishes the draft and archives the other drafts (`backend/src/controllers/adminMenu.controller.ts:172`). A unique partial index guarantees one published menu per hostel (`backend/src/models/MessMenu.ts:40`). Requests for a new menu are then cleared (`backend/src/controllers/adminMenu.controller.ts:201`).

Errors: unknown menu 404, non-draft 409, anything thrown goes to the shared error handler.

### 7.2 Sign in and stay signed in

Source: `codebase-analysis-docs/assets/auth-session.mmd`

```mermaid
sequenceDiagram
  participant UI as useApi.ts
  participant MW as verifyToken.middleware.ts
  participant AC as auth.controller.ts
  participant DB as MongoDB
  UI->>AC: POST /api/auth/login
  AC->>DB: Find user, compare bcrypt hash
  AC->>DB: Store SHA-256 of the refresh token
  AC-->>UI: Access token (15 min) and refresh token (30 days)
  UI->>MW: Request with Bearer access token
  MW->>DB: Check the account is still active
  alt mustChangePassword is true
    MW-->>UI: 403 PASSWORD_CHANGE_REQUIRED
  else Access token expired
    MW-->>UI: 401
    UI->>AC: POST /api/auth/refresh
    AC->>DB: Find and delete the stored refresh token
    AC-->>UI: New access and refresh tokens
    UI->>MW: Retry the request once
  end
```

1. Login passes the IP limiter and the per-username limiter (`backend/src/routes/auth.routes.ts:21`), then compares the bcrypt hash. An unknown username costs the same time as a wrong password (`backend/src/controllers/auth.controller.ts:116`).
2. If the password is the hostel's shared default, the account is flagged `mustChangePassword` (`backend/src/controllers/auth.controller.ts:137`).
3. The user gets a 15-minute access token and a 30-day refresh token (`backend/src/utils/jwt.ts:6`). Each token carries its type, and only the refresh token's SHA-256 is stored (`backend/src/utils/jwt.ts:43`).
4. `verifyToken` checks the signature, refuses anything but an access token (`backend/src/middlewares/verifyToken.middleware.ts:54`), blocks accounts that owe a password change, and reads the user to be sure they are active (`backend/src/middlewares/verifyToken.middleware.ts:51`, `:68`, `:75`). A deactivated user is therefore locked out immediately.
5. On a 401, `useApi` refreshes once and retries. A shared promise stops parallel refreshes (`frontend/src/hooks/useApi.ts:69`). Refresh tokens work once, because checking one deletes it (`backend/src/utils/jwt.ts:69`).
6. Only a real refusal signs the user out. A network failure or 5xx keeps the session (`frontend/src/lib/authErrors.ts:12`, `frontend/src/contexts/AuthContext.tsx:59`).
7. While a change is pending, the frontend replaces every protected page with the change form (`frontend/src/routes/router.tsx:54`). A successful change revokes all refresh tokens and returns new ones (`backend/src/controllers/auth.controller.ts:232`).

### 7.3 Vote, and automatic drafts

1. `GET /api/student/votes` returns the meal plan, votable dishes and saved votes. Votes for dishes that are no longer available are left out, otherwise the next save would be refused (`backend/src/controllers/studentVote.controller.ts:40`).
2. `POST` checks that every dish is an active rotating dish of the hostel (`:93`), drops repeats so that a dish counts once per student (`:108`), then replaces the student's single vote record (`:115`).
3. `maybeAutoGenerateMenu` starts without being awaited (`:126`). It acts when at least half of the **active students** ask for a new menu (`backend/src/services/menuAutoGenerate.service.ts:30`).
4. It clears the requests, rescores and builds one "Standard" draft (`:33` to `:35`). It never publishes, does not delete older drafts, writes no activity entry, and only logs failures (`:38`).

### 7.4 Create student accounts

1. The admin adds one student, generates accounts from room ranges such as `A1-A50`, or pastes CSV lines (`frontend/src/pages/admin/components/UserModals.tsx:194`, `:289`).
2. Usernames follow `<room>.<n>@<domain>`, where `n` is one more than the highest number in use (`backend/src/controllers/adminUser.controller.ts:29`). Other admins get `secadmin<n>@<domain>` (`:35`). Usernames are lower case, so rooms `F1` and `f1` share one sequence; the room itself is stored as typed.
3. A row without a password uses the hostel default; with no default set, the whole import is refused (`backend/src/controllers/adminUser.controller.ts:191`). New hostels start with no default (`backend/src/models/Hostel.ts:21`). Any other unusable row is skipped, and the answer lists its row number and reason in `skipped` (`backend/src/controllers/adminUser.controller.ts:206`, `:298`), which the page shows (`frontend/src/pages/admin/components/UserModals.tsx:156`).
4. An admin can only grant permissions they hold (`backend/src/controllers/adminUser.controller.ts:61`), and one bad admin row rejects the whole import (`:197`).
5. Every new account must change its password at first sign-in (`backend/src/controllers/adminUser.controller.ts:139`, `:268`).

### 7.5 Raise and close an issue

1. The page asks for a full name first (`frontend/src/pages/student/StudentIssues.tsx:119`), then posts category, priority and description.
2. The API checks the priority and that the category is active; a hostel without its own list uses the defaults in `backend/src/utils/issueCategories.ts:7` (`backend/src/controllers/issue.controller.ts:22`, `:34`). The student's name and room are copied onto the issue (`:43`).
3. An admin closes or reopens it, optionally with a note (`backend/src/controllers/issue.controller.ts:90`). There are only two states, `OPEN` and `CLOSED` (`backend/src/models/Issue.ts:11`); issues cannot be assigned to anyone.

## 8. How features interact

- **Settings shape everything.** Removing a meal category moves its dishes to a chosen replacement or deactivates them; dishes, votes and reviews are not deleted (`backend/src/controllers/adminSettings.controller.ts:102`). Whole meals cannot be removed, only switched off (`:89`).
- **Dishes link by name to the meal plan.** `Dish.mealType` and `Dish.category` are plain strings that must equal `mealPlan.mealName` and `categoryName`. Rename one side only and the dish stops being scheduled, because the solver looks scores up by both names (`backend/src/services/menuBuilder.service.ts:391`).
- **Votes and reviews meet in the score** (`backend/src/services/menuComputation.service.ts:202`).
- **Past menus affect new ones.** Deleting a menu from history removes its repetition penalty.
- **Deleting a dish** removes it from votes, reviews, scores, all menus and dish-specific rules (`backend/src/models/Dish.ts:30` to `:69`).
- **Publishing resets demand.** All `wantsNewMenu` flags are cleared, but votes are kept.
- **Changing an admin's permissions** revokes their refresh tokens (`backend/src/controllers/adminUser.controller.ts:501`). Permissions are read from the database per request, so the change applies at once.
- **The default password** is used to create accounts, to detect accounts that must change it, and to stop people choosing it (`backend/src/services/password.service.ts:31`, `:54`).

## 9. Cross-cutting concerns

| Concern | How it works |
|---|---|
| Authentication | `verifyToken` is mounted in `backend/src/app.ts:52` to `:65`; `/api/users` attaches it per route. |
| Roles | `requireRole` trusts the role in the token (`backend/src/middlewares/requireRole.middleware.ts:10`). |
| Permissions | `requirePermission` reads the user from the database each time (`backend/src/middlewares/requirePermission.middleware.ts:15`). The frontend shows all admin links whatever the permissions (`frontend/src/components/common/AppTopbar.tsx:9`), so limited admins see pages that answer 403. |
| Tenant isolation | By hand: `hostelId` from `req.user` in each query. Another hostel's user or dish answers 404; another hostel's issue answers 403 (`backend/src/controllers/issue.controller.ts:114`). |
| Validation | Hand-written in controllers, plus Mongoose schemas. There is no validation library. Update calls skip schema validators unless they pass `runValidators`. |
| Errors | Express 5 forwards rejected promises, so controllers need no try/catch. The handler maps duplicate keys to 409, and malformed IDs and schema errors to 400. Errors that Express marks safe to show keep their message; everything else is a 500 that says only "Internal server error" (`backend/src/middlewares/errorHandler.ts:15`, `:21`, `:26`, `:35`, `:40`). The log has the full error. |
| Status codes the client relies on | A 401 means "session expired" and triggers a refresh, so wrong-password checks answer 400 (`backend/src/controllers/auth.controller.ts:216`). |
| Transactions | Registration, publishing and hostel deletion. They need a MongoDB replica set. |
| Caching | Browser only: GET responses for 5 minutes, all cleared by any write (`frontend/src/hooks/useApi.ts:15`, `:130`) and on session change (`frontend/src/services/auth.service.ts:246`). |
| Rate limits | Login: 5 failures per username and 100 attempts per IP per 15 minutes. Refresh: 300 per IP per 15 minutes. Registration: 5 per IP per hour (`backend/src/middlewares/rateLimit.middleware.ts:33`, `:46`, `:56`, `:67`). |
| Logging | Console lines with time, level and area (`backend/src/utils/logger.ts:3`). |
| Audit trail | Most admin actions write a free-text `ActivityLog` row; the dashboard shows the latest 15 (`backend/src/controllers/adminDashboard.controller.ts:28`). |
| Time | "Today" is always India time (`backend/src/utils/hostelTime.ts:9`), with a copy in `frontend/src/lib/hostelTime.ts:9`. |

**Routes that skip the usual checks:** the public auth routes; `/me` and `/change-password` allow a pending password change; `/admin/reviews` and `/admin/dashboard` have no permission check, so any admin can read student names and emails attached to reviews (`backend/src/controllers/adminReview.controller.ts:47`).

## 10. Data model

Source: `codebase-analysis-docs/assets/data-model.mmd`

```mermaid
erDiagram
  Hostel ||--o{ User : has
  Hostel ||--o{ Dish : has
  Hostel ||--o{ MessMenu : has
  Hostel ||--o{ Issue : has
  Hostel ||--o{ ActivityLog : has
  Hostel ||--o{ MenuRecommendation : has
  User ||--o| StudentVote : casts
  User ||--o{ MealReview : writes
  User ||--o{ Issue : raises
  User ||--o{ RefreshToken : holds
  Dish ||--o{ MealReview : receives
  Dish ||--o{ MenuRecommendation : "scored in"
  Dish }o--o{ MessMenu : "served in slots"
  Dish }o--o{ StudentVote : "voted for"
  Hostel {
    string domain UK
    array mealPlan
    array issueCategories
    array menuConstraints
    string defaultPassword
  }
  User {
    ObjectId hostelId FK
    string username UK
    string passwordHash
    boolean mustChangePassword
    string role
    boolean isPrimaryAdmin
    array permissions
    boolean isActive
  }
  Dish {
    ObjectId hostelId FK
    string mealType
    string category
    string itemClass
    string status
    number priceScore
    number healthScore
  }
  MessMenu {
    ObjectId hostelId FK
    string status
    date effectiveFrom
    date effectiveTo
    array meals
    array solverFailures
  }
  StudentVote {
    ObjectId userId UK
    array votes
    boolean wantsNewMenu
  }
  MealReview {
    ObjectId studentId FK
    ObjectId dishId FK
    date servedOn
    number rating
  }
  Issue {
    ObjectId raisedBy FK
    string category
    string priority
    string status
  }
  MenuRecommendation {
    ObjectId dishId FK
    number finalScore
  }
  RefreshToken {
    ObjectId userId FK
    string token UK
    date expiresAt
  }
  ActivityLog {
    ObjectId userId FK
    string action
  }
```

- **`Hostel`** (`backend/src/models/Hostel.ts:3`): the tenant. Holds the meal plan, issue categories, menu rules and default password in one document.
- **`User`** (`backend/src/models/User.ts:3`): `username` is globally unique and stored in lower case. `email` is optional and has no unique index.
- **`Dish`** (`backend/src/models/Dish.ts:3`): `UNDER_REVIEW`, `ACTIVE` or `INACTIVE`; `FIXED` (every day) or `ROTATING` (solver chooses).
- **`MessMenu`** (`backend/src/models/MessMenu.ts:18`): `DRAFT`, `PUBLISHED` or `ARCHIVED`. Each meal has seven slots, Monday first.
- **`StudentVote`** (`backend/src/models/StudentVote.ts:14`): one record per student, replaced on each save.
- **`MealReview`** (`backend/src/models/MealReview.ts:16`): unique per student, dish and day. `servedOn` is midnight UTC of the hostel's date.
- **`MenuRecommendation`** (`backend/src/models/MenuRecommendation.ts:3`): derived scores, rebuilt on every generation. Safe to lose.
- **`RefreshToken`** (`backend/src/models/RefreshToken.ts:3`): hashed; MongoDB removes rows after 30 days (`:7`).

**Two ways of numbering days.** Menu slots, the solver and `hostelToday()` use 0 for Monday. `Hostel.mealPlan[].offDays` uses JavaScript's 0 for Sunday (`backend/src/models/Hostel.ts:10`). The conversion is `(i + 1) % 7` (`backend/src/services/menuBuilder.service.ts:377`).

## 11. External services and APIs

| Service | Used for | Where | If it fails |
|---|---|---|---|
| MongoDB | All data | `backend/src/config/db.ts:7` | The server exits at start-up (`:13`) |
| Google Gemini, model `gemini-3.6-flash` | Turning rule text into structured rules | `backend/src/services/menuConstraintParser.service.ts:80` | Preview returns 500; saved rules and menu building still work |
| Google Fonts | Inter and JetBrains Mono | `frontend/index.html:10` | Browser fallback fonts |

A preview sends the hostel's active dish list (ID, name, meal, tags) and the admin's text to Google. No student data is included (`backend/src/controllers/adminSettings.controller.ts:137`). `frontend/vercel.json` rewrites all paths to `index.html`, which points to Vercel hosting for the frontend *(inferred: from the file name and format)*.

## 12. Configuration

Names only. `backend/.env.example` and `frontend/.env.example` list most of them. "Required" means the app does not work properly without it.

| Name | Read at | Purpose | Default | Required |
|---|---|---|---|---|
| `MONGODB_URI` | `backend/src/config/db.ts:6`, `backend/src/migrations/archiveDuplicatePublishedMenus.ts:16`, `backend/seed/seedTestDb.ts:44`, `backend/e2e-test.ts:8` | Main database | Local MongoDB, database `hostelHub` | In production |
| `JWT_SECRET` | `backend/src/utils/jwt.ts:10`, `backend/src/middlewares/verifyToken.middleware.ts:51` | Signs both token types | None | Yes; not checked at start-up |
| `PORT` | `backend/src/server.ts:13` | API port | `5000`, but the frontend expects `8000` | Locally, set it to 8000 |
| `FRONTEND_URL` | `backend/src/app.ts:30` | Allowed CORS origin | `http://localhost:5173` | In production |
| `TRUST_PROXY_HOPS` | `backend/src/app.ts:28` | Proxies in front of the API, so rate limits see the real IP | `1` | If the count differs |
| `GEMINI_API_KEY` | `backend/src/services/menuConstraintParser.service.ts:77` | Rule previews | None | Only for that feature |
| `MONGODB_TEST_URI` | `backend/seed/seedTestDb.ts:43` | Seed target | `MONGODB_URI` with `_test` added | No |
| `SEED_PASSWORD` | `backend/seed/seedTestDb.ts:65` | Password of seeded accounts | A value in that line | No |
| `VITE_API_URL` | `frontend/src/lib/constants.ts:1` | API base URL, fixed at build time | `http://localhost:8000/api` | In production |

`NODE_ENV` is in `backend/.env.example`, but no code in this repo reads it; libraries may.

## 13. Build, run and test

Commands come from the two `package.json` files and `.github/workflows/ci.yml` unless marked.

| Task | In `backend/` | In `frontend/` |
|---|---|---|
| Install | `npm ci --include=optional` | `npm ci --include=optional` |
| Run locally | `npm run dev` | `npm run dev` |
| Type check | `npx tsc --noEmit` | `npm run build` (runs `tsc -b`) |
| Test | `npm run test` | `npm run test` |
| Build | `npm run build` | `npm run build` |
| Start the build | `npm start` | `npm run preview` |

- A local MongoDB must be a replica set. `README.md:76` explains how.
- `npm run dev` for the backend uses `ts-node -T`, which skips type checking (`backend/nodemon.json`).
- One backend test file: `npx vitest run src/tests/integration/menu.test.ts` *(suggestion, not in a manifest)*.
- Backend integration tests need a MongoDB binary, which mongodb-memory-server downloads on first use (`backend/src/tests/integration/harness.ts:15`).

**Results on 2026-12-27 (Windows, Node 22.18):**

| Check | Result |
|---|---|
| Backend tests | Passed: 15 files, 196 tests |
| Frontend tests | Passed: 11 files, 44 tests |
| Backend `npx tsc --noEmit` | Passed |
| Frontend `npx tsc --noEmit -p tsconfig.app.json` | Passed |
| Frontend Vite build, to a temporary folder | Passed |
| Backend `npm run build` | Skipped: the type check covers the same compile, and it would overwrite local `dist` |
| End-to-end script, seed, migration | Skipped: they need a real database |
| Lint | No lint script exists |

The installed packages were older than the manifests ask for (Vitest 2.1.9 instead of `^5.1.2`, Vite 7.3.6 instead of `^7.3.8`), so CI runs newer versions than this check did.

**Test coverage.** Well covered: tenant isolation of users and dishes, permissions, login limits, password change, publishing, data safety, menu rules, bulk import, PDF filters, India time. Not covered: the rule parser, issue status and deletion routes, cross-hostel issue access, and most pages.

## 14. Things you must know before changing code

### Open bugs

None known. The fifteen found on 2026-12-26 are fixed; see [Recently fixed](#recently-fixed).

### Other known gaps

- **No password reset.** An admin can only delete the account and create a new one. A primary admin who forgets their password needs a database change.
- **One busy network can lock itself out.** The per-IP login limit counts successful logins too, so 100 sign-ins from one Wi-Fi in 15 minutes block the next person (`backend/src/middlewares/rateLimit.middleware.ts:46`).
- **Access tokens cannot be revoked.** After a logout or password change, one that was already issued works until it expires, at most 15 minutes. Deactivating an account does take effect at once.
- **Refreshing the session of a deactivated user returns 500**, not 401 (`backend/src/utils/jwt.ts:94`).
- **Unreadable rule conditions become "always true"** when Gemini's answer is parsed (`backend/src/services/menuConstraintParser.service.ts:101`).
- **Switched-off meals and categories still appear on the voting page**, because the API returns the whole meal plan (`backend/src/controllers/studentVote.controller.ts:55`).
- **No length limits** on text such as dish names and issue descriptions, and no cap on dish suggestions.
- **Lists are loaded whole**: users, issues and past menus. Scoring matches the hostel through `$expr` on a converted ID (`backend/src/services/menuComputation.service.ts:34`), which is slower than a plain match.
- **Similar hostel names clash**, because the domain is the first 10 characters of the name (`backend/src/controllers/auth.controller.ts:28`).

### Recently fixed

Fixed in commits `e09ba32`, `331b71e`, `24da6b8` and `4c054e4`. Keep their tests passing.

| Was | Now | Test |
|---|---|---|
| Limits and requirements counted per meal and category, so "paneer twice a week" allowed two in each | They count across the whole week's menu (`backend/src/services/menuBuilder.service.ts:124`, `:225`) | `backend/src/tests/integration/menuRules.test.ts` |
| Rules were lost without a word: `LIMIT` ignored its condition, and one impossible rule dropped every rule for that category | Limits check their condition, and only the clashing rules are left out and named (`backend/src/services/menuBuilder.service.ts:61`, `:247`) | `backend/src/tests/integration/menuRules.test.ts` |
| Switched-off meal categories were still filled | They are skipped (`backend/src/services/menuBuilder.service.ts:389`) | `backend/src/tests/integration/menuRules.test.ts` |
| Rules were not checked again when saved | The preview's checks, now stricter, run on every save (`backend/src/controllers/adminSettings.controller.ts:164`, `backend/src/services/menuConstraintValidator.service.ts:27`) | `backend/src/tests/integration/adminFixes.test.ts` |
| Votes for a category with a hyphen in its name were lost | Meal and category are kept as a pair, and votes are filed under the dish's own category, which also brings back old ones (`frontend/src/pages/student/StudentVoting.tsx:17`) | `frontend/src/pages/student/student.test.tsx` |
| Bulk import said "undefined users" and hid skipped rows | It shows the count, and each skipped row with its reason (`backend/src/controllers/adminUser.controller.ts:206`) | `backend/src/tests/integration/adminFixes.test.ts`, `frontend/src/pages/admin/admin.test.tsx` |
| The Default Closure Remark was never saved | It is saved and loaded (`backend/src/controllers/adminSettings.controller.ts:30`, `:119`) | `backend/src/tests/integration/adminFixes.test.ts` |
| Students in a new hostel could only pick "Other" | Settings and students share one default list (`backend/src/utils/issueCategories.ts:10`) | `backend/src/tests/integration/adminFixes.test.ts` |
| Dish names such as `Paneer (dry` caused errors or wrong duplicates | Names are matched as plain text (`backend/src/controllers/dish.controller.ts:8`) | `backend/src/tests/integration/adminFixes.test.ts` |
| A malformed ID answered 500 with database details | It answers 400, and server errors hide their details (`backend/src/middlewares/errorHandler.ts:21`, `:40`) | `backend/src/tests/integration/adminFixes.test.ts` |
| Deleting a user claimed to delete all their records | Votes go; issues and reviews stay, and the messages say so (`backend/src/controllers/adminUser.controller.ts:432`) | `backend/src/tests/integration/adminFixes.test.ts` |
| Rating a dish twice in a day looked like a success | The student is told they already reviewed it (`frontend/src/pages/student/StudentDashboard.tsx:82`) | `frontend/src/pages/student/student.test.tsx` |
| The issues PDF ignored the page's filters | It follows status, category and priority (`backend/src/controllers/issue.controller.ts:199`, `:206`) | `backend/src/tests/integration/adminFixes.test.ts` |
| The Dishes and Issues pages failed without `MANAGE_SETTINGS` | They read `GET /api/admin/settings/options`, which leaves out everything else (`backend/src/controllers/adminSettings.controller.ts:38`) | `backend/src/tests/integration/adminFixes.test.ts` |
| Admins could not change their own password in the app | The top bar has a profile button for them too (`frontend/src/components/common/AppTopbar.tsx:77`) | `frontend/src/components/common/AppTopbar.test.tsx` |

Fixed earlier, in commit `3ba614d` and before it:

| Was | Now | Test |
|---|---|---|
| A refresh token opened any route without a role check for up to 30 days, even after logout, and skipped the forced password change | Tokens carry a `type`, and `verifyToken` accepts only `access` (`backend/src/utils/jwt.ts:33`, `backend/src/middlewares/verifyToken.middleware.ts:54`). Older access tokens are refused too, so a signed-in browser refreshes once and carries on | `backend/src/tests/integration/authSecurity.test.ts` |
| One student could send the same dish 50 times and count as 50 votes | Repeats are dropped on save, and scores and statistics count each student once, including repeats saved earlier (`backend/src/controllers/studentVote.controller.ts:108`, `backend/src/services/menuComputation.service.ts:59`) | `backend/src/tests/integration/dataSafety.test.ts` |
| Menu rules naming one dish never matched, and a limit of 0 still allowed one serving | IDs are compared as text, and 0 means never (`backend/src/services/menuBuilder.service.ts:34`, `:158`) | `backend/src/tests/integration/menu.test.ts` |
| The second student in a room such as `F1` was refused, or skipped in a bulk import | The next number is looked up in lower case (`backend/src/controllers/adminUser.controller.ts:30`) | `backend/src/tests/integration/dataSafety.test.ts` |

### Security notes

- **Hostel registration is public.** Anyone can create a hostel; the only brake is the rate limit.
- **The hostel default password is stored in plain text** and returned to admins with `MANAGE_SETTINGS` (`backend/src/models/Hostel.ts:21`, `backend/src/controllers/adminSettings.controller.ts:29`). Usernames follow a pattern, so anyone who knows it can take over accounts that have not signed in yet.
- **Passwords are committed in code**: an old shared fallback (`backend/src/services/password.service.ts:18`), the seed default (`backend/seed/seedTestDb.ts:65`, also `README.md:95`) and a CI signing key (`.github/workflows/ci.yml:74`). The fallback is only used to detect accounts still on it. Change the password of any real account that uses one of these, and rotate the CI key if any real environment shares it.
- **Tokens are in `localStorage`** (`frontend/src/services/auth.service.ts:247`), so any script injection could steal them.
- **Any admin with `MANAGE_USERS`** can deactivate or delete other admins, except the primary one (`backend/src/controllers/adminUser.controller.ts:372`, `:428`).
- **"Recovery" email** is collected (`frontend/src/pages/admin/AdminRegister.tsx:89`), but no password recovery exists.

### Fragile code

- **Delete dishes only with `Dish.findOneAndDelete()`.** `deleteOne` and `deleteMany` skip the clean-up hook (`backend/src/models/Dish.ts:24`). Deleting a hostel is the exception, because it clears every collection itself (`backend/src/controllers/adminSettings.controller.ts:206`).
- **Old menus can contain empty dishes.** Dishes deleted before December 2026 were not removed from rotating slots, so those entries load as `null`. Check for it, as `frontend/src/pages/admin/components/MenuSlotsTable.tsx:31` does.
- **A missing `JWT_SECRET` shows up late.** The server starts; registration then saves the hostel and fails while creating tokens (`backend/src/controllers/auth.controller.ts:73`, `:75`).
- **Primary admin is decided two ways**: the `isPrimaryAdmin` flag in most checks, the username `admin@<domain>` when listing, deactivating or deleting (`backend/src/controllers/adminUser.controller.ts:324`, `:372`).
- **Meal names are fixed in several places** although the meal plan looks free: `backend/src/models/MealReview.ts:8`, `backend/src/controllers/mealReview.controller.ts:7`, `backend/src/models/Hostel.ts:30`, `backend/src/services/menuConstraintParser.service.ts:17`, `frontend/src/pages/admin/components/RatingTrendModal.tsx:4`.
- **`Select` is not a native select.** Its `onChange` passes `{ target: { name, value } }` (`frontend/src/components/ui/select.tsx:41`). Do not mark it `required`: the real field is hidden, so the browser would block the form silently.
- **`useApi` hides server messages** for 403, 404 and 500 (`frontend/src/hooks/useApi.ts:108`). It also shows a toast for most other errors, so a page that shows its own can produce two.
- **Bulk import is not a transaction.** A failure halfway leaves the earlier accounts created (`backend/src/controllers/adminUser.controller.ts:206`).
- **History days use UTC**, unlike the rest of the app (`backend/src/services/menuBuilder.service.ts:317`).
- **Two browser tabs can race** to use the same single-use refresh token, which may sign one out *(inferred: the refresh lock is per tab; not reproduced)*.

### Where comments, screens and docs disagree with the code

| Says | Reality |
|---|---|
| `frontend/src/pages/student/StudentVoting.tsx:447`: 50% of *voting* students replace the menu instantly | 50% of *active* students create a draft that an admin must publish |
| `frontend/src/pages/admin/AdminSettings.tsx:309`: an empty default password means random passwords | Empty is refused, and accounts without a password cannot be created |

The README was corrected together with this document and matches the code.

### Gaps in CI

- `npx tsc --noEmit` for the frontend checks nothing, because `frontend/tsconfig.json` lists no files. The build step does the real check (`.github/workflows/ci.yml:45`, `:53`).
- The end-to-end menu step cannot pass, and the script hides it: it reads `generated.variants[0]`, the API returns `menuIds`, and the error is only printed as a warning (`backend/e2e-test.ts:233`, `:249`; `backend/src/controllers/adminMenu.controller.ts:49`).

### Unused code

- `MenuRecommendation.healthScore` is never filled; the scoring query names it `healthEfficiency` (`backend/src/services/menuComputation.service.ts:220`). Confirmed by running.
- Menu slots have `timing`, `overriddenBy` and `overriddenAt`, but nothing fills the last two (`backend/src/models/MessMenu.ts:11`).

### Text aimed at AI tools

`backend/src/models/User.ts:11` mentions a "schema lock in `.agents/AGENTS.md`". That file is gitignored and was not followed here; ask the owner before changing schemas. The long prompt in `backend/src/services/menuConstraintParser.service.ts:39` is application code sent to Gemini.

## 15. Change recipes

**Add an API endpoint** (example: menu history)
1. Write the controller: take `hostelId` from `req.user!.hostelId` and filter by it (`backend/src/controllers/adminMenu.controller.ts:119`).
2. Check any ID with `isValidObjectId`, and answer 404 for other hostels (`:131`, `:134`).
3. Register it with its permission (`backend/src/routes/adminMenu.routes.ts:20`). Put fixed paths before `/:id` paths.
4. For a new router, mount it in `backend/src/app.ts:60` with `verifyToken` and `requireRole`.
5. Write an `ActivityLog` row for changes (`backend/src/controllers/adminMenu.controller.ts:142`).
6. Add tenant and permission tests next to `backend/src/tests/integration/tenantIsolation.test.ts:18`, using `backend/src/tests/integration/harness.ts`.

**Add a page** (example: student stats)
1. Create the component in `frontend/src/pages/student/` and load data with `useApi().request`.
2. Add the lazy import and route (`frontend/src/routes/router.tsx:23`, `:93`).
3. Add the menu link (`frontend/src/components/common/AppTopbar.tsx:18`).

**Add a database field**
1. Edit the schema and give it a default, so old documents still work (`backend/src/models/User.ts:17`).
2. Add it to every whitelist it must pass. Controllers pick fields by name, both when reading (`backend/src/controllers/adminSettings.controller.ts:20`) and writing (`:63`). The Default Closure Remark was lost for months because it was missing from both.
3. Update `backend/seed/seedTestDb.ts` if the seed needs it.

**Add a migration** (example: archive duplicate menus)
1. Put safe-to-repeat logic in a service so it can be tested (`backend/src/services/menuMigration.service.ts:10`).
2. Add a small script that connects, runs it and disconnects (`backend/src/migrations/archiveDuplicatePublishedMenus.ts:15`), and an npm script for it (`backend/package.json:14`).
3. Run it by hand in each environment. Nothing runs migrations automatically or records which ones ran.

**Add a permission.** Update all of these: `backend/src/models/User.ts:22`, `backend/src/middlewares/requirePermission.middleware.ts:4`, `backend/src/controllers/adminUser.controller.ts:11`, `backend/src/controllers/auth.controller.ts:68`, `backend/seed/seedTestDb.ts:73` and `frontend/src/pages/admin/components/UserModals.tsx:10`.

**Change how dishes are scored.** Edit the weights (`backend/src/services/menuComputation.service.ts:205`) and keep them adding up to 1, because the solver assumes scores from 0 to 1 (`backend/src/services/menuBuilder.service.ts:172`).

**Add a rule type.** Change the `Rule` type and solver (`backend/src/services/menuBuilder.service.ts:12`, `:124`), the schema (`backend/src/models/Hostel.ts:26`), the Gemini schema and prompt (`backend/src/services/menuConstraintParser.service.ts:13`, `:39`) and the validator (`backend/src/services/menuConstraintValidator.service.ts:27`). Test through `buildMessMenu` with a hostel loaded from the database, because saved rules hold ObjectIds and the unit tests pass plain objects.

## 16. Key modules and functions

| Function | Where | What it does |
|---|---|---|
| `solveWeek` | `backend/src/services/menuBuilder.service.ts:124` | Builds and solves the model for meals and categories planned together; null if the rules clash |
| `solveMealAssignment` | `backend/src/services/menuBuilder.service.ts:210` | The same for a single category; only the unit tests use it |
| `planWeek` | `backend/src/services/menuBuilder.service.ts:247` | Plans the whole week, leaving out only the clashing rules |
| `buildMessMenu` | `backend/src/services/menuBuilder.service.ts:294` | Creates a full draft menu |
| `computeMenuRecommendations` | `backend/src/services/menuComputation.service.ts:26` | Scores dishes in one aggregation |
| `maybeAutoGenerateMenu` | `backend/src/services/menuAutoGenerate.service.ts:22` | Decides on and builds automatic drafts |
| `parseMenuConstraints` | `backend/src/services/menuConstraintParser.service.ts:72` | Asks Gemini for structured rules |
| `validateConstraints` | `backend/src/services/menuConstraintValidator.service.ts:27` | Checks each field of a rule and dry-runs its condition on sample days |
| `getCurrentMenu`, `getTodayMenu` | `backend/src/services/menuRetrieve.service.ts:5`, `:18` | Read the published menu |
| `publishMenu`, `parseMeals` | `backend/src/controllers/adminMenu.controller.ts:158`, `:223` | Publish safely; clean edited menus |
| `updateSettings`, `deleteHostel` | `backend/src/controllers/adminSettings.controller.ts:61`, `:185` | Save the meal plan safely; remove a tenant |
| `validateGrantedPermissions` | `backend/src/controllers/adminUser.controller.ts:49` | Stops admins granting what they lack |
| `verifyToken` | `backend/src/middlewares/verifyToken.middleware.ts:84` | Guards every signed-in route |
| `verifyRefreshToken` | `backend/src/utils/jwt.ts:59` | Checks and uses up a refresh token |
| `validateNewPassword` | `backend/src/services/password.service.ts:44` | The only password rules: 8 characters, not the default, not the current one |
| `hostelToday` | `backend/src/utils/hostelTime.ts:11` | Date and day index in India time |
| `request` in `useApi` | `frontend/src/hooks/useApi.ts:22` | Fetch, cache, refresh, error toasts |
| `checkSession` | `frontend/src/contexts/AuthContext.tsx:36` | Restores a session on load |

## 17. Glossary

| Term | Meaning |
|---|---|
| Mess | The hostel canteen |
| Hostel | One tenant |
| Domain | Up to 10 characters from the hostel name, used after `@` in usernames; not a web domain (`backend/src/controllers/auth.controller.ts:28`) |
| Meal plan | The meals a hostel serves, with their categories and off-days |
| Category | A part of a meal, such as Rice or Dessert, filled with one rotating dish a day |
| Fixed dish | Served every day; not chosen by the solver or voted on |
| Rotating dish | Voted on by students and scheduled by the solver |
| Slot | One day of one meal in a menu |
| Variant | "Standard" or "Low Repetition" version of a draft |
| Recommendation | A dish's stored score |
| Menu constraint, or rule | `ALLOW_IF`, `REQUIRE_IF` or `LIMIT` condition for the solver |
| Off-day | A weekday on which a meal is not served |
| Primary admin | The account that registered the hostel |
| Shared default password | The password new accounts get; must be changed at first sign-in |

## 18. Assumptions and open questions

1. **How many proxies sit in front of the backend in production?** The README names Vercel for the frontend and suggests Render for the backend (`README.md:129`), but no deployment file confirms it. The answer decides `TRUST_PROXY_HOPS` and whether in-memory limits are enough.
2. **Has the published-menu migration run everywhere?** Until it has, the unique index cannot be built where duplicates exist (`backend/src/services/menuMigration.service.ts:3`).
3. **Is the reviews and dashboard access for every admin intended?** The code has no permission check, and no comment says why.
4. **Should students be able to rate a dish that was not served?** The API checks the date and the dish, but not the menu (`backend/src/controllers/mealReview.controller.ts:73`).
5. **What does the "schema lock" comment refer to?** (`backend/src/models/User.ts:11`). The rule itself is not in the repo.
6. **Not checked:** the live Gemini call, a real deployment, performance with many students, and the interface in a browser.

## 19. Where to start

1. `backend/src/app.ts`: the whole API and its guards on one screen.
2. `backend/src/middlewares/verifyToken.middleware.ts`: who gets in,.
3. `backend/src/models/Hostel.ts` and `backend/src/models/Dish.ts`: the tenant settings and the delete hook behind most side effects.
4. `backend/src/services/menuBuilder.service.ts`: the hardest code in the repo.
5. `backend/src/controllers/adminMenu.controller.ts`: the best example of how to write a controller here.
6. `frontend/src/hooks/useApi.ts`: how every page talks to the API.
7. `backend/src/tests/integration/tenantIsolation.test.ts`: the pattern for tests that keep hostels apart.
