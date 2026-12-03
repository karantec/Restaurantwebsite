const Order = require('../models/Order');
const Payment = require('../models/Payment');
const { asyncHandler } = require('../middleware');

const IST = 'Asia/Kolkata';

function range(q) {
  const to = q.to ? new Date(q.to) : new Date();
  const from = q.from ? new Date(q.from) : new Date(new Date().setHours(0, 0, 0, 0));
  return { from, to };
}

// Dashboard summary + payment-mode-wise totals (UPI / Cash / Card)
exports.summary = asyncHandler(async (req, res) => {
  const { from, to } = range(req.query);
  const match = { confirmedAt: { $gte: from, $lte: to } };

  const [totals] = await Payment.aggregate([
    { $match: match },
    { $group: { _id: null, bills: { $sum: 1 }, revenue: { $sum: '$total' }, tax: { $sum: '$taxAmount' }, discount: { $sum: '$discountAmount' } } },
  ]);
  const modes = await Payment.aggregate([
    { $match: match },
    { $unwind: '$splits' },
    { $group: { _id: '$splits.mode', total: { $sum: '$splits.amount' }, count: { $sum: 1 } } },
  ]);
  const modeTotals = { UPI: 0, CASH: 0, CARD: 0 };
  modes.forEach((m) => (modeTotals[m._id] = m.total));

  const live = await Order.aggregate([
    { $match: { status: { $nin: ['PAID', 'CANCELLED'] } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const t = totals || { bills: 0, revenue: 0, tax: 0, discount: 0 };
  res.json({
    from,
    to,
    bills: t.bills,
    revenue: t.revenue,
    tax: t.tax,
    discount: t.discount,
    aov: t.bills ? Math.round((t.revenue / t.bills) * 100) / 100 : 0,
    paymentModes: modeTotals,
    liveOrders: Object.fromEntries(live.map((l) => [l._id, l.count])),
  });
});

exports.topItems = asyncHandler(async (req, res) => {
  const { from, to } = range(req.query);
  const rows = await Order.aggregate([
    { $match: { paid: true, createdAt: { $gte: from, $lte: to } } },
    { $unwind: '$items' },
    { $match: { 'items.cancelled': false } },
    {
      $group: {
        _id: '$items.name',
        qty: { $sum: '$items.qty' },
        revenue: { $sum: { $multiply: ['$items.qty', '$items.unitPrice'] } },
      },
    },
    { $sort: { qty: -1 } },
  ]);
  res.json({ top: rows.slice(0, 10), slow: rows.slice(-5).reverse() });
});

exports.peakHours = asyncHandler(async (req, res) => {
  const { from, to } = range(req.query);
  const rows = await Order.aggregate([
    { $match: { paid: true, createdAt: { $gte: from, $lte: to } } },
    { $group: { _id: { $hour: { date: '$createdAt', timezone: IST } }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
    { $sort: { _id: 1 } },
  ]);
  res.json(rows.map((r) => ({ hour: r._id, orders: r.orders, revenue: r.revenue })));
});

exports.dailySales = asyncHandler(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 6 * 864e5);
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const rows = await Payment.aggregate([
    { $match: { confirmedAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$confirmedAt', timezone: IST } },
        bills: { $sum: 1 },
        revenue: { $sum: '$total' },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  res.json(rows.map((r) => ({ date: r._id, bills: r.bills, revenue: r.revenue })));
});
