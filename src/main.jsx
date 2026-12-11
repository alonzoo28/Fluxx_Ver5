import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API = '/api';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const orderStatuses = ['Requested', 'Confirmed', 'Returned', 'Cancelled'];
const equipmentCategories = ['Mirrorless', 'DSLR', 'Video', 'Lighting', 'Audio', 'Lens', 'Accessories'];

const money = (value) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 0,
  }).format(value || 0);

async function request(path, options = {}) {
  const token = localStorage.getItem('torres-camera-token');
  const response = await fetch(API + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || 'Could not complete the request.');
  return body;
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Choose an image file.'));
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return reject(new Error('Choose a JPG, PNG, or WebP image.'));
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return reject(new Error('Images must be 5 MB or smaller.'));
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function App() {
  const [items, setItems] = useState([]);
  const [catalogError, setCatalogError] = useState(false);
  const [filter, setFilter] = useState('All gear');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(() =>
    localStorage.getItem('torres-camera-token') ? 'shop' : 'landing',
  );
  const [authMode, setAuthMode] = useState('login');
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('fluxx-theme') || 'light');
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('torres-camera-user') || 'null');
    } catch {
      return null;
    }
  });
  const [rentals, setRentals] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerForm, setCustomerForm] = useState({});
  const [resetForm, setResetForm] = useState({});
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [paymentPreview, setPaymentPreview] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [orderFilter, setOrderFilter] = useState('All');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({});
  const [bookForm, setBookForm] = useState({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    startDate: '',
    endDate: '',
    paymentProofImage: '',
  });
  const [rental, setRental] = useState(null);
  const admin = user?.role === 'admin';

  function toggleTheme() {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      localStorage.setItem('fluxx-theme', next);
      return next;
    });
  }

  async function loadItems() {
    try {
      const result = await request('/equipment');
      setItems(result.data || []);
      setCatalogError(false);
    } catch {
      setCatalogError(true);
    }
  }

  useEffect(() => {
    loadItems();
    if (localStorage.getItem('torres-camera-token')) {
      request('/auth/me')
        .then((result) => {
          setUser(result.user);
          setPage('shop');
          if (result.user.mustChangePassword) setDialog({ type: 'change-password' });
        })
        .catch(() => {
          localStorage.removeItem('torres-camera-token');
          localStorage.removeItem('torres-camera-user');
          setUser(null);
          setPage('landing');
        });
    }
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const categories = ['All gear', ...new Set(items.map((item) => item.category))];
  const visible = useMemo(
    () =>
      items.filter(
        (item) =>
          (filter === 'All gear' || item.category === filter) &&
          [item.name, item.brand, item.category]
            .join(' ')
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [items, filter, search],
  );
  const visibleRentals = useMemo(
    () =>
      orderFilter === 'All'
        ? rentals
        : rentals.filter((order) => order.status === orderFilter),
    [rentals, orderFilter],
  );

  const setField = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));

  function handleInvalidInput(event) {
    event.preventDefault();
    setToast(event.target.validationMessage || 'Please check the highlighted information.');
    event.target.focus();
  }

  async function handleImageUpload(event, field) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const imageData = await readImageFile(file);
      if (field === 'paymentProofImage') {
        setBookForm((current) => ({ ...current, paymentProofImage: imageData }));
        setToast('Payment picture selected and ready.');
      } else {
        setField(field, imageData);
        setToast('Equipment photo selected and ready.');
      }
    } catch (error) {
      input.value = '';
      if (field === 'paymentProofImage') {
        setBookForm((current) => ({ ...current, paymentProofImage: '' }));
      } else {
        setField(field, '');
      }
      setToast(error.message);
    }
  }

  function openEquipmentForm(item = {}) {
    setForm(item);
    setDialog({ type: 'equipment' });
  }

  function openRentalForm(item) {
    setRental(item);
    setBookForm({
      customerName: user?.name || '',
      customerPhone: '',
      customerAddress: '',
      startDate: '',
      endDate: '',
      paymentProofImage: '',
    });
    setDialog({ type: 'booking' });
  }

  async function showRentals() {
    try {
      const result = await request('/rentals');
      setRentals(result.data || []);
      setOrderFilter('All');
      setDialog({ type: admin ? 'orders' : 'my-rentals' });
    } catch (error) {
      setToast(error.message);
    }
  }

  async function changeRentalStatus(id, status) {
    try {
      await request('/rentals/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const result = await request('/rentals');
      setRentals(result.data || []);
      await loadItems();
      setToast('Order status updated.');
    } catch (error) {
      setToast(error.message);
    }
  }

  async function showCustomers() {
    try { const result = await request('/customers'); setCustomers(result.data || []); setDialog({ type: 'customers' }); }
    catch (error) { setToast(error.message); }
  }

  async function saveCustomer(event) {
    event.preventDefault(); setBusy(true);
    try {
      await request('/customers/' + customerForm.id, { method: 'PUT', body: JSON.stringify(customerForm) });
      setCustomers((current) => current.map((entry) => entry.id === customerForm.id ? { ...entry, name: customerForm.name, email: customerForm.email } : entry));
      setDialog({ type: 'customers' }); setToast('Customer details updated in MongoDB.');
    } catch (error) { setToast(error.message); }
    finally { setBusy(false); }
  }

  async function resetAccountPassword(event) {
    event.preventDefault(); setBusy(true);
    try {
      await request('/customers/' + resetForm.id + '/reset-password', { method: 'POST', body: JSON.stringify(resetForm) });
      setDialog({ type: 'customers' }); setToast('Temporary password saved. The account must change it after sign-in.');
    } catch (error) { setToast(error.message); }
    finally { setBusy(false); }
  }

  async function changeOwnPassword(event) {
    event.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) { setToast('The new passwords do not match.'); return; }
    setBusy(true);
    try {
      await request('/auth/change-password', { method: 'POST', body: JSON.stringify(passwordForm) });
      setUser((current) => ({ ...current, mustChangePassword: false })); setDialog(null);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' }); setToast('Password changed successfully.');
    } catch (error) { setToast(error.message); }
    finally { setBusy(false); }
  }

  async function deleteCustomer(customer) {
    setAdminConfirmPassword('');
    setConfirmAction({ type: 'customer', target: customer });
  }

  async function runConfirmedDelete() {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction.type === 'customer') {
        const customer = confirmAction.target;
        await request('/customers/' + customer.id, { method: 'DELETE', body: JSON.stringify({ adminPassword: adminConfirmPassword }) });
        setCustomers((current) => current.filter((entry) => entry.id !== customer.id));
        setToast('Customer deleted. Rental history was kept.');
      } else {
        const item = confirmAction.target;
        await request('/equipment/' + (item._id || item.id), { method: 'DELETE' });
        await loadItems();
        setToast('Equipment removed from the catalog.');
      }
      setConfirmAction(null);
      setAdminConfirmPassword('');
    } catch (error) { setToast(error.message); }
    finally { setBusy(false); }
  }

  async function saveEquipment(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const editing = Boolean(form._id || form.id);
      const id = form._id || form.id;
      const payload = {
        name: form.name,
        brand: form.brand,
        category: form.category,
        description: form.description,
        pricePerDay: Number(form.pricePerDay),
        stock: Number(form.stock),
        badge: form.badge || 'Available',
        color: form.color || 'sage',
        icon: form.icon || '📷',
        imageData: form.imageData || '',
      };
      await request(editing ? '/equipment/' + id : '/equipment', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      await loadItems();
      setDialog(result.user.mustChangePassword ? { type: 'change-password' } : null);
      setToast(editing ? 'Equipment updated.' : 'Equipment added.');
    } catch (error) {
      setToast(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteEquipment(item) {
    setConfirmAction({ type: 'equipment', target: item });
  }

  async function submitRental(event) {
    event.preventDefault();
    if (!bookForm.paymentProofImage) {
      setToast('Choose a payment confirmation picture before sending your rental request.');
      return;
    }
    setBusy(true);
    try {
      await request('/rentals', {
        method: 'POST',
        body: JSON.stringify({
          ...bookForm,
          equipmentId: rental._id || rental.id,
        }),
      });
      setDialog(null);
      setToast('Rental request sent. Payment proof is awaiting review.');
      setRental(null);
      setBookForm({
        customerName: '',
        customerPhone: '',
        customerAddress: '',
        startDate: '',
        endDate: '',
        paymentProofImage: '',
      });
    } catch (error) {
      setToast(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function authenticate(event, mode) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const result = await request(
        '/auth/' + (mode === 'signup' ? 'signup' : 'login'),
        {
          method: 'POST',
          body: JSON.stringify({
            name: data.get('name'),
            email: data.get('email'),
            password: data.get('password'),
          }),
        },
      );
      localStorage.setItem('torres-camera-token', result.token);
      localStorage.setItem('torres-camera-user', JSON.stringify(result.user));
      setUser(result.user);
      setPage('shop');
      setDialog(null);
      setToast(
        mode === 'signup'
          ? 'Your account is ready.'
          : 'Welcome back, ' + result.user.name + '.',
      );
    } catch (error) {
      setToast(error.message);
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem('torres-camera-token');
    localStorage.removeItem('torres-camera-user');
    setUser(null);
    setRentals([]);
    setDialog(null);
    setAuthMode('login');
    setPage('landing');
    setToast('You have signed out.');
  }

  function renderOrderCard(order) {
    return (
      <article className="order-card" key={order._id}>
        <div className="order-card-heading">
          <div>
            <span className="order-equipment-label">Equipment</span>
            <h4>{order.equipmentName}</h4>
          </div>
          <span className={'status-badge status-' + order.status.toLowerCase()}>
            {order.status}
          </span>
        </div>

        <div className="order-details-grid">
          <div><span>Customer</span><strong>{order.customerName}</strong></div>
          <div><span>Email</span><strong>{order.customerEmail}</strong></div>
          <div><span>Phone</span><strong>{order.customerPhone || 'Not provided'}</strong></div>
          <div>
            <span>Rental dates</span>
            <strong>{order.startDate} to {order.endDate}</strong>
          </div>
          <div className="order-address">
            <span>Address</span>
            <strong>{order.customerAddress || 'Not provided'}</strong>
          </div>
          <div><span>Total</span><strong>{money(order.totalAmount)}</strong></div>
        </div>

        {order.paymentProofImage && (
          <button
            type="button"
            className="payment-proof-link"
            onClick={() => setPaymentPreview({ image: order.paymentProofImage, customer: order.customerName, equipment: order.equipmentName })}
          >
            <img
              src={order.paymentProofImage}
              alt={'Payment proof for ' + order.equipmentName}
            />
            <span>View payment</span>
          </button>
        )}

        {admin && (
          <label className="order-status-control">
            Update order status
            <select
              value={order.status}
              onChange={(event) =>
                changeRentalStatus(order._id, event.target.value)
              }
            >
              {orderStatuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
        )}
      </article>
    );
  }

  if (page === 'landing' || !user) {
    return (
      <div className="landing-page" data-theme={theme}>
        <header className="landing-header">
          <a className="brand brand-large" href="#top">
            <span className="brand-mark">F</span>
            <span className="brand-name">Fluxx</span>
          </a>
          <div className="landing-header-actions">
            <span className="landing-header-caption">Camera rentals for your next idea</span>
            <button className="theme-toggle" type="button" onClick={toggleTheme} aria-pressed={theme === 'dark'}>
              <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
          </div>
        </header>

        <main className="landing-layout" id="top">
          <section className="landing-story">
            <span className="eyebrow landing-eyebrow">FRAME THE MOMENT</span>
            <h1>Find your next<br /><em>point of view.</em></h1>
            <p className="landing-lede">
              The right camera changes what you can create. Browse the collection,
              choose your dates, and make your next project happen.
            </p>

            <div className="landing-feature-grid">
              <article className="landing-feature">
                <span className="feature-icon">▣</span>
                <div><strong>Camera gear</strong><small>Find equipment for your shoot.</small></div>
              </article>
              <article className="landing-feature">
                <span className="feature-icon">↗</span>
                <div><strong>Simple requests</strong><small>Choose dates and send your request.</small></div>
              </article>
              <article className="landing-feature landing-feature-wide">
                <span className="feature-icon">✓</span>
                <div><strong>Track your rentals</strong><small>Check request status from your account.</small></div>
              </article>
            </div>

            <div className="landing-art">
              <img className="landing-camera-photo" src="https://images.unsplash.com/photo-1654701502319-344c0d50677f?auto=format&fit=crop&w=1200&q=85" alt="Mirrorless camera on a wooden table" />
              <span className="landing-art-word">FLUXX / RENTAL STUDIO</span>
              <a className="landing-art-number" href="https://unsplash.com/photos/a-camera-sitting-on-top-of-a-wooden-table-mPEBdyZO5Kg" target="_blank" rel="noreferrer">Photo by Fath on Unsplash</a>
            </div>
          </section>

          <section className="auth-card" aria-label="Account access">
            <div className="auth-card-top">
              <span className="auth-kicker">{authMode === 'login' ? 'YOUR ACCOUNT' : 'GET STARTED'}</span>
              <span className="auth-mark">F</span>
            </div>
            <h2>{authMode === 'forgot' ? 'Reset your password' : authMode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="auth-subtitle">
              {authMode === 'forgot' ? 'Password recovery is handled securely by a Fluxx administrator.' : authMode === 'login'
                ? 'Sign in to browse and request camera gear.'
                : 'Join Fluxx to request equipment and track rentals.'}
            </p>

            {authMode === 'forgot' ? (
              <div className="forgot-panel"><p>Ask your Fluxx administrator to reset your account from <strong>Manage accounts</strong>. They will give you a temporary password, which you must change after signing in. If you are the only administrator, ask the system owner to restore your account.</p><button className="button button-primary button-wide" onClick={() => setAuthMode('login')}>Back to sign in</button></div>
            ) : <>
            <div className="auth-switch" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'login'}
                className={authMode === 'login' ? 'active' : ''}
                onClick={() => setAuthMode('login')}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'signup'}
                className={authMode === 'signup' ? 'active' : ''}
                onClick={() => setAuthMode('signup')}
              >
                Create account
              </button>
            </div>

            <form className="form auth-form" onSubmit={(event) => authenticate(event, authMode)} onInvalid={handleInvalidInput}>
              {authMode === 'signup' && (
                <label>
                  Full name
                  <input name="name" type="text" required maxLength="100" autoComplete="name" placeholder="Your name" />
                </label>
              )}
              <label>
                Email address
                <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  minLength="8"
                  required
                  autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                  placeholder="At least 8 characters"
                />
              </label>
              <button type="submit" className="button button-primary button-wide" disabled={busy}>
                <span>
                  {busy ? 'Please wait…' : authMode === 'signup' ? 'Create account' : 'Sign in'}
                </span>
                <span aria-hidden="true">→</span>
              </button>
            </form>
            {authMode === 'login' && <button type="button" className="forgot-link" onClick={() => setAuthMode('forgot')}>Forgot password?</button>}
            <p className="auth-footnote">Customer and administrator accounts sign in here.</p>
            </>}
          </section>
        </main>

        {toast && <div className="toast" role="alert"><span className="toast-icon" aria-hidden="true">!</span>{toast}</div>}
      </div>
    );
  }

  return (
    <div className="shop-page" data-theme={theme}>
      <div className="topline">
        <span>FLUXX CAMERA RENTALS</span>
        <span>Good gear for the moments that matter</span>
      </div>

      <header className="header">
        <a className="brand" href="#home">
          <span className="brand-mark">F</span><span className="brand-name">Fluxx</span>
        </a>
        <nav>
          <a href="#catalog">Explore gear</a>
          <a href="#how">How it works</a>
          <a href="#about">About</a>
        </nav>
        <div className="header-actions">
          <button className="button button-outline theme-toggle" type="button" onClick={toggleTheme} aria-pressed={theme === 'dark'}>
            <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>{theme === 'dark' ? 'Light' : 'Dark'} mode
          </button>
          {admin && <span className="administrator-label"><span>✦</span> Administrator</span>}
          {admin && <button className="button button-soft" onClick={showCustomers}>Manage accounts</button>}
          <button className="button button-outline" onClick={() => { setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' }); setDialog({ type: 'change-password' }); }}>Change password</button>
          <button className="button button-soft" onClick={showRentals}>
            <span aria-hidden="true">{admin ? '▤' : '▣'}</span>
            {admin ? 'Manage orders' : 'My rentals'}
          </button>
          <span className="signed-in">Hi, {user.name}</span>
          <button className="button button-outline" onClick={logout}>
            <span aria-hidden="true">↪</span> Log out
          </button>
        </div>
      </header>

      <main id="home">
        <section className="hero shop-hero">
          <div className="hero-copy">
            <p className="eyebrow"><span /> YOUR NEXT SHOT STARTS HERE</p>
            <h1>Make room<br />for <em>the moment.</em></h1>
            <p className="hero-text">
              Camera gear for stories worth telling. Pick your kit, choose your
              dates, and make something memorable.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#catalog">
                <span aria-hidden="true">▣</span> Explore the gear
              </a>
              <a className="button button-text" href="#how">
                How renting works <span aria-hidden="true">↓</span>
              </a>
            </div>
            <div className="hero-points">
              <span><b>01</b> Choose your gear</span>
              <span><b>02</b> Send a request</span>
              <span><b>03</b> Pick up &amp; create</span>
            </div>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="art-sun" />
            <div className="art-frame">
              <div className="art-label">CAMERA<br />GEAR</div>
              <div className="camera-illustration">
                <div className="camera-flash" />
                <div className="camera-body">
                  <div className="camera-top" />
                  <div className="lens-outer"><div className="lens-inner"><div className="lens-glint" /></div></div>
                  <div className="camera-grip" />
                  <div className="camera-dot" />
                </div>
                <div className="camera-strap" />
              </div>
              <div className="art-caption">
                <span>FLUXX / CAMERA RENTALS</span><strong>Find your point of view.</strong>
              </div>
            </div>
            <div className="float-tag">
              <span>✦</span><div><strong>Ready for your next idea</strong><small>Browse the collection</small></div>
            </div>
          </div>
        </section>

        <section className="catalog section" id="catalog">
          <div className="section-heading">
            <div>
              <p className="eyebrow">THE COLLECTION</p>
              <h2>Find your <em>gear.</em></h2>
              <p>Compare equipment and choose the right kit for your plans.</p>
            </div>
            {admin && (
              <button className="button button-primary" onClick={() => openEquipmentForm()}>
                <span aria-hidden="true">＋</span> Add equipment
              </button>
            )}
          </div>

          {admin && (
            <div className="admin-banner">
              <span className="admin-banner-icon">✦</span>
              <span><b>Inventory management</b><small>Add, edit, or remove equipment in the collection.</small></span>
              <button className="button button-dark" onClick={() => openEquipmentForm()}>＋ New listing</button>
            </div>
          )}

          <div className="catalog-tools">
            <div className="filters" aria-label="Filter by category">
              {categories.map((category) => (
                <button
                  key={category}
                  className={filter === category ? 'filter active' : 'filter'}
                  onClick={() => setFilter(category)}
                >
                  {category}
                </button>
              ))}
            </div>
            <label className="searchbox">
              <span aria-hidden="true">⌕</span>
              <input
                aria-label="Search rental gear"
                placeholder="Search cameras and gear"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>

          {catalogError ? (
            <p className="empty-state">The collection is temporarily unavailable. Please try again.</p>
          ) : (
            <>
              <div className="product-grid">
                {visible.map((item, index) => (
                  <article className="product-card" key={item._id || item.id}>
                    <div className={'product-art ' + (item.color || 'sage')}>
                      <span className="product-badge">{item.badge || 'Available'}</span>
                      <span className="product-count">{String(index + 1).padStart(2, '0')}</span>
                      {item.imageData ? (
                        <img className="product-image" src={item.imageData} alt={item.name} />
                      ) : (
                        <div className="product-emoji" aria-hidden="true">{item.icon || '📷'}</div>
                      )}
                      <div className="product-art-bottom"><span>{item.brand}</span><span>FLUXX RENTALS</span></div>
                    </div>
                    <div className="product-info">
                      <div className="product-title">
                        <div><span className="category">{item.category}</span><h3>{item.name}</h3></div>
                      </div>
                      <p>{item.description}</p>
                      <div className="product-bottom">
                        <div><strong>{money(item.pricePerDay)}</strong><span> / day</span></div>
                        <span className="stock">{item.stock > 0 ? item.stock + ' available' : 'Currently booked'}</span>
                      </div>
                      <button
                        className="button button-rent"
                        disabled={!item.stock}
                        onClick={() => openRentalForm(item)}
                      >
                        <span aria-hidden="true">▣</span>
                        {item.stock > 0 ? 'Request to rent' : 'Unavailable'}
                        <span aria-hidden="true">→</span>
                      </button>
                      {admin && (
                        <div className="card-admin">
                          <button className="button button-outline" onClick={() => openEquipmentForm(item)}>✎ Edit</button>
                          <button className="button button-danger-soft" onClick={() => deleteEquipment(item)}>Remove</button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              {!visible.length && (
                <p className="empty-state">
                  {items.length
                    ? 'No items match your search. Try another category.'
                    : 'No equipment is listed yet.'}
                </p>
              )}
            </>
          )}
        </section>

        <section className="how section" id="how">
          <div className="how-head">
            <p className="eyebrow">A SIMPLE WAY TO GET STARTED</p>
            <h2>From idea <em>to set.</em></h2>
            <p>Choose equipment, add your rental details, and send a request for review.</p>
          </div>
          <div className="steps">
            <article><span className="step-number">01</span><div className="step-icon">⌕</div><h3>Find your fit</h3><p>Browse by type and choose the kit for your project.</p></article>
            <article><span className="step-number">02</span><div className="step-icon">▣</div><h3>Send your details</h3><p>Choose dates, add contact details, and attach payment proof.</p></article>
            <article><span className="step-number">03</span><div className="step-icon">↗</div><h3>Get confirmation</h3><p>The studio will review your request and update its status.</p></article>
          </div>
        </section>

        <section className="studio section" id="about">
          <div className="studio-card">
            <div className="studio-art-panel">
              <span className="studio-logo">F</span>
              <span className="studio-panel-caption">FLUXX CAMERA RENTALS</span>
            </div>
            <div className="studio-copy">
              <p className="eyebrow">MAKE SOMETHING YOURS</p>
              <h2>More creating.<br /><em>Less collecting.</em></h2>
              <p>Find the camera gear you need for the project in front of you.</p>
              <a href="#catalog" className="button button-primary">Browse equipment <span>→</span></a>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#home">
          <span className="brand-mark">F</span><span className="brand-name">Fluxx</span>
        </a>
        <span>Camera rentals · Obando, Bulacan</span>
        <a href="#catalog">Back to the collection ↑</a>
      </footer>

      {dialog && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !user?.mustChangePassword) setDialog(null);
        }}>
          <section className="modal" role="dialog" aria-modal="true">
            {!user?.mustChangePassword && <button className="modal-close" onClick={() => setDialog(null)} aria-label="Close">×</button>}

            {dialog.type === 'booking' && (
              <>
                <p className="eyebrow">RENTAL REQUEST</p>
                <h2>Request this <em>gear.</em></h2>
                <p className="modal-intro">
                  {rental?.name} · {money(rental?.pricePerDay)} per day. Send your rental
                  details and payment proof for review.
                </p>
                <form onSubmit={submitRental} onInvalid={handleInvalidInput} className="form rental-form">
                  <div className="form-row">
                    <label>
                      Start date
                      <input type="date" required min={new Date().toISOString().slice(0, 10)}
                        value={bookForm.startDate}
                        onChange={(event) => setBookForm({ ...bookForm, startDate: event.target.value })} />
                    </label>
                    <label>
                      End date
                      <input type="date" required min={bookForm.startDate || new Date().toISOString().slice(0, 10)}
                        value={bookForm.endDate}
                        onChange={(event) => setBookForm({ ...bookForm, endDate: event.target.value })} />
                    </label>
                  </div>
                  <label>
                    Name for this rental
                    <input required maxLength="100" value={bookForm.customerName}
                      onChange={(event) => setBookForm({ ...bookForm, customerName: event.target.value })} />
                  </label>
                  <label>Account email<input value={user.email} readOnly /></label>
                  <label>
                    Contact number
                    <input type="tel" required maxLength="30" placeholder="+63 9XX XXX XXXX"
                      value={bookForm.customerPhone}
                      onChange={(event) => setBookForm({ ...bookForm, customerPhone: event.target.value })} />
                  </label>
                  <label>
                    Address
                    <textarea required maxLength="300" placeholder="House number, street, barangay, city"
                      value={bookForm.customerAddress}
                      onChange={(event) => setBookForm({ ...bookForm, customerAddress: event.target.value })} />
                  </label>
                  <label className="upload-field">
                    Payment confirmation image
                    <input type="file" accept="image/png,image/jpeg,image/webp" required
                      onChange={(event) => handleImageUpload(event, 'paymentProofImage')} />
                    <small>JPG, PNG, or WebP · up to 5 MB. Hide unrelated account details before uploading.</small>
                  </label>
                  {bookForm.paymentProofImage && (
                    <img className="upload-preview" src={bookForm.paymentProofImage} alt="Payment confirmation preview" />
                  )}
                  <button type="submit" className="button button-primary button-wide" disabled={busy}>
                    {busy ? 'Sending request…' : 'Send rental request →'}
                  </button>
                </form>
              </>
            )}

            {dialog.type === 'customers' && (
              <>
                <p className="eyebrow">ADMINISTRATION</p><h2>Manage <em>accounts.</em></h2>
                <div className="orders-list customer-list">
                  {customers.length ? customers.map((customer) => (
                    <article className="order-card customer-card" key={customer.id}>
                      <div><strong>{customer.name}</strong><small>{customer.email} · {customer.role}</small></div>
                      {customer.role === 'customer' && <button className="button button-outline" onClick={() => { setCustomerForm({ id: customer.id, name: customer.name, email: customer.email, adminPassword: '' }); setDialog({ type: 'customer-edit' }); }}>Edit</button>}
                      {customer.id !== user.id && <button className="button button-soft" onClick={() => { setResetForm({ id: customer.id, adminPassword: '', newPassword: '' }); setDialog({ type: 'reset-password' }); }}>Reset password</button>}
                      {customer.id !== user.id && <button className="button button-danger-soft" onClick={() => deleteCustomer(customer)}>Remove access</button>}
                    </article>
                  )) : <p className="empty-state">No customer accounts found.</p>}
                </div>
                <button className="button button-outline button-wide" onClick={showCustomers}>↻ Refresh customers</button>
              </>
            )}

            {dialog.type === 'reset-password' && (
              <>
                <p className="eyebrow">ACCOUNT RECOVERY</p><h2>Reset <em>password.</em></h2>
                <p className="modal-intro">Set a temporary password for this account. The user must change it after signing in.</p>
                <form className="form" onSubmit={resetAccountPassword}>
                  <label>Your administrator password<input type="password" required autoComplete="current-password" value={resetForm.adminPassword} onChange={(event) => setResetForm({ ...resetForm, adminPassword: event.target.value })} /></label>
                  <label>Temporary password<input type="password" required minLength="8" autoComplete="new-password" value={resetForm.newPassword} onChange={(event) => setResetForm({ ...resetForm, newPassword: event.target.value })} /></label>
                  <button className="button button-primary button-wide" disabled={busy}>{busy ? 'Saving…' : 'Confirm password reset'}</button>
                </form>
              </>
            )}

            {dialog.type === 'change-password' && (
              <>
                <p className="eyebrow">ACCOUNT SECURITY</p><h2>Change <em>password.</em></h2>
                <form className="form" onSubmit={changeOwnPassword}>
                  <label>Current password<input type="password" required autoComplete="current-password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} /></label>
                  <label>New password<input type="password" required minLength="8" autoComplete="new-password" value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} /></label>
                  <label>Confirm new password<input type="password" required minLength="8" autoComplete="new-password" value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })} /></label>
                  <button className="button button-primary button-wide" disabled={busy}>{busy ? 'Updating…' : 'Save new password'}</button>
                </form>
              </>
            )}

            {dialog.type === 'customer-edit' && (
              <>
                <p className="eyebrow">CUSTOMER ACCOUNT</p><h2>Edit <em>details.</em></h2>
                <form className="form" onSubmit={saveCustomer} onInvalid={handleInvalidInput}>
                  <label>Customer name<input required maxLength="100" value={customerForm.name || ''} onChange={(event) => setCustomerForm({ ...customerForm, name: event.target.value })} /></label>
                  <label>Email address<input type="email" required maxLength="180" value={customerForm.email || ''} onChange={(event) => setCustomerForm({ ...customerForm, email: event.target.value })} /></label>
                  <label>Confirm with your administrator password<input type="password" required autoComplete="current-password" value={customerForm.adminPassword || ''} onChange={(event) => setCustomerForm({ ...customerForm, adminPassword: event.target.value })} /></label>
                  <button className="button button-primary button-wide" disabled={busy}>{busy ? 'Saving…' : 'Confirm and save to MongoDB'}</button>
                </form>
              </>
            )}

            {dialog.type === 'orders' && (
              <>
                <p className="eyebrow">ADMINISTRATION</p>
                <h2>Rental <em>orders.</em></h2>
                <p className="modal-intro">Review customer details, payment proof, and request status.</p>
                <div className="order-filters" aria-label="Filter orders">
                  {['All', ...orderStatuses].map((status) => (
                    <button key={status} className={orderFilter === status ? 'active' : ''}
                      onClick={() => setOrderFilter(status)}>
                      {status}
                      <span>{status === 'All'
                        ? rentals.length
                        : rentals.filter((order) => order.status === status).length}</span>
                    </button>
                  ))}
                </div>
                <div className="orders-list">
                  {orderFilter === 'All'
                    ? orderStatuses.map((status) => {
                        const group = rentals.filter((order) => order.status === status);
                        if (!group.length) return null;
                        return (
                          <section className="order-group" key={status}>
                            <header className="order-group-heading">
                              <h3>{status}</h3>
                              <span>{group.length} order{group.length === 1 ? '' : 's'}</span>
                            </header>
                            <div className="order-group-list">{group.map(renderOrderCard)}</div>
                          </section>
                        );
                      })
                    : visibleRentals.length
                      ? visibleRentals.map(renderOrderCard)
                      : <p className="empty-state">No orders in this category.</p>}
                </div>
                <button className="button button-outline button-wide" onClick={showRentals}>↻ Refresh orders</button>
              </>
            )}

            {dialog.type === 'my-rentals' && (
              <>
                <p className="eyebrow">YOUR ACCOUNT</p>
                <h2>My <em>rentals.</em></h2>
                <div className="orders-list">
                  {rentals.length
                    ? rentals.map(renderOrderCard)
                    : <p className="empty-state">You have no rental requests yet.</p>}
                </div>
                <button className="button button-outline button-wide" onClick={showRentals}>↻ Refresh rentals</button>
              </>
            )}

            {dialog.type === 'equipment' && (
              <>
                <p className="eyebrow">CATALOG MANAGEMENT</p>
                <h2>{form._id || form.id ? 'Edit equipment' : 'Add equipment'}</h2>
                <form onSubmit={saveEquipment} onInvalid={handleInvalidInput} className="form equipment-form">
                  <label>
                    Equipment name
                    <input required maxLength="120" value={form.name || ''}
                      onChange={(event) => setField('name', event.target.value)} />
                  </label>
                  <div className="form-row">
                    <label>
                      Brand
                      <input required maxLength="60" value={form.brand || ''}
                        onChange={(event) => setField('brand', event.target.value)} />
                    </label>
                    <label>
                      Category
                      <select value={form.category || 'Mirrorless'}
                        onChange={(event) => setField('category', event.target.value)}>
                        {equipmentCategories.map((category) => <option key={category}>{category}</option>)}
                      </select>
                    </label>
                  </div>
                  <label>
                    Description
                    <textarea required maxLength="500" value={form.description || ''}
                      onChange={(event) => setField('description', event.target.value)} />
                  </label>
                  <div className="form-row">
                    <label>
                      Price per day (₱)
                      <input type="number" min="1" required value={form.pricePerDay || ''}
                        onChange={(event) => setField('pricePerDay', event.target.value)} />
                    </label>
                    <label>
                      Units available
                      <input type="number" min="0" required value={form.stock ?? ''}
                        onChange={(event) => setField('stock', event.target.value)} />
                    </label>
                  </div>
                  <label className="upload-field">
                    Equipment photo
                    <input type="file" accept="image/png,image/jpeg,image/webp"
                      onChange={(event) => handleImageUpload(event, 'imageData')} />
                    <small>JPG, PNG, or WebP · up to 5 MB.</small>
                  </label>
                  {form.imageData && (
                    <img className="upload-preview equipment-preview" src={form.imageData} alt="Equipment preview" />
                  )}
                  <button type="submit" className="button button-primary button-wide" disabled={busy}>
                    {busy ? 'Saving…' : form._id || form.id ? 'Save changes' : 'Add to collection'}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {confirmAction && (
        <div className="modal-backdrop confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setConfirmAction(null); setAdminConfirmPassword(''); } }}>
          <section className="modal confirm-card" role="dialog" aria-modal="true" aria-label="Confirm deletion">
            <button className="modal-close" onClick={() => { setConfirmAction(null); setAdminConfirmPassword(''); }} aria-label="Close">×</button>
            <p className="eyebrow">CONFIRM DELETION</p>
            <h2>Remove <em>{confirmAction.target.name}</em>?</h2>
            <p className="modal-intro">{confirmAction.type === 'customer' ? 'Enter your administrator password to remove this account. Its rental history will remain.' : 'This equipment listing will be removed from the catalog.'}</p>
            {confirmAction.type === 'customer' && <label className="confirm-password">Administrator password<input type="password" autoComplete="current-password" value={adminConfirmPassword} onChange={(event) => setAdminConfirmPassword(event.target.value)} /></label>}
            <div className="confirm-actions">
              <button className="button button-outline" onClick={() => { setConfirmAction(null); setAdminConfirmPassword(''); }}>Cancel</button>
              <button className="button button-danger-soft" disabled={busy || (confirmAction.type === 'customer' && !adminConfirmPassword)} onClick={runConfirmedDelete}>{busy ? 'Deleting…' : 'Confirm delete'}</button>
            </div>
          </section>
        </div>
      )}

      {paymentPreview && (
        <div className="modal-backdrop payment-viewer" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentPreview(null); }}>
          <section className="payment-viewer-card" role="dialog" aria-modal="true" aria-label="Payment confirmation">
            <button className="modal-close" onClick={() => setPaymentPreview(null)} aria-label="Close">×</button>
            <p className="eyebrow">PAYMENT CONFIRMATION</p><h2>{paymentPreview.customer}</h2><p className="modal-intro">{paymentPreview.equipment}</p>
            <img src={paymentPreview.image} alt={'Payment screenshot from ' + paymentPreview.customer} />
          </section>
        </div>
      )}

      {toast && <div className="toast" role="alert"><span className="toast-icon" aria-hidden="true">!</span>{toast}</div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);

