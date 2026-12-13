# Test Report

**Recorded:** 2026-12-13<br>
**Runtime:** Node.js 26.7.0, npm 11.19.0

## Results

- `npm test --workspace=server`: **17 passed, 0 failed**
- `npm run build --workspace=client`: **passed** (Vite production build)

## Backend Coverage

- Registration, login, and JWT-protected routes
- Duplicate email conflicts and admin-only event management
- Duplicate event-code conflicts on create and update
- Booking total-price snapshots, valid/invalid ticket counts, past-event rejection, and capacity boundaries
- Booking ownership, cancellation status/time rules, and seat restoration
- Concurrent attempts for the final seat (one succeeds; one receives a conflict)
- Event listing, text/category search, inclusive date filters, and price filters

## Notes

The test suite uses isolated temporary SQLite files and removes them after each API test.

## Browser Checks

Verified against the running local app using the integrated browser at 1440 px desktop and 390 px mobile widths:

- Loaded the three seeded event cards and confirmed the event images render.
- Registered a guest, booked two tickets ($76 total), and cancelled the booking.
- Signed in as the seeded admin, created an event, added three seats, and deleted the disposable test event.
- Confirmed the responsive event grid changes from three desktop columns to one mobile column and neither viewport has horizontal overflow.

Screenshots are saved in `screenshots/desktop.png` and `screenshots/mobile.png`.
