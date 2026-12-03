const Order = require('../models/Order');
const Table = require('../models/Table');
const MenuItem = require('../models/MenuItem');
const Ingredient = require('../models/Ingredient');
const nextSeq = require('../utils/counter');
const { calcTotals } = require('../utils/totals');
const { HttpError } = require('../middleware');
const socket = require('../utils/socket');

const populate = (q) =>
  q.populate('table', 'number name qrToken status').populate('items.menuItem', 'name image');

async function getOrder(id) {
  const o = await populate(Order.findById(id));
  if (!o) throw new HttpError(404, 'Order not found');
  return o;
}

// Customer / owner ke bheje items ko DB prices se validate karke order items banata hai
async function buildItems(rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length) throw new HttpError(400, 'Kam se kam 1 item chahiye');
  const ids = rawItems.map((i) => i.menuItem);
  const menu = await MenuItem.find({ _id: { $in: ids } }).populate('category');
  const byId = new Map(menu.map((m) => [String(m._id), m]));

  return rawItems.map((r) => {
    const m = byId.get(String(r.menuItem));
    if (!m || m.archived) throw new HttpError(400, 'Item menu me nahi hai');
    if (!m.isAvailable) throw new HttpError(400, `${m.name} abhi available nahi hai`);
    const qty = Math.max(1, parseInt(r.qty, 10) || 1);
    let unitPrice = m.price;
    let variant;
    if (r.variant) {
      const v = m.variants.find((x) => x.name === r.variant);
      if (!v) throw new HttpError(400, `Invalid variant for ${m.name}`);
      variant = v.name;
      unitPrice += v.priceDelta;
    }
    const addOns = (r.addOns || []).map((n) => {
      const a = m.addOns.find((x) => x.name === n);
      if (!a) throw new HttpError(400, `Invalid add-on for ${m.name}`);
      unitPrice += a.price;
      return { name: a.name, price: a.price };
    });
    return {
      menuItem: m._id,
      name: m.name,
      variant,
      addOns,
      note: r.note || '',
      qty,
      unitPrice,
      taxRate: m.taxRate,
      station: m.category?.station || 'kitchen',
    };
  });
}

function recalc(order) {
  Object.assign(order, calcTotals(order.items, order.discountType, order.discountValue));
}

async function createOrder({ table, orderType, items, customerName, customerPhone, note, by }) {
  const built = await buildItems(items);
  const order = new Order({
    orderNumber: await nextSeq('order'),
    orderType,
    table: table ? table._id : null,
    token: table ? undefined : `T${await nextSeq('token')}`,
    items: built,
    customerName,
    customerPhone,
    note,
    history: [{ status: 'PLACED', by }],
  });
  recalc(order);
  await order.save();

  if (table && table.status === 'available') {
    table.status = 'occupied';
    await table.save();
    socket.emit('staff', 'table:updated', table);
  }
  const full = await getOrder(order._id);
  socket.emit('staff', 'order:new', full);
  if (table) socket.emit(`table:${table.qrToken}`, 'order:updated', full);
  return full;
}

async function deductStock(order) {
  if (order.stockDeducted) return;
  const menuIds = order.items.filter((i) => !i.cancelled).map((i) => i.menuItem);
  const menu = await MenuItem.find({ _id: { $in: menuIds } });
  const byId = new Map(menu.map((m) => [String(m._id), m]));
  const usage = new Map();
  for (const it of order.items) {
    if (it.cancelled) continue;
    const m = byId.get(String(it.menuItem));
    for (const r of m?.recipe || []) {
      usage.set(String(r.ingredient), (usage.get(String(r.ingredient)) || 0) + r.qty * it.qty);
    }
  }
  for (const [ingId, qty] of usage) {
    await Ingredient.updateOne(
      { _id: ingId },
      {
        $inc: { currentQty: -qty },
        $push: { logs: { type: 'usage', qty, note: `Order #${order.orderNumber}` } },
      }
    );
  }
  order.stockDeducted = true;
}

// Order ka status change + sabko realtime notify
async function setStatus(order, status, by, note) {
  order.status = status;
  order.history.push({ status, by, note });
  if (status === 'IN_KITCHEN') {
    order.approvedAt = new Date();
    await deductStock(order);
  }
  if (status === 'READY') order.readyAt = new Date();
  await order.save();
  return broadcast(order);
}

async function broadcast(order) {
  const full = await getOrder(order._id);
  socket.emit('staff', 'order:updated', full);
  if (full.table) socket.emit(`table:${full.table.qrToken}`, 'order:updated', full);
  return full;
}

async function setTableStatus(tableId, status) {
  const t = await Table.findByIdAndUpdate(tableId, { status }, { new: true });
  if (t) socket.emit('staff', 'table:updated', t);
  return t;
}

module.exports = {
  populate,
  getOrder,
  createOrder,
  buildItems,
  recalc,
  setStatus,
  broadcast,
  setTableStatus,
};
