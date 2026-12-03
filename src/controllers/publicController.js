// Customer (QR scan) ke liye public endpoints - login nahi chahiye
const Table = require('../models/Table');
const Category = require('../models/Category');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const { asyncHandler, HttpError } = require('../middleware');
const svc = require('./orderService');
const socket = require('../utils/socket');

async function tableByToken(token) {
  const table = await Table.findOne({ qrToken: token, active: true });
  if (!table) throw new HttpError(404, 'Invalid QR code');
  return table;
}

exports.getMenu = asyncHandler(async (req, res) => {
  const table = await tableByToken(req.params.qrToken);
  const categories = await Category.find({ active: true }).sort('sortOrder').lean();
  const items = await MenuItem.find({ archived: false }).select('-recipe').lean();
  res.json({
    restaurant: process.env.RESTAURANT_NAME || 'Cafe',
    table: { id: table._id, number: table.number, name: table.name },
    categories: categories.map((c) => ({
      ...c,
      items: items.filter((i) => String(i.category) === String(c._id)),
    })),
  });
});

exports.placeOrder = asyncHandler(async (req, res) => {
  const table = await tableByToken(req.params.qrToken);
  const { items, customerName, customerPhone, note } = req.body;
  const order = await svc.createOrder({
    table,
    orderType: 'dine-in',
    items,
    customerName,
    customerPhone,
    note,
    by: 'customer',
  });
  res.status(201).json(order);
});

// Customer ka live tracking: is table ke saare unpaid orders
exports.tableOrders = asyncHandler(async (req, res) => {
  const table = await tableByToken(req.params.qrToken);
  const orders = await svc.populate(
    Order.find({ table: table._id, paid: false, status: { $ne: 'CANCELLED' } }).sort('createdAt')
  );
  const total = orders.reduce((s, o) => s + o.total, 0);
  res.json({ table: { number: table.number, status: table.status }, orders, billTotal: total });
});

exports.requestBill = asyncHandler(async (req, res) => {
  const table = await tableByToken(req.params.qrToken);
  table.status = 'billing';
  await table.save();
  socket.emit('staff', 'table:updated', table);
  socket.emit('owner', 'bill:requested', { table: table.number, tableId: table._id });
  res.json({ message: 'Bill request owner ko bhej di gayi', table: table.number });
});
