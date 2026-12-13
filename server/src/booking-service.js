function bookingError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

function bookTickets({ event, userId, tickets, now = new Date() }) {
  if (!Number.isInteger(tickets) || tickets < 1) {
    throw bookingError('INVALID_TICKET_COUNT', 'Tickets must be a whole number of at least 1.');
  }

  const bookingTime = new Date(now);
  if (new Date(event.startsAt) <= bookingTime) {
    throw bookingError('EVENT_STARTED', 'Tickets cannot be booked after the event has started.', 409);
  }

  if (tickets > event.seatsAvailable) {
    throw bookingError('INSUFFICIENT_SEATS', 'The requested number of tickets exceeds available seats.', 409);
  }

  return {
    booking: {
      userId,
      eventId: event.id,
      tickets,
      totalPrice: Number((event.ticketPrice * tickets).toFixed(2)),
      bookedAt: bookingTime.toISOString(),
      status: 'confirmed',
    },
    seatsAvailable: event.seatsAvailable - tickets,
  };
}

function cancelBooking({ booking, userId, eventStartsAt, now = new Date() }) {
  if (booking.userId !== userId) {
    throw bookingError('FORBIDDEN', 'You can only cancel your own bookings.', 403);
  }

  if (booking.status === 'cancelled') {
    throw bookingError('ALREADY_CANCELLED', 'This booking has already been cancelled.', 409);
  }

  if (new Date(eventStartsAt) <= new Date(now)) {
    throw bookingError('EVENT_STARTED', 'Bookings cannot be cancelled after the event has started.', 409);
  }

  return { status: 'cancelled', seatsToRestore: booking.tickets };
}

module.exports = { bookTickets, cancelBooking };
