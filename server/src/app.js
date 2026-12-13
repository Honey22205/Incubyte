const { randomUUID } = require('node:crypto');
const express = require('express');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { bookTickets, cancelBooking } = require('./booking-service.js');

const registrationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
});
const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});
const eventSchema = z.object({
  eventCode: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  venue: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60),
  startsAt: z.string().refine((value) => value.includes('T') && Number.isFinite(Date.parse(value)), 'A valid date and time are required.'),
  ticketPrice: z.number().finite().min(0),
  seatsAvailable: z.number().int().min(0),
});
const updateEventSchema = eventSchema.partial().refine((value) => Object.keys(value).length > 0, 'At least one event field is required.');
const ticketSchema = z.object({ tickets: z.unknown() });
const seatsSchema = z.object({ seats: z.number().int().min(1) });

function apiError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join(' ');
    throw apiError('VALIDATION_ERROR', message || 'Request validation failed.', 400);
  }
  return result.data;
}

function serializeEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    eventCode: row.event_code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    startsAt: row.starts_at,
    ticketPrice: row.ticket_price,
    seatsAvailable: row.seats_available,
    createdAt: row.created_at,
  };
}

function serializeBooking(row) {
  return {
    id: row.id,
    userId: row.user_id,
    eventId: row.event_id,
    tickets: row.tickets,
    totalPrice: row.total_price,
    bookedAt: row.booked_at,
    status: row.status,
    event: row.event_name === undefined ? undefined : {
      id: row.event_id,
      eventCode: row.event_code,
      name: row.event_name,
      venue: row.venue,
      category: row.category,
      startsAt: row.starts_at,
      ticketPrice: row.ticket_price,
    },
  };
}

