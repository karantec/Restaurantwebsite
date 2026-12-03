const Order = require('../models/Order');
const { asyncHandler, HttpError } = require('../middleware');
const svc = require('./orderService');

// Kitchen / barista ko sirf wahi orders dikhte hain jo owner ne bheje
exports.list = asyncHandler(async (req, res) => {
  const station = req.query.station || (req.user.station !== 'all' ? req.user.station : null);
  const orders = await svc.populate(
    Order.find({ status: { $in: ['IN_KITCHEN', 'PREPARING', 'READY'] } }).sort('approvedAt')
  );
  const out = orders
    .map((o) => {
      const obj = o.toObject();
      if (station) obj.items = obj.items.filter((i) => i.station === station && !i.cancelled);
      else obj.items = obj.items.filter((i) => !i.cancelled);
      return obj;
    })
    .filter((o) => o.items.length);
  res.json(out);
});

const NEXT = { IN_KITCHEN: ['PREPARING'], PREPARING: ['READY'], READY: ['SERVED'] };

// Start Preparing / Mark Ready (kitchen); Served bhi allow
exports.updateStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (!(NEXT[order.status] || []).includes(status)) {
    throw new HttpError(400, `${order.status} se ${status} me nahi ja sakte`);
  }
  res.json(await svc.setStatus(order, status, req.user.name));
});
