import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Equipment from './models/Equipment.js';
import Rental from './models/Rental.js';
import User from './models/User.js';
import { checkPassword, createToken, hashPassword, publicUser, requireAdmin, requireUser } from './auth.js';

const app = express();
const port = Number(process.env.PORT || 5000);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
app.use(express.json({ limit: '8mb' }));
const sendRecord = record => ({ ...record, id: String(record._id) });
const validId = id => mongoose.isValidObjectId(id);

app.get('/api/health', (_request, response) => response.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', databaseName: mongoose.connection.name || null }));

app.post('/api/auth/signup', async (request, response, next) => {
  try {
    const { name, email, password } = request.body || {};
    if (!name?.trim() || !email?.trim() || !password) return response.status(400).json({ message: 'Name, email, and password are required.' });
    if (name.trim().length > 100) return response.status(400).json({ message: 'Name must be 100 characters or fewer.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response.status(400).json({ message: 'Enter a valid email address.' });
    if (password.length < 8) return response.status(400).json({ message: 'Password must be at least 8 characters.' });
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) return response.status(409).json({ message: 'An account with that email already exists. Please sign in.' });
    const user = await User.create({ name: name.trim(), email: normalizedEmail, passwordHash: await hashPassword(password), role: 'customer' });
    response.status(201).json({ message: 'Customer account created.', token: createToken(user), user: publicUser(user) });
  } catch (error) { next(error); }
});

app.post('/api/auth/login', async (request, response, next) => {
  try {
    const { email, password } = request.body || {};
    if (!email || !password) return response.status(400).json({ message: 'Email and password are required.' });
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
    if (!user || !(await checkPassword(password, user.passwordHash))) return response.status(401).json({ message: 'Email or password is incorrect.' });
    response.json({ message: 'Signed in successfully.', token: createToken(user), user: publicUser(user) });
  } catch (error) { next(error); }
});

app.get('/api/auth/me', requireUser, async (request, response, next) => {
  try {
    const user = await User.findById(request.auth.sub);
    if (!user) return response.status(401).json({ message: 'Account not found. Please sign in again.' });
    response.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

app.post('/api/auth/change-password', requireUser, async (request, response, next) => {
  try {
    const { currentPassword, newPassword } = request.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8) return response.status(400).json({ message: 'New password must be at least 8 characters.' });
    const user = await User.findById(request.auth.sub).select('+passwordHash');
    if (!user || typeof currentPassword !== 'string' || !(await checkPassword(currentPassword, user.passwordHash))) return response.status(401).json({ message: 'Current password is incorrect.' });
    user.passwordHash = await hashPassword(newPassword);
    user.mustChangePassword = false;
    await user.save();
    response.json({ message: 'Password changed successfully.' });
  } catch (error) { next(error); }
});

app.get('/api/customers', requireUser, requireAdmin, async (_request, response, next) => {
  try {
    const customers = await User.find().sort({ role: 1, name: 1 }).lean();
    response.json({ count: customers.length, data: customers.map(sendRecord) });
  } catch (error) { next(error); }
});

app.put('/api/customers/:id', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid customer ID.' });
    const { name, email, adminPassword } = request.body || {};
    if (!name?.trim() || name.trim().length > 100) return response.status(400).json({ message: 'Enter a customer name of 100 characters or fewer.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) return response.status(400).json({ message: 'Enter a valid customer email.' });
    const admin = await User.findById(request.auth.sub).select('+passwordHash');
    if (!admin || admin.role !== 'admin' || typeof adminPassword !== 'string' || !(await checkPassword(adminPassword, admin.passwordHash))) return response.status(401).json({ message: 'Administrator password confirmation failed.' });
    const customer = await User.findOneAndUpdate({ _id: request.params.id, role: 'customer' }, { name: name.trim(), email: email.trim().toLowerCase() }, { new: true, runValidators: true });
    if (!customer) return response.status(404).json({ message: 'Customer not found.' });
    response.json({ message: 'Customer updated.', data: publicUser(customer) });
  } catch (error) { next(error); }
});

app.delete('/api/customers/:id', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid customer ID.' });
    const admin = await User.findById(request.auth.sub).select('+passwordHash');
    const adminPassword = request.body?.adminPassword;
    if (!admin || admin.role !== 'admin' || typeof adminPassword !== 'string' || !(await checkPassword(adminPassword, admin.passwordHash))) return response.status(401).json({ message: 'Administrator password confirmation failed.' });
    if (String(request.params.id) === String(admin._id)) return response.status(400).json({ message: 'You cannot remove the account you are currently using.' });
    const target = await User.findById(request.params.id);
    if (!target) return response.status(404).json({ message: 'Account not found.' });
    if (target.role === 'admin' && await User.countDocuments({ role: 'admin' }) <= 1) return response.status(409).json({ message: 'The last administrator account cannot be removed.' });
    await User.deleteOne({ _id: target._id });
    response.json({ message: 'Account removed. Existing rental records were kept for order history.', data: { id: String(target._id) } });
  } catch (error) { next(error); }
});

app.post('/api/customers/:id/reset-password', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid account ID.' });
    const { adminPassword, newPassword } = request.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8) return response.status(400).json({ message: 'Temporary password must be at least 8 characters.' });
    const admin = await User.findById(request.auth.sub).select('+passwordHash');
    if (!admin || admin.role !== 'admin' || typeof adminPassword !== 'string' || !(await checkPassword(adminPassword, admin.passwordHash))) return response.status(401).json({ message: 'Administrator password confirmation failed.' });
    const account = await User.findById(request.params.id);
    if (!account) return response.status(404).json({ message: 'Account not found.' });
    account.passwordHash = await hashPassword(newPassword);
    account.mustChangePassword = true;
    await account.save();
    response.json({ message: 'Temporary password set. The account must change it after signing in.' });
  } catch (error) { next(error); }
});

