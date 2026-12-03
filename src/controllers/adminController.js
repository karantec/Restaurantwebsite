const Category = require('../models/Category');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const Order = require('../models/Order');
const Ingredient = require('../models/Ingredient');
const { asyncHandler, HttpError } = require('../middleware');
const svc = require('./orderService');
const socket = require('../utils/socket');

// ---------- Categories ----------
exports.listCategories = asyncHandler(async (req, res) => res.json(await Category.find().sort('sortOrder')));
exports.createCategory = asyncHandler(async (req, res) => res.status(201).json(await Category.create(req.body)));
exports.updateCategory = asyncHandler(async (req, res) => {
  const c = await Category.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!c) throw new HttpError(404, 'Category not found');
  res.json(c);
});
exports.deleteCategory = asyncHandler(async (req, res) => {
  if (await MenuItem.exists({ category: req.params.id, archived: false })) {
    throw new HttpError(400, 'Category me items hain, pehle unhe hatao ya archive karo');
  }
  await Category.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// ---------- Menu items ----------
exports.listItems = asyncHandler(async (req, res) => {
  const q = req.query.archived === 'true' ? {} : { archived: false };
  res.json(await MenuItem.find(q).populate('category', 'name station').populate('recipe.ingredient', 'name unit'));
});
exports.createItem = asyncHandler(async (req, res) => res.status(201).json(await MenuItem.create(req.body)));
exports.updateItem = asyncHandler(async (req, res) => {
  const m = await MenuItem.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!m) throw new HttpError(404, 'Item not found');
  res.json(m);
});
// One-click Out of Stock toggle
exports.toggleAvailability = asyncHandler(async (req, res) => {
  const m = await MenuItem.findById(req.params.id);
  if (!m) throw new HttpError(404, 'Item not found');
  m.isAvailable = req.body.isAvailable !== undefined ? !!req.body.isAvailable : !m.isAvailable;
  await m.save();
  res.json(m);
});
exports.archiveItem = asyncHandler(async (req, res) => {
  const m = await MenuItem.findByIdAndUpdate(req.params.id, { archived: true }, { new: true });
  if (!m) throw new HttpError(404, 'Item not found');
  res.json(m);
});
exports.deleteItem = asyncHandler(async (req, res) => {
  await MenuItem.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// ---------- Tables ----------
exports.listTables = asyncHandler(async (req, res) => {
  const tables = await Table.find({ active: true }).sort('number').lean();
  const open = await Order.aggregate([
    { $match: { paid: false, status: { $nin: ['CANCELLED'] }, table: { $ne: null } } },
    { $group: { _id: '$table', orders: { $sum: 1 }, amount: { $sum: '$total' } } },
  ]);
  const map = new Map(open.map((o) => [String(o._id), o]));
  res.json(
    tables.map((t) => ({
      ...t,
      openOrders: map.get(String(t._id))?.orders || 0,
      openAmount: map.get(String(t._id))?.amount || 0,
      qrUrl: `${process.env.CLIENT_URL || ''}/menu/${t.qrToken}`,
    }))
  );
});
exports.createTable = asyncHandler(async (req, res) => res.status(201).json(await Table.create(req.body)));
exports.updateTable = asyncHandler(async (req, res) => {
  const { qrToken, ...rest } = req.body; // QR token change nahi hone dena
  const t = await Table.findByIdAndUpdate(req.params.id, rest, { new: true, runValidators: true });
  if (!t) throw new HttpError(404, 'Table not found');
  res.json(t);
});
exports.deleteTable = asyncHandler(async (req, res) => {
  if (await Order.exists({ table: req.params.id, paid: false, status: { $ne: 'CANCELLED' } })) {
    throw new HttpError(400, 'Table pe open orders hain');
  }
  await Table.findByIdAndUpdate(req.params.id, { active: false });
  res.json({ ok: true });
});
exports.setTableStatus = asyncHandler(async (req, res) => {
  const t = await svc.setTableStatus(req.params.id, req.body.status);
  if (!t) throw new HttpError(404, 'Table not found');
  res.json(t);
});

// Table A ke saare orders Table B me merge (ek consolidated bill)
exports.mergeTables = asyncHandler(async (req, res) => {
  const { fromTableId, toTableId } = req.body;
  if (!fromTableId || !toTableId || fromTableId === toTableId) throw new HttpError(400, 'Do alag tables chahiye');
  const to = await Table.findById(toTableId);
  if (!to) throw new HttpError(404, 'Table not found');
  const orders = await Order.find({ table: fromTableId, paid: false, status: { $ne: 'CANCELLED' } });
  for (const o of orders) {
    o.table = toTableId;
    o.history.push({ status: o.status, by: req.user.name, note: `Merged into Table ${to.number}` });
    await o.save();
    await svc.broadcast(o);
  }
  await svc.setTableStatus(fromTableId, 'available');
  await svc.setTableStatus(toTableId, 'occupied');
  res.json({ moved: orders.length });
});

// ---------- Inventory ----------
exports.listIngredients = asyncHandler(async (req, res) => {
  const items = await Ingredient.find().select('-logs').sort('name').lean();
  res.json(items.map((i) => ({ ...i, lowStock: i.currentQty <= i.minThreshold })));
});
exports.lowStock = asyncHandler(async (req, res) => {
  const items = await Ingredient.find({ $expr: { $lte: ['$currentQty', '$minThreshold'] } }).select('-logs');
  const soon = new Date(Date.now() + 7 * 864e5);
  const expiring = await Ingredient.find({ expiryDate: { $lte: soon } }).select('-logs');
  res.json({ lowStock: items, expiringSoon: expiring });
});
exports.createIngredient = asyncHandler(async (req, res) => res.status(201).json(await Ingredient.create(req.body)));
exports.updateIngredient = asyncHandler(async (req, res) => {
  const i = await Ingredient.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!i) throw new HttpError(404, 'Ingredient not found');
  res.json(i);
});
// type: purchase (+), wastage (-), adjustment (+/-)
exports.stockEntry = asyncHandler(async (req, res) => {
  const { type, qty, note } = req.body;
  const n = Number(qty);
  if (!['purchase', 'wastage', 'adjustment'].includes(type) || !n) throw new HttpError(400, 'type aur qty sahi do');
  const delta = type === 'wastage' ? -Math.abs(n) : type === 'purchase' ? Math.abs(n) : n;
  const i = await Ingredient.findByIdAndUpdate(
    req.params.id,
    { $inc: { currentQty: delta }, $push: { logs: { type, qty: delta, note } } },
    { new: true }
  );
  if (!i) throw new HttpError(404, 'Ingredient not found');
  if (i.currentQty <= i.minThreshold) socket.emit('owner', 'stock:low', { id: i._id, name: i.name, qty: i.currentQty });
  res.json(i);
});
