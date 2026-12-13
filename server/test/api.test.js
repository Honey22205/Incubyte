const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const request = require('supertest');
const { createApp } = require('../src/app.js');
const { createDatabase, seedAdmin } = require('../src/database.js');

const adminCredentials = { email: 'admin@example.test', password: 'Admin-password-2030' };
let directory;
let database;
let app;
let adminToken;

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketing-api-'));
  database = createDatabase(path.join(directory, 'test.sqlite'));
  seedAdmin(database, adminCredentials);
  app = createApp({ database, jwtSecret: 'test-secret-with-enough-entropy-2030' });
  const response = await request(app).post('/api/auth/login').send(adminCredentials);
  assert.equal(response.status, 200);
  adminToken = response.body.token;
});

afterEach(() => {
  database.close();
  fs.rmSync(directory, { recursive: true, force: true });
});

async function register(email = 'guest@example.test') {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test Guest', email, password: 'Guest-password-2030' });
  assert.equal(response.status, 201);
  return response.body.token;
}

function eventPayload(overrides = {}) {
  return {
    eventCode: 'EVT-2030-01',
    name: 'Spring Sessions',
    venue: 'Foundry Hall',
    category: 'concert',
    startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    ticketPrice: 42.5,
    seatsAvailable: 4,
    ...overrides,
  };
}

async function createEvent(overrides = {}) {
  return request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(eventPayload(overrides));
}

test('registers and logs in users with token-based authentication', async () => {
  const token = await register();
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: 'guest@example.test', password: 'Guest-password-2030' });

  assert.equal(response.status, 200);
  assert.equal(typeof token, 'string');
  assert.equal(response.body.user.role, 'user');
  assert.equal(typeof response.body.token, 'string');
});

test('rejects duplicate email addresses with a clear conflict response', async () => {
  await register('duplicate@example.test');
  const duplicate = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Another Guest', email: 'DUPLICATE@example.test', password: 'Guest-password-2030' });

  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'EMAIL_TAKEN');
  assert.match(duplicate.body.error, /email/i);
});

test('protects booking routes and restricts event administration to admins', async () => {
  const unauthenticated = await request(app).post('/api/events/some-event/book').send({ tickets: 1 });
  const userToken = await register();
  const forbidden = await request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${userToken}`)
    .send(eventPayload());

  assert.equal(unauthenticated.status, 401);
  assert.equal(forbidden.status, 403);
});

test('rejects duplicate event codes with a clear conflict response', async () => {
  const first = await createEvent();
  const second = await createEvent({ eventCode: 'EVT-2030-02', name: 'Another Event' });
  const duplicate = await createEvent({ name: 'Duplicate Create' });
  const duplicateUpdate = await request(app)
    .put(`/api/events/${second.body.event.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ eventCode: first.body.event.eventCode });

  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'EVENT_CODE_TAKEN');
  assert.match(duplicate.body.error, /event code/i);
  assert.equal(duplicateUpdate.status, 409);
  assert.equal(duplicateUpdate.body.code, 'EVENT_CODE_TAKEN');
});

test('books tickets, lists the booking, cancels it, and restores event capacity', async () => {
  const userToken = await register();
  const created = await createEvent();
  const eventId = created.body.event.id;
  const bookingResponse = await request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', `Bearer ${userToken}`)
    .send({ tickets: 2 });
  const bookings = await request(app)
    .get('/api/bookings/me')
    .set('Authorization', `Bearer ${userToken}`);
  const cancellation = await request(app)
    .post(`/api/bookings/${bookingResponse.body.booking.id}/cancel`)
    .set('Authorization', `Bearer ${userToken}`);
  const eventList = await request(app).get('/api/events');
  const cancelledAgain = await request(app)
    .post(`/api/bookings/${bookingResponse.body.booking.id}/cancel`)
    .set('Authorization', `Bearer ${userToken}`);

  assert.equal(bookingResponse.status, 201);
  assert.equal(bookingResponse.body.booking.totalPrice, 85);
  assert.equal(bookings.body.bookings[0].tickets, 2);
  assert.equal(cancellation.status, 200);
  assert.equal(cancellation.body.booking.status, 'cancelled');
  assert.equal(eventList.body.events.find((event) => event.id === eventId).seatsAvailable, 4);
  assert.equal(cancelledAgain.status, 409);
});

