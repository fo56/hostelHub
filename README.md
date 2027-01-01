# HostelHub

<div align="center">
  <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express.js-404D59?style=for-the-badge" alt="Express.js" />
  <img src="https://img.shields.io/badge/MongoDB-4EA94B?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
</div>

**HostelHub** runs the everyday side of a student hostel: the mess menu, maintenance issues and student feedback. One installation can serve several hostels, and each hostel sees only its own data.

## What it does

### Mess menu
- **Voting:** students choose the dishes they like in each meal and category. Each student counts once per dish.
- **Menu generation:** a solver builds weekly drafts from votes, reviews, health and cost, and avoids dishes served recently. The admin gets two drafts to choose from, can swap dishes between days, and publishes one.
- **Rules in plain English:** an admin writes rules such as "Max 2 paneer per week". A rule can cover a kind of dish or one dish by name. Google Gemini turns them into rules the solver can use, and the admin checks a preview before saving.
- **Reviews:** students rate the day's dishes, and the ratings affect later menus.
- **Suggestions:** students suggest new dishes, and an admin approves or rejects them.

### Maintenance issues
- Students report an issue with a category and priority, and follow whether it is open or closed.
- Admins filter issues, close them with a note, and export them as a PDF.

### Accounts and access
- **Two roles:** students and admins. The primary admin can add other admins with only some permissions: users, menu, issues or settings.
- **Student accounts** are created one at a time, from a list of rooms, or from CSV text. New users sign in with the hostel's default password and must choose their own before they can do anything else.
- **Sign-in protection:** hashed passwords, 15-minute access tokens, single-use refresh tokens, limits on failed logins, and immediate lockout of deactivated users.

---

## Installation and Setup

### Prerequisites
- Node.js (v22.12 or higher)
- Active MongoDB instance (v6.0+ local or MongoDB Atlas)

### Local Development

1. **Clone the repository:**
   ```bash
   git clone https://github.com/fo56/hostelHub.git
   cd hostelHub
   ```

2. **Install dependencies:**
   Open two terminals, one for the frontend and one for the backend.
   ```bash
   # Terminal 1 (Backend)
   cd backend && npm install
   
   # Terminal 2 (Frontend)
   cd frontend && npm install
   ```

3. **Configure Environment Variables:**
   Both directories have an `.env.example` file to start from.

   Copy `.env.example` to `.env` in the `backend` directory:
   ```bash
   cp backend/.env.example backend/.env
   ```
   **Backend `.env` configuration:**
   ```env
   MONGODB_URI=mongodb://localhost:27017/hostelHub
   JWT_SECRET=your_secure_jwt_secret_key
   PORT=8000
   FRONTEND_URL=http://localhost:5173
   GEMINI_API_KEY=your_gemini_api_key
   TRUST_PROXY_HOPS=1
   ```
   Use a long random value for `JWT_SECRET`. `GEMINI_API_KEY` is only needed for writing menu rules in plain English.

   **MongoDB must run as a replica set.** Admin registration creates the hostel and its first admin inside a transaction, and MongoDB only allows transactions on a replica set. MongoDB Atlas clusters are replica sets already. For a local `mongod`, start it with `--replSet rs0`, run `rs.initiate()` once in `mongosh`, and add `?replicaSet=rs0` to `MONGODB_URI`.

   Copy `.env.example` to `.env` in the `frontend` directory:
   ```bash
   cp frontend/.env.example frontend/.env
   ```
   **Frontend `.env` configuration:**
   ```env
   VITE_API_URL=http://localhost:8000/api
   ```

4. **Seed a Test Database (Optional but Recommended):**
   `npm run seed` builds a separate test database with the "home" hostel: its meal plan, issue categories, menu rules and 250 dishes (from `backend/seed/fixtures/home-hostel.json`), plus an admin and five sample students.
   ```bash
   # In the backend directory
   npm run seed
   ```
   - It writes to the database named in `MONGODB_TEST_URI` if you set it, otherwise to the cluster in `MONGODB_URI` with `_test` added to the database name (for example `hostelHub_test`). It refuses any database whose name does not end in `_test`, so your main database is never touched.
   - Each run wipes and rebuilds that test database, so you can rerun it whenever you want a clean state.
   - Log in as `admin@home`, or as a student (`f1.1@home`, `f1.2@home`, `f2.1@home`, `f2.2@home`, `f3.1@home`). Every account's password is `SEED_PASSWORD` if set, otherwise `password123`.
   - To run the app against the test database, point `MONGODB_URI` at it (for example `.../hostelHub_test`).

5. **Start the application:**
   In Terminal 1 (Backend):
   ```bash
   npm run dev
   ```
   In Terminal 2 (Frontend):
   ```bash
   npm run dev
   ```

The site runs on `http://localhost:5173` and the API on `http://localhost:8000`.

6. **Set up a hostel:**
   If you didn't use the test database, open `http://localhost:5173/admin/register` to create a hostel and its primary admin. Then set a default password in Settings before you add students.

---

## Tests

Tests need Node 22.12 or newer.

```bash
cd backend && npm test    # the first run downloads a MongoDB binary
cd frontend && npm test
```

GitHub Actions runs both test suites and both builds, which also check the types, on every pull request.

## Deployment

- **Frontend:** a static build (`npm run build`, output in `dist`). `frontend/vercel.json` holds the routing rule for Vercel. Set `VITE_API_URL` to the backend's address, including `/api`, before building.
- **Backend:** run `npm run build`, then `npm start`, on a Node host such as Render. Set the variables from `backend/.env.example`, with `FRONTEND_URL` as the site's address.
- **Database:** MongoDB Atlas or another replica set. If it has data from before December 25, 2026, run `npm run migrate:published-menus` in `backend` once with `MONGODB_URI` pointing at it. It leaves one published menu per hostel.

## Forgotten passwords

An admin resets a password on the Users page and passes on the temporary one. If the primary admin is locked out, run this in `backend` with `MONGODB_URI` pointing at the live database:
```bash
npm run reset-admin-password -- admin@yourhostel
```

---

## Technical Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Recharts, Lucide React, React Hot Toast.
- **Backend**: Node.js, Express 5, TypeScript, jsonwebtoken, bcrypt, PDFKit.
- **Database**: MongoDB with Mongoose.
- **Menu generation**: javascript-lp-solver, json-logic-js, Google Gemini.

## Project Structure
```
backend/                  API: routes, middlewares, controllers, services, models
  seed/                   Test database (npm run seed)
  src/scripts/            Commands run by hand: password reset, one-off migration
  src/tests/              Unit and integration tests
frontend/                 React site: pages, components, hooks, contexts
docs/                     How the code works, for developers
```

## Documentation
- [Codebase knowledge](docs/CODEBASE_KNOWLEDGE.md): architecture, the main flows, data model, API routes and [what to know before changing code](docs/CODEBASE_KNOWLEDGE.md#before-you-change-code)

Protected API routes need an `Authorization: Bearer <token>` header with the access token from `POST /api/auth/login`.
