import { useEffect, useState } from 'react';
import { CalendarDays, Check, Clock3, MapPin, Minus, Plus, Ticket, X } from 'lucide-react';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const eventImages = {
  concert: 'https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1100&q=85',
  conference: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1100&q=85',
  theatre: 'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=1100&q=85',
  sports: 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1100&q=85',
};

export function Modal({ title, eyebrow, onClose, children, className = '' }) {
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    document.body.classList.add('modal-open');
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('modal-open');
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal-panel ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2>{title}</h2>
          </div>
          <button className="icon-button modal-close" type="button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function EventCard({ event, index, onBook, isAdmin, onEdit, onAddSeats, onDelete }) {
  const startsAt = new Date(event.startsAt);
  const isPast = startsAt.getTime() <= Date.now();
  const soldOut = event.seatsAvailable < 1;
  const image = eventImages[event.category.toLowerCase()] || eventImages.conference;

  return (
    <article className="event-card" style={{ '--card-index': index }}>
      <div className="event-image-wrap">
        <img className="event-image" src={image} alt={`${event.category} event at ${event.venue}`} loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
        <span className="image-index">ROOM {String(index + 1).padStart(2, '0')}</span>
        <span className="category-tag">{event.category}</span>
        <span className="date-stamp">
          <b>{startsAt.toLocaleDateString('en-US', { day: '2-digit' })}</b>
          <small>{startsAt.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</small>
        </span>
      </div>
      <div className="event-card-content">
        <div className="event-info">
          <h3>{event.name}</h3>
          <p className="event-meta"><MapPin size={14} /> {event.venue}</p>
          <p className="event-meta"><Clock3 size={14} /> {startsAt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · {startsAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</p>
        </div>
        <div className="event-card-bottom">
          <div className="event-price"><strong>{currency.format(event.ticketPrice)}</strong><span> / ticket</span></div>
          <span className={`seat-count ${soldOut ? 'sold-out' : ''}`}>{soldOut ? 'Sold out' : `${event.seatsAvailable} left`}</span>
        </div>
        <div className="event-actions">
          <button className="button button-dark book-button" type="button" disabled={soldOut || isPast} onClick={() => onBook(event)}>
            <Ticket size={15} /> {soldOut ? 'Sold out' : isPast ? 'Event started' : 'Get tickets'}
          </button>
          {isAdmin && (
            <div className="admin-actions">
              <button type="button" title="Edit event" onClick={() => onEdit(event)}>Edit</button>
              <button type="button" title="Add seats" onClick={() => onAddSeats(event)}>+ seats</button>
              <button type="button" title="Delete event" onClick={() => onDelete(event)}>Delete</button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function BookingCard({ booking, canCancel, onCancel, busy }) {
  const event = booking.event;
  const date = event ? new Date(event.startsAt) : new Date(booking.bookedAt);
  return (
    <article className="booking-row">
      <div className="booking-date"><span>{date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</span><strong>{date.toLocaleDateString('en-US', { day: '2-digit' })}</strong></div>
      <div className="booking-details">
        <p className="eyebrow">{event?.eventCode || 'BOOKING'} · {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}</p>
        <h3>{event?.name || 'Event booking'}</h3>
        <p className="event-meta"><MapPin size={14} /> {event?.venue || 'Venue unavailable'}</p>
      </div>
      <div className="booking-total"><span>Total paid</span><strong>{currency.format(booking.totalPrice)}</strong></div>
      <div className="booking-status-actions">
        <span className={`status-tag ${booking.status}`}>{booking.status}</span>
        {canCancel && <button className="button button-outline cancel-button" type="button" disabled={busy} onClick={() => onCancel(booking)}><X size={14} /> Cancel</button>}
      </div>
    </article>
  );
}

export function AuthModal({ mode, setMode, onSubmit, onClose, busy, error }) {
  const registering = mode === 'register';
  return (
    <Modal title={registering ? 'Join the room.' : 'Good to see you.'} eyebrow="YOUR ACCOUNT" onClose={onClose} className="auth-modal">
      <p className="modal-copy">{registering ? 'Create an account to save your seat.' : 'Sign in to pick up where you left off.'}</p>
      <form className="stacked-form" onSubmit={onSubmit}>
        {registering && <label>Your name<input name="name" autoComplete="name" minLength="2" maxLength="100" required /></label>}
        <label>Email address<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
        <label>Password<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 10 : 1} maxLength="128" required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-coral form-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'} <Check size={16} /></button>
      </form>
      <p className="switch-auth">{registering ? 'Already have a pass?' : 'New around here?'} <button type="button" onClick={() => setMode(registering ? 'login' : 'register')}>{registering ? 'Sign in' : 'Create an account'}</button></p>
    </Modal>
  );
}

export function BookingModal({ event, onClose, onConfirm, busy, error }) {
  const [tickets, setTickets] = useState(1);
  return (
    <Modal title="Make it a date." eyebrow="RESERVE YOUR SEATS" onClose={onClose} className="booking-modal">
      <div className="booking-event-summary">
        <p>{event.eventCode} · {event.category}</p>
        <h3>{event.name}</h3>
        <span>{event.venue} · {new Date(event.startsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</span>
      </div>
      <div className="ticket-selector">
        <div><strong>Tickets</strong><span>{event.seatsAvailable} available</span></div>
        <div className="stepper">
          <button type="button" aria-label="Remove one ticket" disabled={tickets <= 1} onClick={() => setTickets((count) => count - 1)}><Minus size={16} /></button>
          <output aria-live="polite">{tickets}</output>
          <button type="button" aria-label="Add one ticket" disabled={tickets >= event.seatsAvailable} onClick={() => setTickets((count) => count + 1)}><Plus size={16} /></button>
        </div>
      </div>
      <div className="booking-total-line"><span>Total</span><strong>{currency.format(event.ticketPrice * tickets)}</strong></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-coral form-submit" type="button" disabled={busy} onClick={() => onConfirm(tickets)}>{busy ? 'Saving your seats…' : 'Confirm booking'} <Ticket size={16} /></button>
    </Modal>
  );
}

export function EventFormModal({ event, onClose, onSubmit, busy, error }) {
  const localDateValue = (value) => {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const [startsAt, setStartsAt] = useState(localDateValue(event?.startsAt));

  return (
    <Modal title={event ? 'Edit the details.' : 'Put it on the calendar.'} eyebrow="EVENT MANAGER" onClose={onClose} className="event-form-modal">
      <form className="stacked-form form-grid" onSubmit={(submitEvent) => {
        submitEvent.preventDefault();
        const formData = new FormData(submitEvent.currentTarget);
        onSubmit({
          eventCode: formData.get('eventCode'),
          name: formData.get('name'),
          venue: formData.get('venue'),
          category: formData.get('category'),
          startsAt: new Date(startsAt).toISOString(),
          ticketPrice: Number(formData.get('ticketPrice')),
          seatsAvailable: Number(formData.get('seatsAvailable')),
        });
      }}>
        <label>Event code<input name="eventCode" defaultValue={event?.eventCode} minLength="2" maxLength="40" required /></label>
        <label>Event name<input name="name" defaultValue={event?.name} minLength="2" maxLength="160" required /></label>
        <label>Venue<input name="venue" defaultValue={event?.venue} minLength="2" maxLength="160" required /></label>
        <label>Category<select name="category" defaultValue={event?.category || 'concert'}>{['concert', 'conference', 'sports', 'theatre', 'comedy', 'community'].map((category) => <option key={category} value={category}>{category[0].toUpperCase() + category.slice(1)}</option>)}</select></label>
        <label className="form-wide">Date & time<input type="datetime-local" value={startsAt} onChange={(change) => setStartsAt(change.target.value)} required /></label>
        <label>Ticket price<input name="ticketPrice" type="number" min="0" step="0.01" defaultValue={event?.ticketPrice ?? 25} required /></label>
        <label>Available seats<input name="seatsAvailable" type="number" min="0" step="1" defaultValue={event?.seatsAvailable ?? 50} required /></label>
        {error && <p className="form-error form-wide" role="alert">{error}</p>}
        <button className="button button-coral form-submit form-wide" type="submit" disabled={busy}>{busy ? 'Saving…' : event ? 'Save changes' : 'Create event'} <Check size={16} /></button>
      </form>
    </Modal>
  );
}

export function SeatsModal({ event, onClose, onSubmit, busy, error }) {
  const [seats, setSeats] = useState(20);
  return (
    <Modal title="Make a little more room." eyebrow={event.eventCode} onClose={onClose} className="seats-modal">
      <p className="modal-copy">Add seats to <strong>{event.name}</strong>.</p>
      <form className="stacked-form" onSubmit={(submitEvent) => { submitEvent.preventDefault(); onSubmit(seats); }}>
        <label>Seats to add<input type="number" min="1" step="1" value={seats} onChange={(change) => setSeats(Number(change.target.value))} required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-coral form-submit" type="submit" disabled={busy}>Add seats <Plus size={16} /></button>
      </form>
    </Modal>
  );
}
