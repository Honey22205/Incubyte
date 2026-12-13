import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown, CircleUserRound, Compass, LogOut, Plus, Search, ShieldCheck, Ticket, X } from 'lucide-react';
import { api } from './api.js';
import { AuthModal, BookingCard, BookingModal, EventCard, EventFormModal, SeatsModal } from './components.jsx';

const emptyFilters = { query: '', category: '', venue: '', startDate: '', endDate: '', minPrice: '', maxPrice: '' };

function readSession() {
  try {
    return {
      token: localStorage.getItem('common-room-token') || '',
      user: JSON.parse(localStorage.getItem('common-room-user') || 'null'),
    };
  } catch {
    return { token: '', user: null };
  }
}

function App() {
  const session = readSession();
  const [token, setToken] = useState(session.token);
  const [user, setUser] = useState(session.user);
  const [view, setView] = useState('events');
  const [events, setEvents] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [eventsLoading, setEventsLoading] = useState(true);
  const [showAllBookings, setShowAllBookings] = useState(false);

  const isAdmin = user?.role === 'admin';
  const activeFilters = Object.entries(filters).filter(([, value]) => value.trim()).length;

  useEffect(() => {
    if (token && user) {
      localStorage.setItem('common-room-token', token);
      localStorage.setItem('common-room-user', JSON.stringify(user));
    } else {
      localStorage.removeItem('common-room-token');
      localStorage.removeItem('common-room-user');
    }
  }, [token, user]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value.trim()));
    setEventsLoading(true);
    api(`/events/search?${query}`, { signal: controller.signal })
      .then((result) => setEvents(result.events))
      .catch((error) => {
        if (error.name !== 'AbortError') setNotice(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setEventsLoading(false);
      });
    return () => controller.abort();
  }, [filters]);

  useEffect(() => {
    if (!token) {
      setBookings([]);
      return;
    }
    api('/bookings/me', { token })
      .then((result) => setBookings(result.bookings))
      .catch((error) => {
        if (error.status === 401) signOut();
        else setNotice(error.message);
      });
  }, [token]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function openDialog(nextDialog) {
    setDialogError('');
    setDialog(nextDialog);
  }

  function signOut() {
    setToken('');
    setUser(null);
    setView('events');
    setNotice('You have signed out.');
  }

  async function submitAuth(event) {
    event.preventDefault();
    setBusy(true);
    setDialogError('');
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries());
    try {
      const result = await api(`/auth/${authMode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(result.token);
      setUser(result.user);
      setDialog(null);
      setNotice(`Welcome${result.user.name ? `, ${result.user.name.split(' ')[0]}` : ''}.`);
    } catch (error) {
      setDialogError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitBooking(tickets) {
    setBusy(true);
    setDialogError('');
    try {
      const result = await api(`/events/${dialog.event.id}/book`, {
        method: 'POST',
        token,
        body: JSON.stringify({ tickets }),
      });
      setBookings((current) => [
        { ...result.booking, event: { ...dialog.event } },
        ...current,
      ]);
      setDialog(null);
      setNotice('Seats saved. See you there.');
      const updated = await api('/events/search');
      setEvents(updated.events);
    } catch (error) {
      setDialogError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelBooking(booking) {
    setBusy(true);
    try {
      const result = await api(`/bookings/${booking.id}/cancel`, { method: 'POST', token });
      setBookings((current) => current.map((item) => item.id === booking.id ? { ...item, ...result.booking } : item));
      const updated = await api('/events/search');
      setEvents(updated.events);
      setNotice('Booking cancelled. Your seats are back on sale.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveEvent(payload) {
    setBusy(true);
    setDialogError('');
    try {
      await api(dialog.event ? `/events/${dialog.event.id}` : '/events', {
        method: dialog.event ? 'PUT' : 'POST',
        token,
        body: JSON.stringify(payload),
      });
      setDialog(null);
      setNotice(dialog.event ? 'Event details updated.' : 'The event is on the calendar.');
      const updated = await api('/events/search');
      setEvents(updated.events);
    } catch (error) {
      setDialogError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function addSeats(seats) {
    setBusy(true);
    setDialogError('');
    try {
      await api(`/events/${dialog.event.id}/add-seats`, { method: 'POST', token, body: JSON.stringify({ seats }) });
      setDialog(null);
      setNotice(`${seats} seats added.`);
      const updated = await api('/events/search');
      setEvents(updated.events);
    } catch (error) {
      setDialogError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteEvent(event) {
    if (!window.confirm(`Delete “${event.name}”? This cannot be undone.`)) return;
    try {
      await api(`/events/${event.id}`, { method: 'DELETE', token });
      setEvents((current) => current.filter((item) => item.id !== event.id));
      setNotice('Event deleted.');
    } catch (error) {
      setNotice(error.message);
    }
  }

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  const visibleBookings = showAllBookings ? bookings : bookings.slice(0, 5);

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="wordmark" href="#home" onClick={(event) => { event.preventDefault(); setView('events'); }} aria-label="Common Room home">
          <span className="wordmark-symbol"><span /><span /><span /><span /></span>
          <span>common<br />room<span className="wordmark-period">.</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <button className={view === 'events' ? 'nav-link active' : 'nav-link'} type="button" onClick={() => setView('events')}><Compass size={15} /> Explore</button>
          <button className={view === 'bookings' ? 'nav-link active' : 'nav-link'} type="button" onClick={() => {
            if (!token) { setAuthMode('login'); openDialog({ type: 'auth' }); return; }
            setView('bookings');
          }}><Ticket size={15} /> My tickets{bookings.length > 0 && <span className="nav-count">{bookings.filter((booking) => booking.status === 'confirmed').length}</span>}</button>
        </nav>
        <div className="header-actions">
          {isAdmin && <button className="button button-dark admin-create" type="button" onClick={() => openDialog({ type: 'event', event: null })}><Plus size={15} /> Add event</button>}
          {user ? (
            <div className="account-control">
              <span className="account-avatar">{user.name?.slice(0, 1).toUpperCase() || <CircleUserRound size={17} />}</span>
              <span className="account-name">{user.name?.split(' ')[0]}{isAdmin && <small><ShieldCheck size={11} /> ADMIN</small>}</span>
              <button className="icon-button signout-button" type="button" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={16} /></button>
            </div>
          ) : <button className="button button-outline signin-button" type="button" onClick={() => { setAuthMode('login'); openDialog({ type: 'auth' }); }}>Sign in <ArrowUpRight size={15} /></button>}
        </div>
      </header>

      <main>
        <section className="intro-band">
          <div className="intro-copy">
            <p className="eyebrow"><span className="live-dot" /> YOUR CITY, OUT LOUD</p>
            <h1>Make room<br />for <em>something</em><br />good.</h1>
            <p className="intro-subtitle">Small rooms, big nights, and ideas that stay with you. Find your next reason to get out.</p>
            <button className="intro-jump" type="button" onClick={() => document.getElementById('event-list')?.scrollIntoView({ behavior: 'smooth' })}>See what’s on <ArrowDownRight size={17} /></button>
          </div>
          <div className="intro-art" aria-label="Event discovery illustration">
            <div className="art-topline"><span>FIELD NOTES / 01</span><span>OPEN LATE</span></div>
            <div className="art-circle"><div className="art-circle-inner"><span>GO</span><span>OUT</span></div></div>
            <span className="art-star star-one">✳</span><span className="art-star star-two">✳</span>
            <div className="art-bottomline"><span>GOOD THINGS HAPPEN<br />WHEN YOU SHOW UP.</span><span className="art-number">CR—026</span></div>
          </div>
          <div className="intro-index"><span>01</span><span className="index-rule" /><span>DISCOVER</span></div>
        </section>

        {view === 'events' ? (
          <section className="events-section" id="event-list">
            <div className="section-heading">
              <div><p className="eyebrow">THE CITY IS YOURS</p><h2>Coming up<span className="heading-period">.</span></h2></div>
              <div className="event-count"><span>{events.length.toString().padStart(2, '0')}</span> EVENTS<br />ON THE RADAR</div>
            </div>
            <div className="search-strip">
              <label className="search-field"><Search size={18} /><input type="search" value={filters.query} onChange={(event) => updateFilter('query', event.target.value)} placeholder="Artist, venue, or a feeling…" aria-label="Search events" /><kbd>↵</kbd></label>
              <label className="category-field"><span>TYPE</span><select value={filters.category} onChange={(event) => updateFilter('category', event.target.value)} aria-label="Filter by category"><option value="">All events</option><option value="concert">Concert</option><option value="conference">Conference</option><option value="sports">Sports</option><option value="theatre">Theatre</option><option value="comedy">Comedy</option><option value="community">Community</option></select><ChevronDown size={14} /></label>
              <button className={`filter-toggle ${filtersOpen ? 'selected' : ''}`} type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>Filters {activeFilters > (filters.category ? 1 : 0) && <span>{activeFilters - (filters.category ? 1 : 0)}</span>} <ChevronDown size={15} /></button>
            </div>
            {filtersOpen && (
              <div className="filter-panel">
                <label>Venue<input value={filters.venue} onChange={(event) => updateFilter('venue', event.target.value)} placeholder="Any venue" /></label>
                <label>From<input type="date" value={filters.startDate} onChange={(event) => updateFilter('startDate', event.target.value)} /></label>
                <label>Until<input type="date" value={filters.endDate} onChange={(event) => updateFilter('endDate', event.target.value)} /></label>
                <label>Price from<input type="number" min="0" value={filters.minPrice} onChange={(event) => updateFilter('minPrice', event.target.value)} placeholder="$0" /></label>
                <label>Price to<input type="number" min="0" value={filters.maxPrice} onChange={(event) => updateFilter('maxPrice', event.target.value)} placeholder="No limit" /></label>
                {activeFilters > 0 && <button type="button" className="clear-filters" onClick={() => setFilters(emptyFilters)}><X size={14} /> Clear all</button>}
              </div>
            )}
            {eventsLoading ? <div className="loading-state"><span className="loader-mark" /> Finding your next night out…</div> : events.length ? (
              <div className="event-grid">
                {events.map((event, index) => <EventCard key={event.id} event={event} index={index} onBook={(selectedEvent) => {
                  if (!token) { setAuthMode('login'); openDialog({ type: 'auth' }); return; }
                  openDialog({ type: 'booking', event: selectedEvent });
                }} isAdmin={isAdmin} onEdit={(selectedEvent) => openDialog({ type: 'event', event: selectedEvent })} onAddSeats={(selectedEvent) => openDialog({ type: 'seats', event: selectedEvent })} onDelete={deleteEvent} />)}
              </div>
            ) : (
              <div className="empty-state"><CalendarDays size={28} /><h3>Nothing on this wavelength.</h3><p>Try a different search or open up your filters.</p><button className="button button-outline" type="button" onClick={() => setFilters(emptyFilters)}>Clear filters <X size={15} /></button></div>
            )}
          </section>
        ) : (
          <section className="bookings-section">
            <div className="section-heading booking-heading">
              <div><p className="eyebrow">YOUR PLANS, IN ONE PLACE</p><h2>My tickets<span className="heading-period">.</span></h2></div>
              <button className="text-link" type="button" onClick={() => setView('events')}><Compass size={15} /> Find another event</button>
            </div>
            {bookings.length ? (
              <div className="booking-list">
                {visibleBookings.map((booking) => <BookingCard key={booking.id} booking={booking} canCancel={booking.status === 'confirmed' && new Date(booking.event?.startsAt).getTime() > Date.now()} busy={busy} onCancel={cancelBooking} />)}
                {bookings.length > 5 && <button className="show-more" type="button" onClick={() => setShowAllBookings((shown) => !shown)}>{showAllBookings ? 'Show fewer' : `Show all ${bookings.length} bookings`} <ChevronDown size={15} /></button>}
              </div>
            ) : (
              <div className="empty-state"><Ticket size={28} /><h3>Your calendar is wide open.</h3><p>Book a seat and it’ll show up here.</p><button className="button button-dark" type="button" onClick={() => setView('events')}><Compass size={15} /> Explore events</button></div>
            )}
          </section>
        )}
      </main>

      <footer className="site-footer"><a href="#home" onClick={(event) => { event.preventDefault(); setView('events'); }}>common room<span>.</span></a><span>GOOD THINGS HAPPEN WHEN YOU SHOW UP.</span><span>EST. FOR THE HERE & NOW</span></footer>

      {notice && <div className="toast" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} /></button></div>}
      {dialog?.type === 'auth' && <AuthModal mode={authMode} setMode={(mode) => { setAuthMode(mode); setDialogError(''); }} onSubmit={submitAuth} onClose={() => setDialog(null)} busy={busy} error={dialogError} />}
      {dialog?.type === 'booking' && <BookingModal event={dialog.event} onClose={() => setDialog(null)} onConfirm={submitBooking} busy={busy} error={dialogError} />}
      {dialog?.type === 'event' && <EventFormModal event={dialog.event} onClose={() => setDialog(null)} onSubmit={saveEvent} busy={busy} error={dialogError} />}
      {dialog?.type === 'seats' && <SeatsModal event={dialog.event} onClose={() => setDialog(null)} onSubmit={addSeats} busy={busy} error={dialogError} />}
    </div>
  );
}

export default App;