app.get('/api/equipment', async (_request, response, next) => {
  try { const records = await Equipment.find().sort({ createdAt: 1 }).lean(); response.json({ count: records.length, data: records.map(sendRecord) }); } catch (error) { next(error); }
});
app.get('/api/equipment/:id', async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid equipment ID.' });
    const record = await Equipment.findById(request.params.id).lean();
    if (!record) return response.status(404).json({ message: 'Equipment not found.' });
    response.json({ data: sendRecord(record) });
  } catch (error) { next(error); }
});
app.post('/api/equipment', requireUser, requireAdmin, async (request, response, next) => {
  try { const record = await Equipment.create(request.body); response.status(201).json({ message: 'Equipment added.', data: sendRecord(record.toObject()) }); } catch (error) { next(error); }
});
app.put('/api/equipment/:id', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid equipment ID.' });
    const allowed = ['name', 'brand', 'category', 'description', 'pricePerDay', 'stock', 'rating', 'badge', 'color', 'icon', 'imageData'];
    const updates = Object.fromEntries(Object.entries(request.body || {}).filter(([key]) => allowed.includes(key)));
    const record = await Equipment.findByIdAndUpdate(request.params.id, updates, { new: true, runValidators: true });
    if (!record) return response.status(404).json({ message: 'Equipment not found.' });
    response.json({ message: 'Equipment updated.', data: sendRecord(record.toObject()) });
  } catch (error) { next(error); }
});
app.delete('/api/equipment/:id', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid equipment ID.' });
    const record = await Equipment.findByIdAndDelete(request.params.id);
    if (!record) return response.status(404).json({ message: 'Equipment not found.' });
    response.json({ message: 'Equipment removed.', data: { id: String(record._id) } });
  } catch (error) { next(error); }
});