function dateFilterBoundary(value, endOfDay = false) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`).toISOString();
  }
  return new Date(value).toISOString();
}

function createApp({ database, jwtSecret = process.env.JWT_SECRET, corsOrigin = process.env.CORS_ORIGIN || '*' }) {
  if (!database) throw new Error('A SQLite database instance is required.');
  if (!jwtSecret) throw new Error('JWT_SECRET must be configured before starting the API.');

  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((origin) => origin.trim()) }));
  app.use(express.json({ limit: '32kb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });

  function authenticate(req, _res, next) {
    const authorization = req.get('authorization') || '';
    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token) return next(apiError('UNAUTHORIZED', 'A valid bearer token is required.', 401));

    try {
      const claims = jwt.verify(token, jwtSecret);
      const user = database.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(claims.sub);
      if (!user) return next(apiError('UNAUTHORIZED', 'The account for this token no longer exists.', 401));
      req.user = user;
      return next();
    } catch (error) {
      if (error.status) return next(error);
      return next(apiError('UNAUTHORIZED', 'The bearer token is invalid or expired.', 401));
    }
  }

  function requireAdmin(req, _res, next) {
    if (req.user.role !== 'admin') return next(apiError('FORBIDDEN', 'Administrator access is required.', 403));
    return next();
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/register', authLimiter, (req, res, next) => {
    try {
      const input = parse(registrationSchema, req.body);
      const user = {
        id: randomUUID(),
        name: input.name,
        email: input.email.toLowerCase(),
        role: 'user',
      };
      database.prepare(`
        INSERT INTO users (id, name, email, password_hash, role, created_at)
        VALUES (?, ?, ?, ?, 'user', ?)
      `).run(user.id, user.name, user.email, bcrypt.hashSync(input.password, 12), new Date().toISOString());
      const token = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '2h' });
      return res.status(201).json({ user, token });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/auth/login', authLimiter, (req, res, next) => {
    try {
      const input = parse(loginSchema, req.body);
      const row = database.prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ? COLLATE NOCASE')
        .get(input.email);
      if (!row || !bcrypt.compareSync(input.password, row.password_hash)) {
        throw apiError('INVALID_CREDENTIALS', 'Email or password is incorrect.', 401);
      }
      const user = { id: row.id, name: row.name, email: row.email, role: row.role };
      const token = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '2h' });
      return res.json({ user, token });
    } catch (error) {
      return next(error);
    }
  });

  function listUpcomingEvents(filters = {}) {
    const clauses = ['starts_at > ?'];
    const values = [new Date().toISOString()];
    const searchText = filters.query || filters.name;
    if (searchText) {
      const term = `%${searchText.trim()}%`;
      clauses.push('(name LIKE ? COLLATE NOCASE OR venue LIKE ? COLLATE NOCASE OR category LIKE ? COLLATE NOCASE)');
      values.push(term, term, term);
    }
    if (filters.venue) {
      clauses.push('venue LIKE ? COLLATE NOCASE');
      values.push(`%${filters.venue.trim()}%`);
    }
    if (filters.category) {
      clauses.push('category = ? COLLATE NOCASE');
      values.push(filters.category.trim());
    }
    if (filters.startDate) {
      clauses.push('starts_at >= ?');
      values.push(dateFilterBoundary(filters.startDate));
    }
    if (filters.endDate) {
      clauses.push('starts_at <= ?');
      values.push(dateFilterBoundary(filters.endDate, true));
    }
    if (filters.minPrice !== undefined) {
      clauses.push('ticket_price >= ?');
      values.push(Number(filters.minPrice));
    }
    if (filters.maxPrice !== undefined) {
      clauses.push('ticket_price <= ?');
      values.push(Number(filters.maxPrice));
    }
    return database.prepare(`SELECT * FROM events WHERE ${clauses.join(' AND ')} ORDER BY starts_at ASC`)
      .all(...values).map(serializeEvent);
  }

  app.get('/api/events', (_req, res) => res.json({ events: listUpcomingEvents() }));
  app.get('/api/events/search', (req, res, next) => {
    try {
      const { startDate, endDate, minPrice, maxPrice } = req.query;
      for (const date of [startDate, endDate]) {
        if (date && !Number.isFinite(Date.parse(date))) throw apiError('VALIDATION_ERROR', 'Date filters must be valid dates.');
      }
      for (const price of [minPrice, maxPrice]) {
        if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
          throw apiError('VALIDATION_ERROR', 'Price filters must be non-negative numbers.');
        }
      }
      if (startDate && endDate && Date.parse(startDate) > Date.parse(endDate)) {
        throw apiError('VALIDATION_ERROR', 'The start date must not be after the end date.');
      }
      if (minPrice !== undefined && maxPrice !== undefined && Number(minPrice) > Number(maxPrice)) {
        throw apiError('VALIDATION_ERROR', 'The minimum price must not exceed the maximum price.');
      }
      return res.json({ events: listUpcomingEvents(req.query) });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/events/:id', (req, res, next) => {
    const row = database.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
    if (!row) return next(apiError('NOT_FOUND', 'Event not found.', 404));
    return res.json({ event: serializeEvent(row) });
  });

  app.post('/api/events', authenticate, requireAdmin, (req, res, next) => {
    try {
      const input = parse(eventSchema, req.body);
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      database.prepare(`
        INSERT INTO events (id, event_code, name, venue, category, starts_at, ticket_price, seats_available, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, input.eventCode, input.name, input.venue, input.category, new Date(input.startsAt).toISOString(), input.ticketPrice, input.seatsAvailable, createdAt);
      const event = database.prepare('SELECT * FROM events WHERE id = ?').get(id);
      return res.status(201).json({ event: serializeEvent(event) });
    } catch (error) {
      return next(error);
    }
  });

  app.put('/api/events/:id', authenticate, requireAdmin, (req, res, next) => {
    try {
      const input = parse(updateEventSchema, req.body);
      const existing = database.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
      if (!existing) throw apiError('NOT_FOUND', 'Event not found.', 404);
      const columns = {
        eventCode: 'event_code', name: 'name', venue: 'venue', category: 'category',
        startsAt: 'starts_at', ticketPrice: 'ticket_price', seatsAvailable: 'seats_available',
      };
      const entries = Object.entries(input).map(([key, value]) => [columns[key], key === 'startsAt' ? new Date(value).toISOString() : value]);
      database.prepare(`UPDATE events SET ${entries.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`)
        .run(...entries.map(([, value]) => value), req.params.id);
      const updated = database.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
      return res.json({ event: serializeEvent(updated) });
    } catch (error) {
      return next(error);
    }
  });

  app.delete('/api/events/:id', authenticate, requireAdmin, (req, res, next) => {
    try {
      const result = database.prepare('DELETE FROM events WHERE id = ?').run(req.params.id);
      if (!result.changes) throw apiError('NOT_FOUND', 'Event not found.', 404);
      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/events/:id/add-seats', authenticate, requireAdmin, (req, res, next) => {
    try {
      const { seats } = parse(seatsSchema, req.body);
      const update = database.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?').run(seats, req.params.id);
      if (!update.changes) throw apiError('NOT_FOUND', 'Event not found.', 404);
      const event = database.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
      return res.json({ event: serializeEvent(event) });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/events/:id/book', authenticate, (req, res, next) => {
    try {
      const { tickets } = parse(ticketSchema, req.body);
      if (!Number.isInteger(tickets) || tickets < 1) {
        throw apiError('INVALID_TICKET_COUNT', 'Tickets must be a whole number of at least 1.', 400);
      }
      const booking = database.transaction(() => {
        const row = database.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
        if (!row) throw apiError('NOT_FOUND', 'Event not found.', 404);
        const event = serializeEvent(row);
        const now = new Date();
        const decision = bookTickets({ event, userId: req.user.id, tickets, now });
        const changed = database.prepare(`
          UPDATE events SET seats_available = seats_available - ?
          WHERE id = ? AND seats_available >= ? AND starts_at > ?
        `).run(tickets, event.id, tickets, now.toISOString());
        if (!changed.changes) throw apiError('INSUFFICIENT_SEATS', 'The requested number of tickets exceeds available seats.', 409);
        const id = randomUUID();
        database.prepare(`
          INSERT INTO bookings (id, user_id, event_id, tickets, total_price, booked_at, status)
          VALUES (?, ?, ?, ?, ?, ?, 'confirmed')
        `).run(id, req.user.id, event.id, tickets, decision.booking.totalPrice, decision.booking.bookedAt);
        const saved = database.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
        return serializeBooking(saved);
      }).immediate();
      return res.status(201).json({ booking });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/bookings/me', authenticate, (req, res) => {
    const rows = database.prepare(`
      SELECT b.*, e.event_code, e.name AS event_name, e.venue, e.category, e.starts_at, e.ticket_price
      FROM bookings b JOIN events e ON e.id = b.event_id
      WHERE b.user_id = ? ORDER BY b.booked_at DESC
    `).all(req.user.id);
    return res.json({ bookings: rows.map(serializeBooking) });
  });

  app.post('/api/bookings/:id/cancel', authenticate, (req, res, next) => {
    try {
      const booking = database.transaction(() => {
        const row = database.prepare(`
          SELECT b.*, e.starts_at FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.id = ?
        `).get(req.params.id);
        if (!row) throw apiError('NOT_FOUND', 'Booking not found.', 404);
        const decision = cancelBooking({
          booking: { userId: row.user_id, tickets: row.tickets, status: row.status },
          userId: req.user.id,
          eventStartsAt: row.starts_at,
          now: new Date(),
        });
        const updated = database.prepare(`UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'`)
          .run(req.params.id);
        if (!updated.changes) throw apiError('ALREADY_CANCELLED', 'This booking has already been cancelled.', 409);
        database.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?')
          .run(decision.seatsToRestore, row.event_id);
        return database.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
      }).immediate();
      return res.json({ booking: serializeBooking(booking) });
    } catch (error) {
      return next(error);
    }
  });

  app.use((_req, _res, next) => next(apiError('NOT_FOUND', 'Route not found.', 404)));
  app.use((error, _req, res, _next) => {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      const emailConflict = error.message.includes('users.email');
      return res.status(409).json(emailConflict
        ? { code: 'EMAIL_TAKEN', error: 'An account with this email address already exists.' }
        : { code: 'EVENT_CODE_TAKEN', error: 'An event with this event code already exists.' });
    }
    if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return res.status(409).json({ code: 'EVENT_HAS_BOOKINGS', error: 'This event cannot be deleted because it has booking records.' });
    }
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    return res.status(status).json({
      code: error.code || 'INTERNAL_ERROR',
      error: status >= 500 ? 'An unexpected server error occurred.' : error.message,
    });
  });

  return app;
}

module.exports = { createApp };
