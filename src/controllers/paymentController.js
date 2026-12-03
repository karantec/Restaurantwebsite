const Order = require('../models/Order');
const Table = require('../models/Table');
const Payment = require('../models/Payment');
const nextSeq = require('../utils/counter');
const { round2 } = require('../utils/totals');
const { asyncHandler, HttpError } = require('../middleware');
const svc = require('./orderService');
const socket = require('../utils/socket');

const BILLABLE = { paid: false, status: { $ne: 'CANCELLED' } };
const MODES = ['UPI', 'CASH', 'CARD'];

// Table ya takeaway order ka bill (saare unpaid orders ek saath)
exports.getBill = asyncHandler(async (req, res) => {
  const { tableId, orderId } = req.query;
  let orders;
  let table = null;
  if (tableId) {
    table = await Table.findById(tableId);
    orders = await svc.populate(Order.find({ table: tableId, ...BILLABLE }).sort('createdAt'));
  } else if (orderId) {
    orders = await svc.populate(Order.find({ _id: orderId, ...BILLABLE }));
  } else throw new HttpError(400, 'tableId ya orderId chahiye');

  const sum = (k) => round2(orders.reduce((s, o) => s + o[k], 0));
  res.json({
    table: table && { id: table._id, number: table.number },
    orders,
    subtotal: sum('subtotal'),
    discountAmount: sum('discountAmount'),
    taxAmount: sum('taxAmount'),
    total: sum('total'),
  });
});

// Owner payment mode (UPI/Cash/Card) select karke Confirm karta hai
exports.confirm = asyncHandler(async (req, res) => {
  const { tableId, orderIds, splits, mode, transactionRef, cardLast4, cashTendered } = req.body;

  let orders;
  if (tableId) orders = await Order.find({ table: tableId, ...BILLABLE });
  else if (orderIds?.length) orders = await Order.find({ _id: { $in: orderIds }, ...BILLABLE });
  else throw new HttpError(400, 'tableId ya orderIds chahiye');
  if (!orders.length) throw new HttpError(400, 'Koi unpaid order nahi mila');

  const total = round2(orders.reduce((s, o) => s + o.total, 0));

  // Single mode ya split tender dono support
  let entries = splits;
  if (!entries?.length) {
    if (!mode) throw new HttpError(400, 'Payment mode select karo (UPI / CASH / CARD)');
    entries = [{ mode, amount: total, transactionRef, cardLast4, cashTendered }];
  }
  for (const e of entries) {
    if (!MODES.includes(e.mode)) throw new HttpError(400, `Invalid mode: ${e.mode}`);
    e.amount = round2(Number(e.amount) || 0);
    if (e.mode === 'CASH') {
      const tendered = e.cashTendered !== undefined && e.cashTendered !== '' ? Number(e.cashTendered) : e.amount;
      if (tendered < e.amount) throw new HttpError(400, 'Cash tendered amount kam hai');
      e.cashTendered = tendered;
      e.changeReturned = round2(tendered - e.amount);
    }
  }
  const paidSum = round2(entries.reduce((s, e) => s + e.amount, 0));
  if (paidSum !== total) throw new HttpError(400, `Payment ₹${paidSum} bill ₹${total} se match nahi karta`);

  const first = orders[0];
  const payment = await Payment.create({
    billNumber: await nextSeq('bill'),
    table: tableId || first.table || null,
    orders: orders.map((o) => o._id),
    subtotal: round2(orders.reduce((s, o) => s + o.subtotal, 0)),
    discountAmount: round2(orders.reduce((s, o) => s + o.discountAmount, 0)),
    taxAmount: round2(orders.reduce((s, o) => s + o.taxAmount, 0)),
    total,
    splits: entries,
    confirmedBy: req.user._id,
    customerName: first.customerName,
    customerPhone: first.customerPhone,
  });

  for (const o of orders) {
    o.paid = true;
    o.status = 'PAID';
    o.payment = payment._id;
    o.history.push({ status: 'PAID', by: req.user.name, note: entries.map((e) => e.mode).join('+') });
    await o.save();
    await svc.broadcast(o);
  }

  const tId = tableId || first.table;
  if (tId) {
    const t = await svc.setTableStatus(tId, 'available');
    if (t) socket.emit(`table:${t.qrToken}`, 'bill:paid', { billNumber: payment.billNumber });
  }

  res.status(201).json(await Payment.findById(payment._id).populate('table', 'number').populate('orders'));
});

exports.get = asyncHandler(async (req, res) => {
  const p = await Payment.findById(req.params.id)
    .populate('table', 'number')
    .populate('orders')
    .populate('confirmedBy', 'name');
  if (!p) throw new HttpError(404, 'Bill not found');
  res.json(p);
});

exports.list = asyncHandler(async (req, res) => {
  const { from, to, mode } = req.query;
  const q = {};
  if (from || to) q.confirmedAt = { ...(from && { $gte: new Date(from) }), ...(to && { $lte: new Date(to) }) };
  if (mode) q['splits.mode'] = mode;
  res.json(await Payment.find(q).sort('-confirmedAt').limit(200).populate('table', 'number'));
});

// Digital receipt data (frontend PDF / WhatsApp share ke liye)
exports.receipt = asyncHandler(async (req, res) => {
  const p = await Payment.findById(req.params.id).populate('table', 'number').populate('orders');
  if (!p) throw new HttpError(404, 'Bill not found');
  const lines = p.orders.flatMap((o) =>
    o.items.filter((i) => !i.cancelled).map((i) => ({
      name: i.name + (i.variant ? ` (${i.variant})` : ''),
      qty: i.qty,
      rate: i.unitPrice,
      amount: round2(i.qty * i.unitPrice),
    }))
  );
  res.json({
    restaurant: process.env.RESTAURANT_NAME || 'Cafe',
    billNumber: p.billNumber,
    table: p.table?.number,
    date: p.confirmedAt,
    lines,
    subtotal: p.subtotal,
    discount: p.discountAmount,
    gst: p.taxAmount,
    cgst: round2(p.taxAmount / 2),
    sgst: round2(p.taxAmount / 2),
    total: p.total,
    payments: p.splits,
  });
});