app.get('/api/rentals', requireUser, async (request, response, next) => {
  try {
    const query = request.auth.role === 'admin' ? {} : { customer: request.auth.sub };
    const records = await Rental.find(query).sort({ createdAt: -1 }).lean();
    response.json({ count: records.length, data: records.map(sendRecord) });
  } catch (error) { next(error); }
});
app.get('/api/rentals/:id', requireUser, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid rental ID.' });
    const query = { _id: request.params.id, ...(request.auth.role === 'admin' ? {} : { customer: request.auth.sub }) };
    const record = await Rental.findOne(query).lean();
    if (!record) return response.status(404).json({ message: 'Rental request not found.' });
    response.json({ data: sendRecord(record) });
  } catch (error) { next(error); }
});
app.post('/api/rentals', requireUser, async (request, response, next) => {
  try {
    const { equipmentId, startDate, endDate, customerName, customerPhone, customerAddress, paymentProofImage } = request.body || {};
    if (!validId(equipmentId)) return response.status(400).json({ message: 'Choose a valid piece of equipment.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endDate || '') || endDate < startDate) return response.status(400).json({ message: 'Enter valid rental dates. The end date must be on or after the start date.' });
    if (!customerName?.trim() || customerName.trim().length > 100) return response.status(400).json({ message: 'Enter a name of 100 characters or fewer.' });
    if (!/^[0-9+().\s-]{7,30}$/.test(customerPhone || '')) return response.status(400).json({ message: 'Enter a valid contact number.' });
    if (!customerAddress?.trim() || customerAddress.trim().length > 300) return response.status(400).json({ message: 'Enter an address of 300 characters or fewer.' });
    const proofMatch = typeof paymentProofImage === 'string' && paymentProofImage.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!proofMatch) return response.status(400).json({ message: 'Upload a JPG, PNG, or WebP payment confirmation image.' });
    const proofBytes = Buffer.from(proofMatch[2], 'base64');
    if (!proofBytes.length || proofBytes.length > 5 * 1024 * 1024) return response.status(400).json({ message: 'Payment confirmation images must be 5 MB or smaller.' });
    const [equipment, customer] = await Promise.all([Equipment.findById(equipmentId), User.findById(request.auth.sub)]);
    if (!equipment) return response.status(404).json({ message: 'Equipment not found.' });
    if (!customer) return response.status(401).json({ message: 'Please sign in again.' });
    if (equipment.stock < 1) return response.status(409).json({ message: 'This equipment is not available right now.' });
    const days = Math.floor((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000) + 1;
    const record = await Rental.create({ equipment: equipment._id, equipmentName: equipment.name, customer: customer._id, customerName: customerName.trim(), customerEmail: customer.email, customerPhone: customerPhone.trim(), customerAddress: customerAddress.trim(), paymentProofImage, startDate, endDate, days, totalAmount: days * equipment.pricePerDay });
    response.status(201).json({ message: 'Rental request received.', data: sendRecord(record.toObject()) });
  } catch (error) { next(error); }
});
app.patch('/api/rentals/:id', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid rental ID.' });
    const { status } = request.body || {};
    if (!['Requested', 'Confirmed', 'Returned', 'Cancelled'].includes(status)) return response.status(400).json({ message: 'Choose a valid rental status.' });
    const current = await Rental.findById(request.params.id);
    if (!current) return response.status(404).json({ message: 'Rental request not found.' });
    if (current.status === status) return response.json({ message: 'Rental status unchanged.', data: sendRecord(current.toObject()) });
    let stockReserved = false;
    if (status === 'Confirmed' && current.status !== 'Confirmed') {
      const equipment = await Equipment.findOneAndUpdate({ _id: current.equipment, stock: { $gt: 0 } }, { $inc: { stock: -1 } }, { new: true });
      if (!equipment) return response.status(409).json({ message: 'No units are available to confirm this rental.' });
      stockReserved = true;
    }
    const record = await Rental.findOneAndUpdate({ _id: current._id, status: current.status }, { status }, { new: true, runValidators: true });
    if (!record) {
      if (stockReserved) await Equipment.updateOne({ _id: current.equipment }, { $inc: { stock: 1 } });
      return response.status(409).json({ message: 'This rental changed while you were updating it. Refresh the orders and try again.' });
    }
    if (current.status === 'Confirmed' && status !== 'Confirmed') await Equipment.updateOne({ _id: current.equipment }, { $inc: { stock: 1 } });
    response.json({ message: 'Rental status updated.', data: sendRecord(record.toObject()) });
  } catch (error) { next(error); }
});
app.delete('/api/rentals/:id', requireUser, requireAdmin, async (request, response, next) => {
  try {
    if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid rental ID.' });
    const record = await Rental.findByIdAndDelete(request.params.id);
    if (!record) return response.status(404).json({ message: 'Rental request not found.' });
    if (record.status === 'Confirmed') await Equipment.updateOne({ _id: record.equipment }, { $inc: { stock: 1 } });
    response.json({ message: 'Rental request deleted.', data: { id: String(record._id) } });
  } catch (error) { next(error); }
});

app.use(express.static(path.join(projectRoot, 'dist')));
app.get(/.*/, (request, response, next) => {
  if (request.path.startsWith('/api/')) return next();
  response.sendFile(path.join(projectRoot, 'dist', 'index.html'), error => error && next(error));
});

app.use((error, _request, response, _next) => {
  if (error.type === 'entity.too.large') return response.status(413).json({ message: 'The request is too large. Images must be 5 MB or smaller.' });
  if (error.code === 11000) return response.status(409).json({ message: 'An account with that email already exists. Please sign in.' });
  if (error.name === 'ValidationError' || error.name === 'CastError') return response.status(400).json({ message: 'Please check the submitted data.', details: error.message });
  console.error(error.message);
  response.status(500).json({ message: 'Server error while processing the request.' });
});

async function start() {
  try {
    const uri = process.env.MONGODB_URI?.trim();
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    const jwtSecret = process.env.JWT_SECRET;
    if (!uri) throw new Error('MONGODB_URI must be set.');
    if (!adminEmail || !adminPassword) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set.');
    if (adminPassword.length < 12 || adminPassword.startsWith('replace-')) throw new Error('Set ADMIN_PASSWORD to a unique value at least 12 characters long.');
    if (!jwtSecret || jwtSecret.length < 32 || jwtSecret.startsWith('replace-')) throw new Error('Set JWT_SECRET to a random value at least 32 characters long.');
    if (process.env.NODE_ENV === 'production' && /localhost|127\.0\.0\.1/i.test(uri)) throw new Error('Set MONGODB_URI to a hosted database when NODE_ENV is production.');

    await mongoose.connect(uri);
    if (!(await User.exists({ email: adminEmail }))) {
      await User.create({ name: process.env.ADMIN_NAME || 'Studio Administrator', email: adminEmail, passwordHash: await hashPassword(adminPassword), role: 'admin' });
      console.log(`Created administrator account: ${adminEmail}`);
    }
    app.listen(port, () => console.log(`Fluxx Camera Rentals is running on port ${port}.`));
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    console.error(`Server could not start: ${error.message}`);
    process.exitCode = 1;
  }
}
start();

