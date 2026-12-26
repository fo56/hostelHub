# HostelHub — Codebase Knowledge Document

> **Purpose**: This document is a self-contained brain dump of the HostelHub codebase. Another developer or LLM reading this should be able to implement new features, fix bugs, and refactor safely without guessing.
>
> **Generated**: 2026-09-23 | **Last checked against the code**: 2026-12-26 | **Repo**: `github.com/fo56/hostelHub`

---

## Table of Contents

1. [High-Level Overview](#1-high-level-overview)
2. [System Architecture](#2-system-architecture)
3. [Data Model & Database Schema](#3-data-model--database-schema)
4. [Authentication & Security](#4-authentication--security)
5. [Feature-by-Feature Analysis](#5-feature-by-feature-analysis)
6. [Cross-Cutting Concerns](#6-cross-cutting-concerns)
7. [Frontend Architecture](#7-frontend-architecture)
8. [Nuances, Subtleties & Gotchas](#8-nuances-subtleties--gotchas)
9. [Technical Reference & Glossary](#9-technical-reference--glossary)
10. [API Reference](#10-api-reference)
11. [Testing & CI](#11-testing--ci)
12. [Configuration & Deployment](#12-configuration--deployment)
13. [Known Gaps](#13-known-gaps)

---

## 1. High-Level Overview

### What It Is

HostelHub is a **multi-tenant hostel management platform** designed for student housing institutions. It digitizes three core operational pillars:

1. **Mess Menu Management** — Algorithmic weekly menu generation using a Mixed-Integer Linear Programming (MILP) solver that weighs student votes, health scores, cost efficiency, and admin-defined constraints.
2. **Facility Issue Tracking** — Students report maintenance issues; admins resolve and track them.
3. **Student Engagement** — Democratic dish voting, meal reviews, dish suggestions, and transparency stats.

### Target Users

| Role | Description |
|------|-------------|
| **Admin (Primary)** | Created during hostel registration. Has all permissions. Cannot be deactivated/deleted. |
| **Admin (Secondary)** | Created by primary admin with selective permissions (`MANAGE_USERS`, `MANAGE_MENU`, `MANAGE_ISSUES`, `MANAGE_SETTINGS`). |
| **Student** | Assigned to a hostel by admin. Can vote on dishes, submit issues, suggest dishes, review meals. |

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS v4, React Router v7, Lucide React, Recharts, React Hot Toast |
| Backend | Node.js, Express 5, TypeScript, Mongoose 9 |
| Database | MongoDB (single DB, multi-tenant via `hostelId` field on every document) |
| Algorithms | `javascript-lp-solver` (MILP), `json-logic-js` (constraint evaluation) |
| AI | Google Gemini 3.6 Flash (natural-language menu constraint parsing) |
| PDF | PDFKit (issue report export) |
| Auth | JWT (access + refresh tokens), bcrypt (password hashing) |
| CI/CD | GitHub Actions (type-check, test and build for both packages, plus a backend end-to-end run) |

### Directory Structure

```
hostelHub/
├── backend/
│   ├── src/
│   │   ├── app.ts            # Express app: middleware and route registration
│   │   ├── server.ts         # Entry point: connects to MongoDB and starts listening
│   │   ├── config/           # db.ts (MongoDB connection)
│   │   ├── controllers/      # 14 controller files
│   │   ├── middlewares/      # verifyToken, requireRole, requirePermission, rateLimit, errorHandler
│   │   ├── migrations/       # archiveDuplicatePublishedMenus.ts (one-off)
│   │   ├── models/           # 10 Mongoose models
│   │   ├── routes/           # 12 route files
│   │   ├── services/         # 7 menu services and password.service
│   │   ├── tests/            # Unit tests, and integration/ tests against an in-memory MongoDB
│   │   ├── types/            # express.d.ts, javascript-lp-solver.d.ts
│   │   └── utils/            # jwt.ts, logger.ts, hostelTime.ts
│   ├── seed/                 # seedTestDb.ts and its fixture (`npm run seed`)
│   ├── e2e-test.ts           # End-to-end API script run by CI
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/       # AppLayout, AppTopbar, DishCells, ErrorBoundary, ForcePasswordChange, ProfileModal, ThemeToggle
│   │   │   └── ui/           # 15 reusable UI components (button, modal, select, table, ...)
│   │   ├── contexts/         # AuthContext, ThemeContext
│   │   ├── hooks/            # useApi, useAuth, useSort
│   │   ├── lib/              # apiCache, authErrors, constants, hostelTime, logger, types, utils
│   │   ├── pages/
│   │   │   ├── admin/        # Dashboard, Dishes, Issues, MessMenu, Register, Settings, Users
│   │   │   │   └── components/  # DishModals, MenuHistoryModal, MenuSlotsTable, RatingTrendModal, UserModals
│   │   │   └── student/      # Dashboard, Issues, Stats, Voting
│   │   ├── routes/           # router.tsx
│   │   └── services/         # auth.service.ts
│   └── package.json
├── codebase-analysis-docs/   # This document and its diagrams
└── .github/workflows/ci.yml
```

`docs/`, `.agents/`, `archive/`, `backend/seed.ts` and `backend/src/scripts/` are in `.gitignore`, so they may exist on a developer's machine but are not in the repository.

---

## 2. System Architecture

### Architecture Pattern

**Layered Monolith** with clear separation:

```
Routes → Middleware → Controllers → Services → Models → MongoDB
```

- **Routes**: Define HTTP endpoints, apply middleware stacks (auth, role, permission).
- **Middleware**: Cross-cutting guards (`verifyToken` → `requireRole` → `requirePermission`).
- **Controllers**: Request/response handling, input validation, orchestration.
- **Services**: Pure business logic (menu computation, MILP solving, constraint parsing). Only the `services/` directory contains algorithmic logic.
- **Models**: Mongoose schemas with hooks (notably, `Dish` has a `findOneAndDelete` post-hook that cleans up 5 related collections).

### Multi-Tenancy Model

Every document carries a `hostelId` field, except `RefreshToken`, which belongs to a user. Data isolation is enforced at the **application layer** — queries filter by `hostelId` extracted from the JWT token. There are **no database-level tenant isolation mechanisms** (no separate databases or schemas per hostel).

```
┌─────────────────────────────────────────────────┐
│                  MongoDB (Single DB)             │
│ ┌────────┬────────┬────────┬────────┬─────────┐ │
│ │ Hostel │ User   │ Dish   │ Menu   │ Vote    │ │
│ │        │ +hId   │ +hId   │ +hId   │ +hId    │ │
│ ├────────┼────────┼────────┼────────┼─────────┤ │
│ │ Issue  │MealRev │MenuRec │ActLog  │RefToken │ │
│ │ +hId   │ +hId   │ +hId   │ +hId   │ (userId)│ │
│ └────────┴────────┴────────┴────────┴─────────┘ │
└─────────────────────────────────────────────────┘
```

### Data Flow: Menu Generation Pipeline

This is the most complex flow in the system:

```mermaid
sequenceDiagram
    participant Admin
    participant API as adminMenu.controller
    participant Compute as menuComputation.service
    participant Builder as menuBuilder.service
    participant Solver as javascript-lp-solver
    participant DB as MongoDB

    Admin->>API: POST /api/admin/menu/generate
    API->>DB: Delete existing DRAFTs
    API->>Compute: computeMenuRecommendations(hostelId)
    Compute->>DB: Aggregation pipeline (Dish + StudentVote + MealReview)
    Note over Compute: Scores: 40% votes, 20% reviews, 20% health, 20% cost
    Compute->>DB: Clear & insert MenuRecommendation docs
    API->>Builder: buildMessMenu(hostelId, 'Standard')
    Builder->>DB: Fetch Hostel.mealPlan, past 60 days of menus
    Builder->>DB: Fetch MenuRecommendation per meal/category
    loop For each mealPlan × category
        Builder->>Solver: solveMealAssignment(candidates, rules, history)
        Note over Solver: MILP: maximize score, 1 dish/day/slot, LIMIT/ALLOW_IF/REQUIRE_IF constraints
        Solver-->>Builder: Map<day, dishId>
    end
    Builder->>DB: Create MessMenu (status: DRAFT)
    API->>Builder: buildMessMenu(hostelId, 'Low Repetition')
    Builder-->>API: Two draft menus created
    API-->>Admin: { menuIds: [...] }
```

### Data Flow: Authentication

```mermaid
sequenceDiagram
    participant Client
    participant API as Backend
    participant DB as MongoDB

    Client->>API: POST /api/auth/login {username, password}
    API->>DB: User.findOne({username})
    API->>API: bcrypt.compare(password, passwordHash)
    API->>API: generateAccessToken (JWT, 15min TTL)
    API->>DB: generateRefreshToken (JWT, 30d TTL, SHA-256 hashed in DB)
    API-->>Client: {accessToken, refreshToken, user}

    Note over Client: Stores tokens in localStorage

    Client->>API: GET /api/users/me (Authorization: Bearer <accessToken>)
    API->>API: verifyToken middleware (jwt.verify)
    API-->>Client: User data

    Note over Client: When 401 received:
    Client->>API: POST /api/auth/refresh {refreshToken}
    API->>API: jwt.verify(token) + SHA-256 hash → lookup in DB
    API->>DB: findOneAndDelete (one-time use rotation!)
    API->>DB: Create new RefreshToken
    API-->>Client: {newAccessToken, newRefreshToken}
```

---

## 3. Data Model & Database Schema

### Entity Relationship Diagram

```mermaid
erDiagram
    HOSTEL {
        ObjectId _id PK
        String name
        String domain UK
        String defaultPassword
        String defaultResolverNote
        Array mealPlan
        Array issueCategories
        Array menuConstraints
        String menuConstraintsText
    }

    USER {
        ObjectId _id PK
        ObjectId hostelId FK
        String username UK
        String email
        String name
        String passwordHash
        Date passwordChangedAt
        Boolean mustChangePassword
        String role "ADMIN | STUDENT"
        Boolean isPrimaryAdmin
        Array permissions
        String roomNo
        Boolean isActive
    }

    DISH {
        ObjectId _id PK
        ObjectId hostelId FK
        String name
        String mealType
        String category
        Number priceScore "1-5"
        Number healthScore "1-5"
        String itemClass "FIXED | ROTATING"
        Array tags
        String status "UNDER_REVIEW | ACTIVE | INACTIVE"
        ObjectId suggestedBy FK
        ObjectId approvedBy FK
        String rejectionReason
    }

    MESSMENU {
        ObjectId _id PK
        ObjectId hostelId FK
        String status "DRAFT | PUBLISHED | ARCHIVED"
        String variantLabel
        Date effectiveFrom
        Date effectiveTo
        Array meals
        String publishMethod "AUTO | MANUAL"
        Array solverFailures
        Date generatedAt
        Date publishedAt
    }

    STUDENTVOTE {
        ObjectId _id PK
        ObjectId hostelId FK
        ObjectId userId FK UK
        Array votes
        Boolean wantsNewMenu
    }

    MEALREVIEW {
        ObjectId _id PK
        ObjectId hostelId FK
        ObjectId studentId FK
        ObjectId dishId FK
        String mealType
        Date servedOn
        Number rating "1-5"
        String comment
    }

    MENURECOMMENDATION {
        ObjectId _id PK
        ObjectId hostelId FK
        String mealName
        String categoryName
        ObjectId dishId FK
        Number voteScore
        Number healthScore
        Number costEfficiency
        Number finalScore
    }

    ISSUE {
        ObjectId _id PK
        ObjectId hostelId FK
        ObjectId raisedBy FK
        String raisedByName
        String roomNo
        String category
        String priority "LOW | MEDIUM | HIGH | URGENT"
        String status "OPEN | CLOSED"
        String description
        String resolverNote
    }

    ACTIVITYLOG {
        ObjectId _id PK
        ObjectId hostelId FK
        ObjectId userId FK
        String action
    }

    REFRESHTOKEN {
        ObjectId _id PK
        ObjectId userId FK
        String token "SHA-256 hash"
        Date expiresAt
        Date createdAt "TTL: 30 days auto-expire"
    }

    HOSTEL ||--o{ USER : "has"
    HOSTEL ||--o{ DISH : "has"
    HOSTEL ||--o{ MESSMENU : "has"
    HOSTEL ||--o{ ISSUE : "has"
    USER ||--o| STUDENTVOTE : "has one"
    USER ||--o{ MEALREVIEW : "writes"
    USER ||--o{ ISSUE : "raises"
    DISH ||--o{ MENURECOMMENDATION : "scored in"
    DISH ||--o{ MEALREVIEW : "reviewed"
```

### Key Schema Details

#### Hostel — The Tenant Root (`backend/src/models/Hostel.ts`)
- **`mealPlan`**: Array of meal definitions. Each meal has `mealName`, `isActive`, `offDays` (0-6 day indices), and `categories` (each with `categoryName` and `isActive`).
- **`menuConstraints`**: Structured constraint rules (ALLOW_IF / REQUIRE_IF / LIMIT) stored as objects with `condition` (JsonLogic expression), `appliesTo`, and `sourcePhrase`.
- **`menuConstraintsText`**: The raw natural-language text entered by admin (used for re-parsing).
- **`issueCategories`**: Configurable issue categories per hostel.
- **`defaultPassword`**: Password given to new accounts when the admin doesn't type one. Creating users without a password is refused while it is empty.
- **`domain`**: Auto-generated from hostel name, used for username suffixes (e.g., `admin@home`).

#### Dish — The Core Content Entity (`backend/src/models/Dish.ts`)
- **`itemClass`**: `FIXED` (appears every day) vs `ROTATING` (assigned by solver).
- **`status`**: `UNDER_REVIEW` → `ACTIVE` (approved) or `INACTIVE` (rejected/deactivated).
- **Cascade delete hook**: `findOneAndDelete` post-hook cleans up StudentVote, MealReview, MenuRecommendation, MessMenu slots, and Hostel menuConstraints referencing the deleted dish. **Critical**: This means you must use `findOneAndDelete()` not `deleteOne()` to trigger cleanup.

#### MessMenu — The Weekly Schedule (`backend/src/models/MessMenu.ts`)
- **`meals`**: Array of `{ mealName, slots: DaySlot[7] }`. Each slot has `status` (SCHEDULED/CLOSED), `fixedItems` (Dish refs), `rotatingItems` (array of `{category, item: Dish ref}`).
- **`variantLabel`**: Identifies the generation strategy (e.g., "Standard", "Low Repetition").
- **Lifecycle**: DRAFT → PUBLISHED → ARCHIVED. A partial unique index allows only one PUBLISHED menu per hostel, and publishing runs in a transaction. Only drafts can be edited or published, and the published menu can't be deleted.

#### StudentVote — One Record Per Student (`backend/src/models/StudentVote.ts`)
- **`userId` is unique**: Each student gets exactly one vote document (upserted on save).
- **`votes`**: Array of `{ mealName, categoryName, dishes: ObjectId[] }` — students pick multiple preferred dishes per meal/category combination.
- **`wantsNewMenu`**: Boolean flag. When at least 50% of the hostel's active students have set it, a new draft is generated.

#### MealReview (`backend/src/models/MealReview.ts`)
- **Unique constraint**: `(hostelId, studentId, dishId, servedOn)` — one review per dish per student per day. `servedOn` is stored as midnight UTC of the hostel's calendar day, so the time of day can't be used to review twice.
- Reviews use **time-weighted averaging** in the computation pipeline: recent reviews have more weight.

---

## 4. Authentication & Security

### JWT Architecture

| Token | TTL | Storage (Client) | Storage (Server) |
|-------|-----|-------------------|-------------------|
| Access Token | 15 minutes | `localStorage` | Not stored (stateless JWT) |
| Refresh Token | 30 days | `localStorage` | SHA-256 hash in `RefreshToken` collection |

**File**: `backend/src/utils/jwt.ts`

#### Key Security Properties
1. **Refresh Token Rotation**: Each refresh token is single-use. `verifyRefreshToken()` uses `findOneAndDelete` — the token is consumed on verification, and a new one is issued.
2. **Hash-before-store**: Refresh tokens are SHA-256 hashed before database storage. The raw JWT is returned to the client.
3. **TTL auto-cleanup**: `RefreshToken.createdAt` has a MongoDB `expires: 2592000` (30 days) — documents auto-delete after expiry.
4. **Password hashing**: bcrypt with salt rounds = 10.
5. **Forced first password change**: Accounts created by an admin have `mustChangePassword: true`. Until the user picks a new password, `verifyToken` answers 403 with code `PASSWORD_CHANGE_REQUIRED` on everything except `/api/users/me` and `/api/auth/change-password`. Signing in with a shared default password sets the flag too.
6. **Changing a password** needs the current password, can't reuse the shared default, and revokes all of the user's refresh tokens. The rules are in `services/password.service.ts`.
7. **Rate limits** (`middlewares/rateLimit.middleware.ts`, per server process, in memory): 5 failed logins per username and 100 login attempts per IP in 15 minutes, 300 refreshes per IP in 15 minutes, 5 registrations per IP per hour. The IP comes from `X-Forwarded-For`, and `TRUST_PROXY_HOPS` (default 1) says how many proxies to trust.

### Middleware Chain

```
verifyToken → requireRole → requirePermission
```

| Middleware | File | Purpose |
|-----------|------|---------|
| `verifyToken` | `middlewares/verifyToken.middleware.ts` | Verifies the JWT, sets `req.user` with `{_id, role, hostelId, mustChangePassword}`, and checks in the database that the account still exists and is active |
| `requireRole` | `middlewares/requireRole.middleware.ts` | Checks `req.user.role` against allowed roles |
| `requirePermission` | `middlewares/requirePermission.middleware.ts` | Fetches full User doc from DB, checks `isPrimaryAdmin` (bypass) or `permissions` array |

### Permission Model

```
Permissions: MANAGE_USERS | MANAGE_MENU | MANAGE_ISSUES | MANAGE_SETTINGS
```

- **Primary admin** (`isPrimaryAdmin: true`) bypasses all permission checks.
- **Secondary admins** must have the exact permission string in their `permissions` array.
- An admin can only grant permissions they hold. Only the primary admin can edit other admins or change permissions, and nobody can change their own.
- **Students** never have permissions — they're filtered at the `requireRole('ADMIN')` layer.

### Security Headers
- `helmet()` middleware enabled globally.
- CORS restricted to `FRONTEND_URL` + localhost variants.
- Request body limited to 10MB (`express.json({ limit: '10mb' })`).

---

## 5. Feature-by-Feature Analysis

### 5.1 — Menu Optimization Engine

**Business Purpose**: Automates weekly mess menu generation to optimize student satisfaction, nutritional balance, and cost efficiency while respecting dietary constraints.

#### How It Works (Technical)

**Step 1: Scoring** (`backend/src/services/menuComputation.service.ts`)

A single MongoDB aggregation pipeline runs across the entire `Dish` collection for a hostel:

1. **Vote counting**: Joins with `StudentVote`, flattens nested dish arrays, counts per-dish occurrences.
2. **Review scoring**: Joins with `MealReview`, computes a **time-decayed weighted average** (weight = 1 / (daysSince + 1)). Default rating = 3/5 if no reviews.
3. **Score normalization**:
   - `voteScore` = dish votes / max votes across all dishes (0–1)
   - `reviewScore` = avgRating / 5 (0–1)
   - `costEfficiency` = 1 - (priceScore / 5) (cheaper = better)
   - `healthEfficiency` = healthScore / 5 (0–1)
4. **Final score**: `0.4 * voteScore + 0.2 * reviewScore + 0.2 * healthEfficiency + 0.2 * costEfficiency`

Results are bulk-written to `MenuRecommendation`.

**Step 2: MILP Solving** (`backend/src/services/menuBuilder.service.ts`)

For each meal × category slot:

1. Fetches ranked candidates from `MenuRecommendation`.
2. Builds a MILP model where:
   - **Variables**: Binary `dish_{dishId}_{day}` (assign dish X to day Y)
   - **Objective**: Maximize total score (scaled to 0–200 range)
   - **Hard constraints**:
     - Exactly 1 dish per day per slot (`equal: 1`)
     - LIMIT rules (e.g., "max 2 rice dishes per week", sliding window support). Each meal × category slot is solved on its own, so the limit applies per slot, not to the whole week's menu
     - REQUIRE_IF rules (at least 1 dish from group must appear on qualifying days)
   - **Soft constraints**:
     - ALLOW_IF (filtered before model construction — non-qualifying candidates excluded)
     - Cross-week repetition penalty: `50 / (daysSinceLastServed + 1)`, tripled for "Low Repetition" variant
     - Default variety limit: prevents same dish appearing every day
   - **Slack variables**: `slack_{day}` with extreme negative score (-100,000) prevents infeasibility if ALLOW_IF eliminates all candidates for a day.
3. Falls back to naive score-sorted assignment if solver returns infeasible. The fallback ignores every rule.
4. Records `solverFailures` on the menu document.

**Step 3: Constraint Authoring** (`backend/src/services/menuConstraintParser.service.ts`)

Admins write constraints in natural language. The system uses **Google Gemini 3.6 Flash** with structured JSON output to parse them into `{action, appliesTo, condition, max?, windowSize?, sourcePhrase}` objects.

- The condition field is a **JsonLogic** expression.
- A **validator** (`menuConstraintValidator.service.ts`) dry-runs each rule against synthetic test contexts before persisting.
- Constraints are stored on the `Hostel` document and used during menu generation.

**Interaction Points**:
- Dish deletion cascades remove related `MenuRecommendation` entries and menu slot references.
- Student votes directly influence `voteScore` in the computation pipeline.
- Meal reviews affect `reviewScore` with time decay.
- Removing a category in the admin settings moves its dishes to another category or deactivates them. Dishes are not deleted.

#### Entry Points

| Route | Controller | Purpose |
|-------|-----------|---------|
| `POST /api/admin/menu/generate` | `adminMenu.controller.generateFinalMenu` | Triggers full compute + build pipeline, generates 2 variants |
| `GET /api/admin/menu/preview` | `adminMenu.controller.getMenuPreview` | Returns draft menus (or latest if no drafts) |
| `POST /api/admin/menu/publish` | `adminMenu.controller.publishMenu` | Promotes one draft to PUBLISHED, archives others, resets `wantsNewMenu` flags |
| `PUT /api/admin/menu/update` | `adminMenu.controller.updateMenu` | Saves edits to a draft |
| `GET /api/admin/menu/voting/stats` | `adminMenu.controller.getVotingStats` | Live voter counts |
| `GET /api/admin/menu/history` | `adminMenu.controller.getMenuHistory` | Past PUBLISHED/ARCHIVED menus |
| `DELETE /api/admin/menu/:menuId` | `adminMenu.controller.deleteMenu` | Delete a menu that is not published |

---

### 5.2 — Student Voting System

**Business Purpose**: Democratic dish preference collection that directly feeds the menu optimization algorithm.

#### How It Works

- **Data model**: Each student has exactly one `StudentVote` document (upserted).
- **Vote structure**: Organized by `mealName × categoryName`, each containing an array of preferred `dishId`s.
- **Vote dashboard** (`GET /api/student/votes`): Returns the hostel's `mealPlan` structure, all available `ACTIVE ROTATING` dishes, inactive dishes, and the student's existing votes. Votes for dishes that are no longer active and rotating are left out, because the page sends its votes back on save and the server refuses such dishes.
- **Save** (`POST /api/student/votes`): Validates all dish IDs exist, are ACTIVE, ROTATING, and belong to the student's hostel. Upserts the vote record.
- **Auto-generation trigger**: After saving, `menuAutoGenerate.service.ts` checks whether at least 50% of the hostel's active students have `wantsNewMenu: true`. If so, it clears those flags and builds a new draft (`publishMethod: 'AUTO'`) in the background, one build per hostel at a time.

#### Entry Points

| Route | Controller | Purpose |
|-------|-----------|---------|
| `GET /api/student/votes` | `studentVote.controller.getStudentVotes` | Dashboard: dishes, votes, meal plan |
| `POST /api/student/votes` | `studentVote.controller.saveStudentVotes` | Save/update preferences |

---

### 5.3 — Dish Management

**Business Purpose**: Centralized dish catalog with approval workflow. Students can suggest; admins curate.

#### Workflows

**Admin-created dish** (`POST /api/admin/dishes` via `dish.controller.createAdminDish`):
- Automatically set to `ACTIVE` status.
- Duplicate name check (case-insensitive regex).
- Defaults: `priceScore` and `healthScore` default to 3 if invalid.

**Student-suggested dish** (`POST /api/dishes` via `dish.controller.suggestDish`):
- Created with `UNDER_REVIEW` status.
- No scores assigned yet (admin sets them on approval).

**Admin approval** (`POST /api/admin/dishes/:id/approve` via `adminDish.controller.approveDish`):
- Changes status to `ACTIVE`, sets `priceScore` and `healthScore`.

**Admin rejection** (`POST /api/admin/dishes/:id/reject` via `adminDish.controller.rejectDish`):
- Changes status to `INACTIVE`, stores `rejectionReason`.

**Dish deletion** (`DELETE /api/admin/dishes/:id` via `adminDish.controller.deleteDish`):
- Uses `findOneAndDelete` which triggers the **cascade delete hook** on the Dish model.
- Cleans up: `StudentVote` (removes dish from vote arrays), `MealReview` (deletes all reviews), `MenuRecommendation` (deletes all), `MessMenu` (removes from fixed and rotating slots), `Hostel.menuConstraints` (removes constraint rules referencing the dish).

#### Entry Points

| Route | Controller | Purpose |
|-------|-----------|---------|
| `POST /api/admin/dishes` | `dish.controller.createAdminDish` | Create an active dish |
| `POST /api/dishes` | `dish.controller.suggestDish` | Suggest a dish for review |
| `GET /api/admin/dishes?status=` | `adminDish.controller.fetchDishes` | List dishes with optional status filter |
| `POST /api/admin/dishes/:id/approve` | `adminDish.controller.approveDish` | Approve + set scores |
| `POST /api/admin/dishes/:id/reject` | `adminDish.controller.rejectDish` | Reject with reason |
| `PUT /api/admin/dishes/:id` | `adminDish.controller.updateDish` | Edit dish details |
| `PATCH /api/admin/dishes/:id/toggle-status` | `adminDish.controller.toggleDishStatus` | Toggle ACTIVE/INACTIVE |
| `DELETE /api/admin/dishes/:id` | `adminDish.controller.deleteDish` | Delete + cascade |

---

### 5.4 — Issue / Maintenance Tracking

**Business Purpose**: Students report facility issues (electrical, plumbing, etc.). Admins track and resolve them.

#### Workflow

1. Student creates issue → validates category against hostel's active `issueCategories`. The student must have a name in their profile first (checked by the page).
2. Issue created with `OPEN` status.
3. Admin views all issues, updates status to `CLOSED` (or back to `OPEN`), optionally adds `resolverNote`.
4. Admins can export all issues as PDF (`GET /api/issues/admin/export.pdf`). The page sends its filters, but the server ignores them.
5. Students can view only their own issues.
6. Issue categories are configurable per hostel via admin settings.

#### Entry Points

| Route | Controller | Purpose |
|-------|-----------|---------|
| `POST /api/issues` | `issue.controller.createIssue` | Student creates issue |
| `GET /api/issues/my-issues` | `issue.controller.getMyIssues` | Student's own issues |
| `GET /api/issues/categories` | `issue.controller.getIssueCategories` | Active categories for the hostel |
| `GET /api/issues/admin/all` | `issue.controller.getAllIssues` | Admin: all hostel issues |
| `GET /api/issues/admin/export.pdf` | `issue.controller.exportIssuesPdf` | PDF export |
| `PATCH /api/issues/:issueId/status` | `issue.controller.updateIssueStatus` | Admin: resolve/close |
| `DELETE /api/issues/:issueId` | `issue.controller.deleteIssue` | Admin: delete |

---

### 5.5 — Meal Reviews

**Business Purpose**: Post-meal quality feedback that feeds back into the menu scoring algorithm.

#### How It Works

- Students review a specific `dishId` for a specific `mealType` on a specific `servedOn` date.
- Validates: dish exists and is ACTIVE, mealType matches dish's mealType, servedOn is not in the future.
- **Unique constraint**: One review per (hostelId, studentId, dishId, servedOn) combination.
- `GET /api/reviews/dish/:dishId` returns the newest 50 reviews of a dish in the user's hostel for the student Stats page. It leaves out who wrote them.
- Reviews influence menu scoring via **time-decayed weighted averaging** in `menuComputation.service.ts`.

#### Admin Review Analytics (`GET /api/admin/reviews`)

- Paginated review listing with mealType/date/dish filters.
- **Stats endpoint**: Per-dish aggregate stats (avg rating, total reviews, total votes), date-wise trend data broken by meal type.

---

### 5.6 — User Management

**Business Purpose**: Admin creates and manages student accounts. Supports bulk creation.

#### Username Convention

Usernames follow the pattern: `{identifier}@{hostel.domain}`

- **Admin**: `admin@{domain}` (primary), `secadmin2@{domain}`, `secadmin3@{domain}` ...
- **Student**: `{roomNo}.{sequentialId}@{domain}` (e.g., `F1-1.1@home`)
- Domain suffix is **auto-appended** if not provided.
- Generated numbers follow the highest one in use, so deleting a user never causes a clash.

#### Operations

| Route | Controller | Purpose |
|-------|-----------|---------|
| `POST /api/admin/users` | `adminUser.controller.createUser` | Create single user |
| `POST /api/admin/users/bulk` | `adminUser.controller.bulkCreateUsers` | Bulk create |
| `GET /api/admin/users` | `adminUser.controller.getUsers` | List with role/status filters |
| `GET /api/admin/users/:userId` | `adminUser.controller.getUser` | Single user details |
| `PATCH /api/admin/users/:userId/deactivate` | `adminUser.controller.deactivateUser` | Soft-disable |
| `PATCH /api/admin/users/:userId/reactivate` | `adminUser.controller.reactivateUser` | Re-enable |
| `DELETE /api/admin/users/:userId` | `adminUser.controller.deleteUser` | Hard-delete (+ StudentVote, RefreshToken cleanup) |
| `PUT /api/admin/users/:userId` | `adminUser.controller.updateUser` | Edit name, roomNo, permissions |

#### Protections
- Primary admin (`admin@{domain}`) cannot be deactivated or deleted.
- Deactivated users cannot log in (checked in `auth.controller.login`).
- Raw passwords are returned on creation for the admin to distribute, and users must change them at first sign-in.
- There is no password reset. An admin can only delete the account and create a new one.

---

### 5.7 — Admin Dashboard

**Business Purpose**: At-a-glance operational overview.

Returns aggregated counts: active students, active dishes, open issues, total votes, and the 15 most recent activity log entries.

**Endpoint**: `GET /api/admin/dashboard` → `adminDashboard.controller.getDashboardStats`

---

### 5.8 — Hostel Settings

**Business Purpose**: Configure the hostel's meal plan structure, issue categories, and menu generation constraints.

#### Meal Plan Settings

- Turn meals (Breakfast, Lunch, Snack, Dinner) on or off. A save that leaves out a whole meal is refused.
- Add/remove categories within meals (Main Course, Lentils, etc.).
- Set off-days per meal.
- **Removing a category**: its dishes move to the category the admin picks, or are set to `INACTIVE`. Their reviews and votes are kept.
- A missing field in the request is left unchanged, never read as "delete everything".

#### Menu Constraints

Two-step AI-assisted workflow:
1. **Preview** (`POST /api/admin/settings/menu-constraints/preview`): Sends admin's natural-language rules + dish catalog to Gemini, returns parsed rules + human-readable preview.
2. **Confirm** (`POST /api/admin/settings/menu-constraints/confirm`): Saves the rules to `Hostel.menuConstraints`.

#### Deleting the Hostel

`DELETE /api/admin/settings/hostel` deletes the hostel and all of its data in one transaction. Only the primary admin can do it, and only with their password.

---

### 5.9 — Student Stats & Transparency

**Business Purpose**: Gives students visibility into the dish catalog, vote distribution, ratings, and active menu constraints.

**Endpoint**: `GET /api/student/stats` → `studentStats.controller.getStudentStats`

Returns: total students, active voters, current constraints (sourcePhrase + action), and a full dish catalog with per-dish vote counts and average ratings. Clicking a dish opens its reviews (see 5.5).

---

### 5.10 — Profile Management

**Endpoint**: `PUT /api/users/profile` → `user.controller.updateProfile`

- Users can update: `name`, `email`, `password`.
- Email uniqueness validated manually for cleaner 409 responses.
- Changing the password needs the current one, follows the rules in section 4, and signs out other devices.

---

## 6. Cross-Cutting Concerns

### Error Handling

**Global error handler** (`backend/src/middlewares/errorHandler.ts`):
- MongoDB duplicate key errors (code 11000) → 409 with field name.
- Mongoose validation errors → 400 with joined messages.
- All other errors → the error's `status` (default 500) with its own message.

Most controllers do **not** wrap in try/catch — they rely on Express 5's automatic async error propagation.

### Logging

**Backend** (`backend/src/utils/logger.ts`): Structured console logging with format `[ISO timestamp] [LEVEL] [CONTEXT] message`. Levels: INFO, WARN, ERROR, DEBUG.

**Frontend** (`frontend/src/lib/logger.ts`): `logError()` writes to the console and shows the message as a toast.

### Caching

**Frontend only**: `useApi.ts` keeps GET responses for 5 minutes in the in-memory cache in `lib/apiCache.ts`. Any mutation (POST/PUT/PATCH/DELETE) clears it, and so does any change of session, so the next person on a shared computer can't see old data.

### Activity Logging

The `ActivityLog` model records admin actions with a free-text `action` field. Created in: dish approval/rejection/creation/deletion, dish suggestions and edits, user creation/deactivation/reactivation/deletion, permission changes, bulk user creation, constraint updates, menu generation/edits/publishing/deletion, and issue status changes and deletion. **Not a complete audit trail**: for example, settings saves and dish status toggles are not logged.

---

## 7. Frontend Architecture

### Routing Structure

**File**: `frontend/src/routes/router.tsx`

```
/                        → Home (public, redirects if authenticated)
/login                   → Login (public)
/admin/register          → AdminRegister (public)

/admin/dashboard         → AdminDashboard    (ADMIN only)
/admin/users             → AdminUsers        (ADMIN only)
/admin/menu              → AdminMessMenu     (ADMIN only)
/admin/issues            → AdminIssues       (ADMIN only)
/admin/dishes            → AdminDishes       (ADMIN only)
/admin/settings          → AdminSettings     (ADMIN only)

/student/dashboard       → StudentDashboard  (STUDENT only)
/student/voting/status   → StudentVoting     (STUDENT only)
/student/issues          → StudentIssues     (STUDENT only)
/student/stats           → StudentStats      (STUDENT only)
```

### Auth Flow (Frontend)

1. `AuthProvider` on mount: checks `localStorage` for access token → calls `/api/users/me`.
2. If 401: attempts refresh via `/api/auth/refresh` → retries `/api/users/me`.
3. If the server refuses the refresh: clears tokens, shows login. If the server can't be reached, the session is kept and the user can retry.
4. `useApi` hook: intercepts 401 on any request → transparent token refresh → retry original request.
5. **Concurrency guard**: `refreshPromise` singleton prevents multiple simultaneous refresh calls.
6. While `mustChangePassword` is true, protected routes show only the `ForcePasswordChange` screen.

### Design System

Theme values live in `frontend/src/index.css`.

- **Monochromatic**: Black, white, grays. No color blocks or pastels.
- **Typography**: Inter + Noto Sans Devanagari (for Hindi dish names), JetBrains Mono for data values.
- **Dark mode**: Full theme with CSS custom properties, toggled via `ThemeContext`.
- **Icons**: Lucide React exclusively (no emojis).
- **Toast**: `react-hot-toast`, bottom-center, dark background.
- **Components** (`components/ui/`): badge, button, card, confirm-modal, icon-action, input, label, modal, pagination, password-input, select, sortable-head, tab-bar, table, textarea.
- **Shared dish cells** (`components/common/DishCells.tsx`): score bars, star rating, item class badge and vote count, used by the admin and student dish tables.
- **`Select`** is a custom dropdown over a hidden native one. Its `onChange` passes `{ target: { name, value } }`, not a real event. Don't mark it `required`: the browser would silently block the form because the native field is hidden.

### State Management

No external state library. Architecture:
- **AuthContext**: User session, login/logout.
- **ThemeContext**: Dark/light mode toggle.
- **Per-page local state**: Each page component manages its own state via `useState` + `useApi` calls.
- **No global data cache** beyond the 5-min TTL cache in `useApi`.

---

## 8. Nuances, Subtleties & Gotchas

### Things You Must Know Before Changing Code

#### 1. Dish Deletion Cascade — The Most Dangerous Operation

**File**: `backend/src/models/Dish.ts`

When a dish is deleted via `findOneAndDelete`, a post-hook updates **5 collections**: StudentVote, MealReview, MenuRecommendation, MessMenu, and Hostel. If you delete a dish using `deleteOne()` or `deleteMany()` instead, **none of this cleanup happens**, causing orphaned references throughout the database.

> **Rule**: Always use `Dish.findOneAndDelete()` for dish removal. Never `deleteOne()`.

The one exception is deleting a whole hostel, which removes every related collection itself.

> **Older data**: dishes deleted before December 2026 were not removed from rotating slots. Menus from then can still hold their IDs, which populate as `null`.

#### 2. Day Index Convention Mismatch

The system uses **two different day indexing schemes**:

| Context | Convention | Monday | Sunday |
|---------|-----------|--------|--------|
| `MessMenu.meals[].slots[]` array index | 0-indexed, Monday-first | 0 | 6 |
| JavaScript `Date.getDay()` | 0-indexed, Sunday-first | 1 | 0 |
| `Hostel.mealPlan[].offDays[]` | JavaScript convention (0=Sunday) | 1 | 0 |
| MILP solver `day` variable | 0=Monday | 0 | 6 |

"Today" comes from `hostelToday()` in `utils/hostelTime.ts` (and its frontend copy in `lib/hostelTime.ts`). It uses the hostel's time zone, `Asia/Kolkata` for every hostel, and returns the Monday-first `dayIndex`. Don't take the day from UTC, which is still on the previous day until 5:30 AM in India.

Off-days are converted in `menuBuilder.service.ts`:
```typescript
const jsDayIndex = (i + 1) % 7;  // Convert 0-based Mon to JS day
```

> **Risk**: Off-by-one errors when adding date-related features. Always verify which convention is in use.

#### 3. Auto-Generation Runs in the Background

**File**: `backend/src/services/menuAutoGenerate.service.ts`

`saveStudentVotes` calls `maybeAutoGenerateMenu()` without waiting for it, so a failure is only logged and the student still gets a success response. The "already running" guard is kept in memory, so it covers one server process only.

#### 4. Refresh Token is Single-Use (Rotation)

`verifyRefreshToken()` in `backend/src/utils/jwt.ts` uses `findOneAndDelete`. The token is consumed on verification. If the client retries a refresh with the same token, it will fail.

The frontend handles this with a `refreshPromise` singleton in `useApi.ts` to prevent concurrent refresh attempts.

#### 5. Auth Middleware Hits the Database

`verifyToken` reads the user on every request to confirm the account is active, so deactivating someone takes effect at once. `requireRole` only reads JWT claims. `requirePermission` fetches the full `User` document from MongoDB on every request to check `isPrimaryAdmin` and `permissions`. That is a second query on permission-protected routes.

#### 6. Menu Generation Always Creates 2 Variants

`adminMenu.controller.generateFinalMenu` always generates exactly 2 variants: "Standard" and "Low Repetition". Automatic generation builds only "Standard". Both are saved as DRAFTs. The admin selects one to publish.

The "Low Repetition" variant triples the cross-week repetition penalty in the MILP solver.

#### 7. Existing DRAFTs Are Deleted Before Regeneration

`generateFinalMenu` deletes every draft before building new ones, so saved edits to drafts are lost too. Automatic generation adds a draft without deleting the others.

#### 8. Inconsistent Error Handling Patterns

Most controllers rely on Express 5 async error propagation. `getStudentStats` and `registerAdmin` have their own try/catch that returns 500.

#### 9. Frontend Cache Invalidation is Aggressive

`useApi.ts` clears the **entire** cache on any mutation. This means navigating back to a previously cached page after any POST/PUT/DELETE will always trigger a fresh API call.

#### 10. Credential Management API Integration

`frontend/src/services/auth.service.ts` integrates with the browser's Credential Management API for auto-fill. The `isCredentialRequestPending` flag prevents concurrent credential storage attempts that could cause browser popups.

#### 11. Express Type Augmentation

**File**: `backend/src/types/express.d.ts`

The `req.user` type includes `hostelId: string | Types.ObjectId` — meaning comparisons must handle both types. Some controllers use `.toString()` for comparison, others rely on Mongoose's internal handling.

---

## 9. Technical Reference & Glossary

### Domain Glossary

| Term | Definition |
|------|-----------|
| **Meal Plan** | The hostel's meal schedule structure: which meals (Breakfast, Lunch, etc.) are served, their categories, and off-days. |
| **Category** | A subdivision within a meal (e.g., Lunch → Main Course, Rice, Lentils, Sides). |
| **FIXED dish** | A dish that appears on the menu every day (e.g., Roti, Rice). Not assigned by the solver. |
| **ROTATING dish** | A dish that the solver assigns to specific days based on scores and constraints. |
| **Menu Constraint** | A rule expressed in JsonLogic that the MILP solver enforces (ALLOW_IF, REQUIRE_IF, LIMIT). |
| **MILP** | Mixed-Integer Linear Programming — the optimization technique used to assign dishes to days. |
| **Variant** | A menu generation configuration. Currently two: "Standard" and "Low Repetition". |
| **Slot** | A day-specific assignment within a meal (e.g., Monday's Lunch Main Course slot). |
| **Recommendation** | A scored dish candidate stored in `MenuRecommendation`, input to the solver. |
| **Off-day** | A day when a specific meal is not served (e.g., no Snack on Sundays). |
| **Primary Admin** | The first admin created during hostel registration. Has all permissions, cannot be deleted. |
| **Domain** | A short identifier derived from hostel name, used as username suffix. |

### Key Classes and Functions

#### Services

| Function | File | Purpose |
|----------|------|---------|
| `computeMenuRecommendations(hostelId)` | `menuComputation.service.ts` | Aggregation pipeline: scores all ROTATING dishes, writes `MenuRecommendation` |
| `buildMessMenu(hostelId, variant, publishMethod)` | `menuBuilder.service.ts` | Orchestrates MILP solving for all meal/category slots, creates `MessMenu` |
| `solveMealAssignment(candidates, openDays, mealType, rules, historyMap, variant)` | `menuBuilder.service.ts` | Core MILP solver: builds model, runs `solver.Solve()`, extracts assignment |
| `parseMenuConstraints(text, dishCatalog)` | `menuConstraintParser.service.ts` | Gemini AI: natural language → JsonLogic rules |
| `validateConstraints(rules, validDishIds)` | `menuConstraintValidator.service.ts` | Dry-runs rules against synthetic contexts |
| `maybeAutoGenerateMenu(hostelId)` | `menuAutoGenerate.service.ts` | Builds a draft when enough students asked for a new menu |
| `validateNewPassword()`, `applyNewPassword()`, `isSharedDefaultPassword()` | `password.service.ts` | Password rules shared by login, profile and forced change |
| `getCurrentMenu(hostelId)` | `menuRetrieve.service.ts` | Fetches PUBLISHED menu with populated dish refs |
| `getTodayMenu(hostelId)` | `menuRetrieve.service.ts` | Extracts today's slots from published menu |

#### Utilities

| Function | File | Purpose |
|----------|------|---------|
| `generateAccessToken(payload)` | `utils/jwt.ts` | Creates signed JWT with 15min expiry |
| `generateRefreshToken(userId)` | `utils/jwt.ts` | Creates JWT, SHA-256 hashes it, stores in DB |
| `verifyRefreshToken(token)` | `utils/jwt.ts` | Verifies + deletes (rotation), returns userId |
| `refreshAccessToken(userId)` | `utils/jwt.ts` | Issues new access + refresh token pair |
| `revokeRefreshToken(token)`, `revokeAllRefreshTokens(userId)` | `utils/jwt.ts` | Sign out one device, or all of them |
| `hostelToday(now)` | `utils/hostelTime.ts` | The hostel's date and Monday-first day index |
| `logger.*` | `utils/logger.ts` | Structured console logging |

#### Frontend Hooks

| Hook | File | Purpose |
|------|------|---------|
| `useApi()` | `hooks/useApi.ts` | Returns `request(endpoint, method, body, options)` with auth, caching, and auto-refresh |
| `useAuth()` | `hooks/useAuth.ts` | Shortcut to `AuthContext` |
| `useSort()` | `hooks/useSort.ts` | Column sort state for tables; `compareValues()` in the same file compares two cells |

### Database Indexes

| Collection | Index | Purpose |
|-----------|-------|---------|
| `User` | `{ hostelId: 1, role: 1, isActive: 1 }` | Filter users by hostel/role/status |
| `Dish` | `{ hostelId: 1, status: 1, mealType: 1 }` | Filter active dishes by meal type |
| `Dish` | `{ hostelId: 1, name: 1 }` | Duplicate name checks |
| `MessMenu` | `{ hostelId: 1, status: 1 }` | Find published/draft menus |
| `MessMenu` | `{ hostelId: 1, effectiveFrom: -1 }` | History queries |
| `MessMenu` | `{ hostelId: 1 }` (unique, only where status is PUBLISHED) | One published menu per hostel |
| `Issue` | `{ hostelId: 1, status: 1, category: 1 }` | Filter issues |
| `StudentVote` | `{ hostelId: 1, wantsNewMenu: 1 }` | Auto-generation threshold check |
| `MealReview` | `{ hostelId: 1, studentId: 1, dishId: 1, servedOn: 1 }` (unique) | Prevent duplicate reviews |
| `MealReview` | `{ hostelId: 1, dishId: 1 }` | Per-dish review lookups |
| `MenuRecommendation` | `{ hostelId: 1, mealName: 1, categoryName: 1, finalScore: -1 }` | Ranked candidate retrieval |
| `ActivityLog` | `{ hostelId: 1, createdAt: -1 }` | Recent activity dashboard |
| `RefreshToken` | `{ userId: 1 }` | Token lookup |

---

## 10. API Reference

### Public Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/auth/admin/register` | Register new hostel + admin |
| `POST` | `/api/auth/login` | Login (returns tokens + user) |
| `POST` | `/api/auth/refresh` | Refresh access token |
| `POST` | `/api/auth/logout` | Revoke refresh token |

`POST /api/auth/change-password` needs a valid access token, and works while a first-login change is pending.

### Shared Protected Endpoints (Any Authenticated User)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/users/me` | Current user profile |
| `PUT` | `/api/users/profile` | Update profile (name, email, password with `currentPassword`) |
| `POST` | `/api/issues` | Create issue |
| `GET` | `/api/issues/my-issues` | Student's own issues |
| `GET` | `/api/issues/categories` | Active issue categories |
| `POST` | `/api/dishes` | Suggest a dish |
| `POST` | `/api/reviews/submit` | Submit meal review |
| `GET` | `/api/reviews/dish/:dishId` | A dish's newest 50 reviews, without student names |

### Student-Only Endpoints (`/api/student/*`)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/student/menu/today` | Today's served dishes |
| `GET` | `/api/student/menu/current` | Full published menu |
| `GET` | `/api/student/votes` | Voting dashboard data |
| `POST` | `/api/student/votes` | Save vote preferences |
| `GET` | `/api/student/stats` | Transparency stats |

### Admin-Only Endpoints (`/api/admin/*`)

| Method | Path | Permission | Purpose |
|--------|------|-----------|---------|
| `GET` | `/api/admin/dashboard` | — | Dashboard stats |
| `GET` | `/api/admin/menu/voting/stats` | MANAGE_MENU | Voting statistics |
| `POST` | `/api/admin/menu/generate` | MANAGE_MENU | Generate menu variants |
| `GET` | `/api/admin/menu/preview` | MANAGE_MENU | Preview draft menus |
| `POST` | `/api/admin/menu/publish` | MANAGE_MENU | Publish a draft |
| `PUT` | `/api/admin/menu/update` | MANAGE_MENU | Edit a draft menu |
| `GET` | `/api/admin/menu/history` | MANAGE_MENU | Past menus |
| `DELETE` | `/api/admin/menu/:menuId` | MANAGE_MENU | Delete an unpublished menu |
| `GET` | `/api/admin/dishes` | MANAGE_MENU | List dishes |
| `POST` | `/api/admin/dishes` | MANAGE_MENU | Create dish |
| `POST` | `/api/admin/dishes/:id/approve` | MANAGE_MENU | Approve |
| `POST` | `/api/admin/dishes/:id/reject` | MANAGE_MENU | Reject |
| `PUT` | `/api/admin/dishes/:id` | MANAGE_MENU | Edit |
| `PATCH` | `/api/admin/dishes/:id/toggle-status` | MANAGE_MENU | Toggle status |
| `DELETE` | `/api/admin/dishes/:id` | MANAGE_MENU | Delete + cascade |
| `GET` | `/api/admin/users` | MANAGE_USERS | List users |
| `POST` | `/api/admin/users` | MANAGE_USERS | Create user |
| `POST` | `/api/admin/users/bulk` | MANAGE_USERS | Bulk create |
| `GET` | `/api/admin/users/:userId` | MANAGE_USERS | Get user |
| `PUT` | `/api/admin/users/:userId` | MANAGE_USERS | Update user |
| `PATCH` | `/api/admin/users/:userId/deactivate` | MANAGE_USERS | Deactivate |
| `PATCH` | `/api/admin/users/:userId/reactivate` | MANAGE_USERS | Reactivate |
| `DELETE` | `/api/admin/users/:userId` | MANAGE_USERS | Delete + cleanup |
| `GET` | `/api/admin/reviews` | — | Paginated reviews |
| `GET` | `/api/admin/reviews/stats` | — | Review analytics |
| `GET` | `/api/issues/admin/all` | MANAGE_ISSUES | All hostel issues |
| `GET` | `/api/issues/admin/export.pdf` | MANAGE_ISSUES | PDF export |
| `PATCH` | `/api/issues/:issueId/status` | MANAGE_ISSUES | Update status |
| `DELETE` | `/api/issues/:issueId` | MANAGE_ISSUES | Delete issue |
| `GET` | `/api/admin/settings` | MANAGE_SETTINGS | Get settings |
| `PUT` | `/api/admin/settings` | MANAGE_SETTINGS | Update settings |
| `POST` | `/api/admin/settings/menu-constraints/preview` | MANAGE_SETTINGS | AI parse constraints |
| `POST` | `/api/admin/settings/menu-constraints/confirm` | MANAGE_SETTINGS | Save constraints |
| `DELETE` | `/api/admin/settings/hostel` | MANAGE_SETTINGS | Delete the hostel and its data (primary admin, with password) |

---

## 11. Testing & CI

### Test Files

**Backend** (`backend/src/tests/`, vitest):
- `auth.controller.test.ts`, `issue.test.ts`, `studentStats.controller.test.ts`: controllers with mocked models
- `verifyToken.middleware.test.ts`, `password.service.test.ts`, `hostelTime.test.ts`
- `menuBuilder.test.ts`, `menuConstraintValidator.test.ts`: solver and rule checks
- `integration/`: real requests against an in-memory MongoDB replica set (`harness.ts` starts it and seeds two hostels)
  - `authSecurity`, `permissions`, `tenantIsolation`: sign-in, permissions, and keeping hostels apart
  - `dataSafety`: settings, usernames, reviews and votes
  - `menu`: generating, editing and publishing menus

**Frontend** (`frontend/src/`, vitest + testing-library):
- `contexts/AuthContext.test.tsx`, `contexts/AuthContext.network.test.tsx`: sign-in and lost connections
- `hooks/useApi.test.ts`, `lib/*.test.ts`: API client, cache, dates
- `components/ui/Pagination.test.tsx`, `components/common/ForcePasswordChange.test.tsx`
- `pages/student/student.test.tsx`: raising an issue, and dish reviews on the Stats page

**End to end**: `backend/e2e-test.ts` walks through the whole API against a running server on port 8000.

Running the tests needs Node 22.12 or newer. The first backend run downloads a MongoDB binary.

### CI Pipeline (`.github/workflows/ci.yml`)

```
Trigger: push/PR to main/master
Node: 22.x

Steps:
  Frontend:
    1. npm ci
    2. tsc --noEmit (type check)
    3. npm run test (vitest)
    4. npm run build (vite build)
  Backend:
    1. npm ci
    2. tsc --noEmit (type check)
    3. npm run test (vitest)
    4. e2e-test.ts against `npm run dev` and a MongoDB replica set
    5. npm run build (tsc)
```

### Seed Script

**File**: `backend/seed/seedTestDb.ts`, with data from `backend/seed/fixtures/home-hostel.json`

Wipes and rebuilds a separate test database:
- 1 hostel ("home") with its meal plan, issue categories and menu rules
- 1 admin (`admin@home`) and 5 students (`f1.1@home`, `f1.2@home`, `f2.1@home`, `f2.2@home`, `f3.1@home`)
- 200 dishes

It uses `MONGODB_TEST_URI`, or `MONGODB_URI` with `_test` added to the database name, and refuses any database whose name doesn't end in `_test`. Every password is `SEED_PASSWORD`, or `password123` when that is unset.

Run: `cd backend && npm run seed`

### Migration

`npm run migrate:published-menus` archives all but the newest published menu of each hostel and builds the unique index. Run it once per environment that has data from before that index existed.

---

## 12. Configuration & Deployment

### Environment Variables

| Variable | Used by | Notes |
|----------|---------|-------|
| `MONGODB_URI` | Backend | Must be a replica set (transactions). Falls back to `mongodb://localhost:27017/hostelHub` when unset |
| `JWT_SECRET` | Backend | Required. The server starts without it, but every login then fails with 500 |
| `PORT` | Backend | Defaults to 5000 in code. `.env.example` sets 8000 |
| `FRONTEND_URL` | Backend | The site allowed by CORS. `localhost:5173` and `127.0.0.1:5173` are always allowed too |
| `GEMINI_API_KEY` | Backend | Only needed for writing menu rules in plain English |
| `TRUST_PROXY_HOPS` | Backend | Number of proxies in front of the server, default 1. A wrong value makes the per-IP rate limits count the wrong address |
| `MONGODB_TEST_URI`, `SEED_PASSWORD` | `npm run seed` | Optional, see the seed script above |
| `VITE_API_URL` | Frontend | Backend address including `/api`. Read at build time |

### Hosting

- **Frontend**: Vercel. `frontend/vercel.json` sends every path to `index.html` so that React Router can handle it.
- **Backend**: Render. `npm run build` compiles to `dist/`, and `npm start` runs `dist/server.js`.
- **Database**: MongoDB Atlas, or any other replica set.
- `GET /` answers "Server Running" without checking the database.

---

## 13. Known Gaps

Behavior that is missing or wrong in the current code. Remove a line when it is fixed.

### Accounts
- No password reset for students or admins.
- The per-IP login limit counts successful logins, so 100 sign-ins from one Wi-Fi network in 15 minutes block the next person. Session refreshes are limited per IP too (300).
- Bulk import skips rows with a missing room or a taken username without reporting them. The success message reads "undefined users" because the page expects `createdCount` and the server returns `createdUsers`.
- After a password change, access tokens already issued keep working for up to 15 minutes.
- Both tokens are kept in `localStorage`.

### Menu
- LIMIT rules apply per meal × category slot, ignore their own `condition`, and treat `max: 0` as 1.
- REQUIRE_IF rules apply to every category that has a matching dish, not once per day.
- Categories switched off in Settings still get dishes in generated menus. Switched-off meals and categories still show on the voting page and in dish suggestions.
- `StudentVoting.tsx` builds keys as `meal-category` and splits them at the hyphen, so votes for a category with a hyphen in its name are saved under the wrong name.
- `confirmMenuConstraints` saves rules without validating them again, and the parser replaces a condition it can't read with "always true".
- Reviews are accepted for any active dish and any past date, whether or not the dish was served.

### Admin access
- `AdminDishes.tsx` and `AdminIssues.tsx` call `GET /api/admin/settings`, which needs `MANAGE_SETTINGS`. Without it, the dish form has no meals to choose from.
- `/api/admin/reviews` has no permission check beyond the admin role.

### Input and errors
- No length limits on dish names or issue descriptions, and no limit on the number of dish suggestions.
- The duplicate dish check puts the name into a regular expression unescaped, so names with brackets are not matched.
- Unexpected errors return their internal message. Refreshing the session of a deactivated user returns 500.
- `useApi.ts` replaces the server's message on 403 and 404 with a general one.

### Growth and more hostels
- Lists of users, issues and past menus are loaded whole, and review statistics cover all time.
- `computeMenuRecommendations` matches the hostel through `$expr` with `$toObjectId`, so it scans the dishes of every hostel.
- Hostel registration is open to anyone. The domain is the first 10 characters of the name, so similar names clash.

---

## Appendix: File Index (Priority-Ordered)

| Priority | Path | Type | Notes |
|----------|------|------|-------|
| **P0** | `backend/src/app.ts` | Entry | Route registration, middleware setup (`server.ts` starts it) |
| **P0** | `backend/src/services/menuBuilder.service.ts` | Core | MILP solver orchestration |
| **P0** | `backend/src/services/menuComputation.service.ts` | Core | Scoring aggregation pipeline |
| **P0** | `backend/src/models/Dish.ts` | Model | Cascade delete hook |
| **P0** | `backend/src/models/Hostel.ts` | Model | Tenant root, mealPlan, constraints |
| **P0** | `backend/src/utils/jwt.ts` | Auth | Token generation, rotation, hashing |
| **P1** | `backend/src/controllers/adminMenu.controller.ts` | Controller | Menu gen/publish/history |
| **P1** | `backend/src/controllers/studentVote.controller.ts` | Controller | Voting |
| **P1** | `backend/src/controllers/adminSettings.controller.ts` | Controller | Settings + AI constraints |
| **P1** | `backend/src/controllers/adminUser.controller.ts` | Controller | User CRUD |
| **P1** | `backend/src/controllers/auth.controller.ts` | Controller | Login, register, refresh |
| **P1** | `backend/src/services/menuConstraintParser.service.ts` | Service | Gemini AI integration |
| **P2** | `backend/src/controllers/issue.controller.ts` | Controller | Issues + PDF export |
| **P2** | `backend/src/controllers/adminDish.controller.ts` | Controller | Dish approval workflow |
| **P2** | `backend/src/controllers/mealReview.controller.ts` | Controller | Review submission and dish reviews |
| **P2** | `backend/src/controllers/adminReview.controller.ts` | Controller | Review analytics |
| **P2** | `frontend/src/routes/router.tsx` | Routing | All frontend routes |
| **P2** | `frontend/src/hooks/useApi.ts` | Hook | API client with auth + cache |
| **P2** | `frontend/src/contexts/AuthContext.tsx` | Context | Session management |
| **P2** | `frontend/src/services/auth.service.ts` | Service | Token storage, login/logout |
| **P3** | `backend/src/middlewares/*.ts` | Middleware | Auth chain |
| **P3** | `backend/src/models/*.ts` | Models | All 10 schemas |
| **P3** | `backend/seed/seedTestDb.ts` | Script | Test data generator |
