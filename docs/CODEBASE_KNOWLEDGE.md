# HostelHub: codebase knowledge

How the code works, for developers. Setup, tests and deployment are in the [README](../README.md).

HostelHub is shared by several hostels. Admins plan weekly mess (canteen) menus, manage student accounts and close maintenance issues. Students vote on dishes, rate meals and report issues.

**The only thing separating one hostel's data from another's is a `hostelId` filter written by hand in each query.** Take `hostelId` from `req.user`, never from the request, and add a case to `backend/src/tests/integration/tenantIsolation.test.ts` for every new route.

## Architecture

```mermaid
flowchart LR
  pages["Pages and route guards<br/>routes/router.tsx"]
  useapi["API client and cache<br/>hooks/useApi.ts"]
  app["Express app<br/>backend/src/app.ts"]
  guards["Token, role and permission checks<br/>middlewares/"]
  ctl["Controllers<br/>controllers/"]
  score["Dish scoring<br/>menuComputation.service.ts"]
  solver["Menu builder and solver<br/>menuBuilder.service.ts<br/>menuSolver.service.ts"]
  auto["Automatic menu<br/>menuAutoGenerate.service.ts"]
  parser["Rule parser<br/>menuConstraintParser.service.ts"]
  gemini["Google Gemini API"]
  db[("MongoDB replica set<br/>models/")]

  pages --> useapi --> app --> guards --> ctl --> db
  ctl -->|"admin clicks Generate"| score --> solver --> db
  ctl -->|"student saves votes, not awaited"| auto --> score
  ctl -->|"Preview Rules"| parser --> gemini
```

- The backend is one process. Controllers use the Mongoose models directly; `services/` holds the menu engine and the password rules.
- `server.ts` connects to MongoDB and listens. `app.ts` only builds the Express app, so tests can import it without a port.
- Express 5 forwards rejected promises to `errorHandler.ts`, so controllers need no try/catch.
- Rate limits and the "menu build already running" guard live in process memory, so they don't work across several server instances.
- Registration, publishing a menu and deleting a hostel use transactions, which need a MongoDB replica set.

## Users and access

| Who | How the account is made | Access |
|---|---|---|
| Primary admin | Public hostel registration | Everything |
| Other admins | Created by an admin | Their `permissions`: `MANAGE_USERS`, `MANAGE_MENU`, `MANAGE_ISSUES`, `MANAGE_SETTINGS` |
| Student | Created by an admin, one at a time or in bulk | Vote, suggest dishes, rate meals, raise issues, see stats |

An admin can only grant permissions they hold, and only the primary admin can edit other admins.

## Main flows

### Generate and publish a menu

1. `POST /api/admin/menu/generate` deletes the hostel's drafts, including hand-edited ones.
2. `computeMenuRecommendations` scores every `ACTIVE`, `ROTATING` dish: 40% votes, 20% rating, 20% health, 20% cost. A student counts once per dish, older ratings count less, and a dish with no reviews gets 3 out of 5.
3. `buildMessMenu` runs twice, for the "Standard" and "Low Repetition" drafts. It skips switched-off meals and categories, puts `FIXED` dishes on every day, and marks off-days `CLOSED`.
4. `planWeek` picks one rotating dish per category and open day with an integer-programming solver. Dishes served in the last 60 days lose points, three times as many in "Low Repetition". Slots that share a rule are solved together, the rest one by one. A dish comes back within the week only when a category has fewer dishes than open days, or a rule needs it, and then not two days running if it can be helped.
5. Rules apply across the whole week. `ALLOW_IF` removes dishes from days, `LIMIT` caps servings per week or window of days (0 means never), and `REQUIRE_IF` asks for at least one matching dish that day.
6. If the rules clash, the earlier one wins. Each rule left out is named in `solverFailures`, which the menu page shows.
7. Moving a dish between days saves at once. Only drafts can be edited, and only with active dishes of the hostel.
8. Publishing archives the live menu and the other drafts in one transaction, then clears the students' requests for a new menu. A unique index allows one published menu per hostel.

Admins write rules in plain English. Gemini turns them into the three rule types, `validateConstraints` checks them, and the admin sees a preview before saving. The preview sends Google the rule text and the list of active dishes, but no student data. If Gemini is busy, the request is tried three times, then three times with a second model, before the admin is told to try again.

### Vote, and automatic menus

Each save replaces the student's single vote record. When at least half of the **active students** ask for a new menu, `maybeAutoGenerateMenu` builds a "Standard" menu in the background and publishes it with `publishDraft`, the same way an admin does, so other drafts are archived. If that fails, or the new menu has no dishes, the current menu stays live.

### Sign in and stay signed in

1. Login returns a 15-minute access token and a 30-day refresh token. Only the refresh token's hash is stored, and it works once.
2. `verifyToken` accepts only access tokens, and reads the user on each request, so a deactivated user is locked out at once.
3. On a 401, `useApi` refreshes once and retries. **A 401 always means "session expired"**, so a wrong current password must answer 400.
4. Only a real refusal signs the user out. If the server can't be reached, the session is kept.
5. Anyone on a password that an admin set must replace it first (`mustChangePassword`). The first-login screen and the profile form share `changeOwnPassword` and `restartSessions` in `password.service.ts`. A change signs out all other devices.
6. An admin can reset a forgotten password, and sees the temporary one once. Only the primary admin can reset other admins. A locked-out primary admin is reset with `npm run reset-admin-password` (see the README).
7. Login is limited to 5 failures per username and 300 per network in 15 minutes. Successful logins and renewals don't count, because a whole hostel can share one network.

