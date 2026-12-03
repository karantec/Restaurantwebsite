const Order = require('../models/Order');
const Table = require('../models/Table');
const { asyncHandler, HttpError } = require('../middleware');
const svc = require('./orderService');

// Jira-style board: sab orders status column ke hisaab se
exports.board = asyncHandler(async (req, res) => {
  const orders = await svc.populate(
    Order.find({ status: { $nin: ['PAID', 'CANCELLED'] } }).sort('createdAt')
  );
  const columns = { PLACED: [], IN_KITCHEN: [], PREPARING: [], READY: [], SERVED: [] };
  orders.forEach((o) => columns[o.status]?.push(o));
  res.json(columns);
});

exports.list = asyncHandler(async (req, res) => {
  const { status, table, from, to, paid, limit = 100 } = req.query;
  const q = {};
  if (status) q.status = status;
  if (table) q.table = table;
  if (paid !== undefined) q.paid = paid === 'true';
  if (from || to) q.createdAt = { ...(from && { $gte: new Date(from) }), ...(to && { $lte: new Date(to) }) };
  res.json(await svc.populate(Order.find(q).sort('-createdAt').limit(Number(limit))));
});

exports.get = asyncHandler(async (req, res) => res.json(await svc.getOrder(req.params.id)));

// Owner / cashier khud order bana sakta hai (counter, takeaway ya table ke liye)
exports.create = asyncHandler(async (req, res) => {
  const { tableId, orderType = 'counter', items, customerName, customerPhone, note, sendToKitchen } = req.body;
  let table = null;
  if (tableId) {
    table = await Table.findById(tableId);
    if (!table) throw new HttpError(404, 'Table not found');
  }
  let order = await svc.createOrder({
    table,
    orderType: table ? 'dine-in' : orderType,
    items,
    customerName,
    customerPhone,
    note,
    by: req.user.name,
  });
  if (sendToKitchen) order = await svc.setStatus(await Order.findById(order._id), 'IN_KITCHEN', req.user.name);
  res.status(201).json(order);
});

// Owner approve karke kitchen dashboard pe bhejta hai
exports.sendToKitchen = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.status !== 'PLACED') throw new HttpError(400, 'Sirf PLACED order kitchen ko bhej sakte hain');
  res.json(await svc.setStatus(order, 'IN_KITCHEN', req.user.name));
});

// Drag-drop (Jira jaisa): owner kisi bhi status me order move kar sakta hai
exports.moveStatus = asyncHandler(async (req, res) => {
  const { status, note } = req.body;
  if (!Order.ORDER_STATUSES.includes(status) || status === 'PAID') throw new HttpError(400, 'Invalid status');
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.paid) throw new HttpError(400, 'Paid order change nahi ho sakta');
  res.json(await svc.setStatus(order, status, req.user.name, note));
});

// Item add/remove/cancel + discount
exports.update = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.paid) throw new HttpError(400, 'Paid order edit nahi ho sakta');
  const { addItems, cancelItems, discountType, discountValue, note } = req.body;

  if (addItems?.length) order.items.push(...(await svc.buildItems(addItems)));

  for (const c of cancelItems || []) {
    const it = order.items.id(c.itemId);
    if (!it) continue;
    if (!c.reason) throw new HttpError(400, 'Item cancel karne ka reason zaroori hai');
    it.cancelled = true;
    it.cancelReason = c.reason;
  }
  if (discountType) {
    order.discountType = discountType;
    order.discountValue = discountType === 'none' ? 0 : Number(discountValue) || 0;
  }
  if (note !== undefined) order.note = note;
  svc.recalc(order);
  await order.save();
  res.json(await svc.broadcast(order));
});

exports.cancel = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  if (!reason) throw new HttpError(400, 'Cancel reason zaroori hai');
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.paid) throw new HttpError(400, 'Paid order cancel nahi ho sakta');
  const out = await svc.setStatus(order, 'CANCELLED', req.user.name, reason);
  res.json(out);
});

// Order ko dusre table pe transfer karna
exports.transfer = asyncHandler(async (req, res) => {
  const { toTableId } = req.body;
  const order = await Order.findById(req.params.id);
  const to = await Table.findById(toTableId);
  if (!order || !to) throw new HttpError(404, 'Order ya table nahi mila');
  if (order.paid) throw new HttpError(400, 'Paid order transfer nahi ho sakta');
  const fromId = order.table;
  order.table = to._id;
  order.orderType = 'dine-in';
  order.history.push({ status: order.status, by: req.user.name, note: `Transferred to Table ${to.number}` });
  await order.save();
  await svc.setTableStatus(to._id, 'occupied');
  if (fromId) {
    const left = await Order.countDocuments({ table: fromId, paid: false, status: { $ne: 'CANCELLED' } });
    if (!left) await svc.setTableStatus(fromId, 'available');
  }
  res.json(await svc.broadcast(order));
});
