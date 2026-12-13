# Common Room

A full-stack event ticket booking application for discovering upcoming events, filtering by venue/category/date/price, and managing ticket reservations. The project is an assessment kata built with React, Express, and a persistent SQLite database.

## Screenshots

The screenshots below are captured from the running application at desktop and mobile widths.

![Common Room event discovery on desktop](screenshots/desktop.png)

![Common Room event discovery on mobile](screenshots/mobile.png)

## Features

- Register and sign in with email/password; passwords are salted and hashed with bcrypt.
- Short-lived JWT bearer tokens protect booking and event-management routes.
- Browse upcoming events; search by name, venue, or category; filter by category, venue, date range, and ticket-price range.
- Book one or more tickets, see price totals, and view booking history.
- Cancel a confirmed booking before the event starts; seats are restored atomically.
- Admins can create, edit, and delete events, and add seats to existing events.
- Event codes are unique (case-insensitive). Booking and cancellation changes are transactional to prevent overselling and double restoration.
- SQLite persists users, events, and bookings to `server/data/events.sqlite` by default.
- Responsive React SPA with accessible forms/dialogs, keyboard escape handling, and reduced-motion support.

## Technology

- Node.js, Express 5, SQLite (`better-sqlite3`), Zod, JWT, bcrypt
- React 19, Vite 7, Tailwind CSS 3, Lucide icons
- Node's built-in test runner and Supertest

## Run Locally

Prerequisites: Node.js 20.19+ and npm. The project was verified with Node.js 26 and npm 11.

1. Install dependencies from the repository root:

   ```powershell
   npm install
   ```

2. Create the API environment file and replace the example values with your own strong secrets:

   ```powershell
   Copy-Item server/.env.example server/.env
   ```

   Set a unique `JWT_SECRET`, `ADMIN_EMAIL`, and strong `ADMIN_PASSWORD`. Keep `server/.env` private; it is ignored by Git. `DATABASE_PATH` defaults to `./data/events.sqlite` relative to the server workspace.

3. Start the API and frontend together:

   ```powershell
   npm run dev
   ```

   - Frontend: http://localhost:5173
   - API: http://localhost:4000
   - Health check: http://localhost:4000/api/health

   The first API start creates the SQLite schema, seeds the configured admin account, and adds three sample events when the event table is empty. The admin can sign in using the credentials set in `server/.env`.

4. Useful individual commands:

   ```powershell
   npm run dev:server
   npm run dev:client
   npm run start
   npm run build
   npm test
   ```

   `npm test` runs the backend domain and HTTP integration suites. `npm run build` creates the production frontend bundle in `client/dist`.

## API

JSON errors use `{ "code": "...", "error": "..." }`. Protected routes require `Authorization: Bearer <token>`.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Create an account (`name`, `email`, `password`; minimum 10-character password) |
| `POST` | `/api/auth/login` | Public | Authenticate and return a JWT and user |
| `GET` | `/api/events` | Public | List upcoming events |
| `GET` | `/api/events/search` | Public | Search with `query`, `name`, `venue`, `category`, `startDate`, `endDate`, `minPrice`, `maxPrice` |
| `GET` | `/api/events/:id` | Public | Get event details |
| `POST` | `/api/events` | Admin | Create an event |
| `PUT` | `/api/events/:id` | Admin | Update event fields |
| `DELETE` | `/api/events/:id` | Admin | Delete an event without booking records |
| `POST` | `/api/events/:id/add-seats` | Admin | Add seats (`{ "seats": 50 }`) |
| `POST` | `/api/events/:id/book` | Signed-in user | Book tickets (`{ "tickets": 2 }`) |
| `GET` | `/api/bookings/me` | Signed-in user | List the caller's bookings |
| `POST` | `/api/bookings/:id/cancel` | Booking owner | Cancel before the event starts |

An event payload contains `eventCode`, `name`, `venue`, `category`, `startsAt` (ISO 8601 date-time), `ticketPrice` (non-negative number), and `seatsAvailable` (non-negative integer). Event codes are unique without regard to letter case. Search date-only end boundaries include the full calendar day.

## Data and Business Rules

The SQLite schema uses foreign keys, unique constraints, non-negative checks, and indexes for event dates/categories and user bookings. Event bookings use an immediate database transaction, validate the event start time and ticket count, conditionally decrement capacity, and insert a price snapshot in one transaction. Cancellation checks booking ownership/status and event time before updating status and restoring seats in one transaction. SQLite data is durable across restarts; remove the local database file only when you intentionally want to reset local data.

## Test Report

See [TEST_REPORT.md](TEST_REPORT.md) for the recorded test/build results and covered behavior. Run `npm test` and `npm run build` to reproduce them.

## My AI Usage

I used **GitHub Copilot in VS Code** as an AI pair-programming tool during this assessment. I asked it to help shape the initial API and test structure, draft the booking-domain tests before implementation, implement the SQLite/Express and React flows, and diagnose failures from the test and build output. I reviewed the generated changes against the stated requirements and ran the backend tests and production frontend build; the failing date-range test led to an inclusive end-date correction.

AI assistance accelerated the initial scaffolding and gave me a quick feedback loop, but it does not replace understanding the concurrency, authorization, persistence, or UI decisions. I need to be able to explain why ticket updates are transactional, how cancellation restores capacity exactly once, how admin roles are enforced, and what the tests do and do not prove. I will review this account and add any additional AI tools or sessions I use before submitting.

The available VS Code session-start export and a copy of the visible conversation are in [`prompts/`](prompts/). The VS Code debug log available in this environment contains session metadata only, not the full chat or tool traffic; the manual transcript contains the visible user/assistant messages. Replace/add the official full export if your submission tooling provides one, and redact secrets or personal data only as the assessment permits.

## Scope and Follow-up

This kata implements booking records and their price snapshots; it does not integrate a payment processor. The app is designed for local development and assessment, not yet deployed. Production deployment should use HTTPS, a managed secret store, a restricted `CORS_ORIGIN`, backup/retention policies for SQLite or a managed relational database, and a formal operational review.