### Create student accounts

Usernames are `<room>.<n>@<domain>` in lower case, where `n` is one more than the highest in use. Other admins get `secadmin<n>@<domain>`. Rows of a bulk import that can't be used are skipped and listed with a reason. Accounts without a password get the hostel default; if none is set, the import is refused.

## Data model

```mermaid
erDiagram
  Hostel ||--o{ User : has
  Hostel ||--o{ Dish : has
  Hostel ||--o{ MessMenu : has
  Hostel ||--o{ Issue : has
  Hostel ||--o{ ActivityLog : has
  User ||--o| StudentVote : casts
  User ||--o{ MealReview : writes
  User ||--o{ Issue : raises
  User ||--o{ RefreshToken : holds
  Dish ||--o{ MealReview : receives
  Dish ||--o| MenuRecommendation : "scored in"
  Dish }o--o{ MessMenu : "served in"
  Dish }o--o{ StudentVote : "voted for"
```

- `Hostel` holds the settings: meal plan, issue categories, menu rules, default password and closure remark.
- `Dish.mealType` and `Dish.category` are plain text that must match the names in the meal plan. If only one side is renamed, the dish is no longer scheduled.
- `MealReview` is unique per student, dish and day. `servedOn` is midnight UTC of the date in India.
- `MenuRecommendation` holds the scores and is rebuilt for every menu.
- Menu slots, the solver and `dayIndex` count days from 0 = Monday. `mealPlan[].offDays` counts from 0 = Sunday.

## API routes

Every path starts with `/api`. Admin routes need the permission shown.

| Routes | Access |
|---|---|
| `/auth`: `POST /admin/register`, `/login`, `/refresh`, `/logout` | Public, the first three rate limited |
| `/auth/change-password`, `GET /users/me` | Any user, even with a password change pending |
| `PUT /users/profile` | Any user |
| `/issues`: `POST /`, `GET /my-issues`, `/categories` | Any user |
| `/issues`: `GET /admin/all`, `/admin/export.pdf`, `PATCH /:id/status`, `DELETE /:id` | `MANAGE_ISSUES` |
| `POST /dishes`, `POST /reviews/submit`, `GET /reviews/dish/:id` | Any user |
| `/student`: `GET /menu/current`, `GET` and `POST /votes`, `GET /stats` | Students |
| `/admin/menu`: `GET /voting/stats`, `/preview`, `/history`, `POST /generate`, `/publish`, `PUT /update`, `DELETE /:id` | `MANAGE_MENU` |
| `/admin/dishes`: `GET`, `POST`, `PUT /:id`, `DELETE /:id`, `POST /:id/approve`, `/:id/reject`, `PATCH /:id/toggle-status` | `MANAGE_MENU` |
| `/admin/users`: `GET`, `POST`, `POST /bulk`, `PUT /:id`, `DELETE /:id`, `PATCH /:id/deactivate`, `/:id/reactivate`, `POST /:id/reset-password` | `MANAGE_USERS` |
| `/admin/settings`: `GET`, `PUT`, `POST /menu-constraints/preview`, `/confirm` | `MANAGE_SETTINGS` |
| `DELETE /admin/settings/hostel` | Primary admin, with their password |
| `GET /admin/settings/options`, `/admin/reviews`, `/admin/reviews/stats`, `/admin/dashboard` | Any admin |

## Before you change code

- **Delete dishes only with `Dish.findOneAndDelete()`.** Its hook also cleans votes, reviews, scores, menus and rules. `deleteOne` and `deleteMany` skip it.
- **Saving settings must never delete data.** Removing a meal category moves its dishes or deactivates them.
- **"Today" is India time** (`hostelToday` in both packages). In UTC it is still yesterday there until 5:30 AM.
- **The four meal names are fixed** in `MealReview.ts`, `Hostel.ts`, `mealReview.controller.ts`, the rule parser and validator, and `RatingTrendModal.tsx`.
- **The primary admin is recognised in two ways**: the `isPrimaryAdmin` flag, and the username `admin@<domain>` when listing, deactivating or deleting.
- **A new permission** must be added in `User.ts`, `requirePermission.middleware.ts`, `userAccount.service.ts`, `auth.controller.ts`, `seedTestDb.ts` and `UserModals.tsx`.
- **A new setting** must be added to both the read and the write in `adminSettings.controller.ts`, which pick fields by name.
- **Test menu rules through `buildMessMenu`** with a saved hostel. Saved rules hold ObjectIds, while plain test objects don't.
- **Set `JWT_SECRET`.** The server starts without it, but nobody can sign in.
- **`Select` is not a native select.** Don't mark it `required`, or the browser blocks the form without a message.
- **`useApi` caches GET responses for 5 minutes** and clears them on any write. It replaces the server's message for 403, 404 and 500, and throws errors without showing them, so each caller must tell the user.
- **Check frontend types with `npm run build`.** `npx tsc --noEmit` checks nothing there, because `tsconfig.json` lists no files.

## Known gaps

- An access token works for up to 15 minutes after logout or a password change.
- The hostel's default password is stored in plain text, and usernames can be guessed. Anyone who knows it can take over accounts that haven't signed in yet.
- Anyone can register a hostel, and tokens are kept in `localStorage`.
- Any admin with `MANAGE_USERS` can deactivate or delete other admins, except the primary one.
- Refreshing the session of a deactivated user answers 500 instead of 401.
- If Gemini returns a rule condition that can't be read, the preview names that rule and asks the admin to preview again.
- Switched-off meals and categories still show on the voting page.
- Hostels whose names share the first 10 characters can't both register.
