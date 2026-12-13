const assert = require('node:assert/strict');
const test = require('node:test');

const { bookTickets, cancelBooking } = require('../src/booking-service.js');

const now = new Date('2030-04-01T10:00:00.000Z');
const event = {
  id: 'event-1',
  startsAt: '2030-04-02T18:00:00.000Z',
  ticketPrice: 42.5,
  seatsAvailable: 3,
};

function bookingRequest(tickets) {
  return { event, userId: 'user-1', tickets, now };
}

test('creates a confirmed booking and calculates the price at booking time', () => {
  const result = bookTickets(bookingRequest(2));

  assert.equal(result.booking.userId, 'user-1');
  assert.equal(result.booking.eventId, 'event-1');
  assert.equal(result.booking.tickets, 2);
  assert.equal(result.booking.totalPrice, 85);
  assert.equal(result.booking.bookedAt, now.toISOString());
  assert.equal(result.booking.status, 'confirmed');
  assert.equal(result.seatsAvailable, 1);
  assert.equal(event.seatsAvailable, 3);
});

test('rejects ticket counts that are not whole positive numbers without changing seats', () => {
  for (const tickets of [0, -1, 1.5, '2', NaN]) {
    assert.throws(
      () => bookTickets(bookingRequest(tickets)),
      { code: 'INVALID_TICKET_COUNT' },
    );
    assert.equal(event.seatsAvailable, 3);
  }
});

test('rejects a request beyond available capacity without changing seats', () => {
  assert.throws(
    () => bookTickets(bookingRequest(4)),
    { code: 'INSUFFICIENT_SEATS' },
  );
  assert.equal(event.seatsAvailable, 3);
});

test('rejects bookings for events that have started', () => {
  assert.throws(
    () => bookTickets({ ...bookingRequest(1), event: { ...event, startsAt: now.toISOString() } }),
    { code: 'EVENT_STARTED' },
  );
});

test('cancels a booking and returns its ticket count', () => {
  const result = cancelBooking({
    booking: { id: 'booking-1', userId: 'user-1', tickets: 2, status: 'confirmed' },
    userId: 'user-1',
    eventStartsAt: event.startsAt,
    now,
  });

  assert.equal(result.status, 'cancelled');
  assert.equal(result.seatsToRestore, 2);
});

test('rejects cancellation by another user, after the event starts, or twice', () => {
  const booking = { id: 'booking-1', userId: 'user-1', tickets: 2, status: 'confirmed' };

  assert.throws(
    () => cancelBooking({ booking, userId: 'user-2', eventStartsAt: event.startsAt, now }),
    { code: 'FORBIDDEN' },
  );
  assert.throws(
    () => cancelBooking({ booking, userId: 'user-1', eventStartsAt: now.toISOString(), now }),
    { code: 'EVENT_STARTED' },
  );
  assert.throws(
    () => cancelBooking({ booking: { ...booking, status: 'cancelled' }, userId: 'user-1', eventStartsAt: event.startsAt, now }),
    { code: 'ALREADY_CANCELLED' },
  );
});