test('rejects invalid ticket requests without reducing event capacity', async () => {
  const userToken = await register();
  const created = await createEvent();
  const invalid = await request(app)
    .post(`/api/events/${created.body.event.id}/book`)
    .set('Authorization', `Bearer ${userToken}`)
    .send({ tickets: 1.5 });
  const overCapacity = await request(app)
    .post(`/api/events/${created.body.event.id}/book`)
    .set('Authorization', `Bearer ${userToken}`)
    .send({ tickets: 5 });
  const eventList = await request(app).get('/api/events');

  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, 'INVALID_TICKET_COUNT');
  assert.equal(overCapacity.status, 409);
  assert.equal(overCapacity.body.code, 'INSUFFICIENT_SEATS');
  assert.equal(eventList.body.events.find((event) => event.id === created.body.event.id).seatsAvailable, 4);
});

test('allows admins to update events, add seats, and delete an unbooked event', async () => {
  const created = await createEvent();
  const id = created.body.event.id;
  const updated = await request(app)
    .put(`/api/events/${id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Spring Sessions Extended', ticketPrice: 55 });
  const addedSeats = await request(app)
    .post(`/api/events/${id}/add-seats`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ seats: 6 });
  const deleted = await request(app)
    .delete(`/api/events/${id}`)
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(updated.status, 200);
  assert.equal(updated.body.event.name, 'Spring Sessions Extended');
  assert.equal(addedSeats.body.event.seatsAvailable, 10);
  assert.equal(deleted.status, 204);
  assert.equal((await request(app).get(`/api/events/${id}`)).status, 404);
});

test('does not allow another user to cancel a booking', async () => {
  const ownerToken = await register('owner@example.test');
  const otherToken = await register('other@example.test');
  const created = await createEvent();
  const booking = await request(app)
    .post(`/api/events/${created.body.event.id}/book`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ tickets: 1 });
  const cancellation = await request(app)
    .post(`/api/bookings/${booking.body.booking.id}/cancel`)
    .set('Authorization', `Bearer ${otherToken}`);

  assert.equal(cancellation.status, 403);
  assert.equal(cancellation.body.code, 'FORBIDDEN');
  assert.equal((await request(app).get('/api/events')).body.events[0].seatsAvailable, 3);
});

test('serializes competing bookings for the final seat', async () => {
  const firstUser = await register('first@example.test');
  const secondUser = await register('second@example.test');
  const created = await createEvent({ seatsAvailable: 1 });
  const responses = await Promise.all([firstUser, secondUser].map((token) => request(app)
    .post(`/api/events/${created.body.event.id}/book`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tickets: 1 })));
  const statuses = responses.map((response) => response.status).sort();

  assert.deepEqual(statuses, [201, 409]);
  assert.equal((await request(app).get('/api/events')).body.events.find((event) => event.id === created.body.event.id).seatsAvailable, 0);
});

test('applies inclusive date ranges and price ranges when searching events', async () => {
  const eventDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  eventDate.setHours(19, 30, 0, 0);
  await createEvent({ startsAt: eventDate.toISOString(), ticketPrice: 45 });
  await createEvent({ eventCode: 'EVT-2030-02', startsAt: eventDate.toISOString(), ticketPrice: 95 });

  const response = await request(app).get(`/api/events/search?startDate=${eventDate.toISOString().slice(0, 10)}&endDate=${eventDate.toISOString().slice(0, 10)}&minPrice=40&maxPrice=50`);

  assert.equal(response.status, 200);
  assert.equal(response.body.events.length, 1);
  assert.equal(response.body.events[0].ticketPrice, 45);
});

test('searches upcoming events by text and category', async () => {
  await createEvent();
  await createEvent({ eventCode: 'EVT-2030-02', name: 'Design Forum', category: 'conference' });

  const response = await request(app).get('/api/events/search?query=spring&category=concert');

  assert.equal(response.status, 200);
  assert.equal(response.body.events.length, 1);
  assert.equal(response.body.events[0].eventCode, 'EVT-2030-01');
});
