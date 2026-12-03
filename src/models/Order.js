const mongoose = require('mongoose');

// Order lifecycle (Jira-style board columns):
// PLACED (customer ne bheja) -> IN_KITCHEN (owner ne approve + kitchen ko bheja)
// -> PREPARING -> READY -> SERVED -> PAID ; kisi bhi stage pe CANCELLED
const ORDER_STATUSES = ['PLACED', 'IN_KITCHEN', 'PREPARING', 'READY', 'SERVED', 'PAID', 'CANCELLED'];

const orderItemSchema = new mongoose.Schema({
  menuItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem' },
  name: String,
  variant: String,
  addOns: [{ name: String, price: Number }],
  note: String,
  qty: { type: Number, default: 1, min: 1 },
  unitPrice: Number, // variant + addons included
  taxRate: Number,
  station: { type: String, enum: ['barista', 'kitchen'], default: 'kitchen' },
  cancelled: { type: Boolean, default: false },
  cancelReason: String,
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: Number, index: true },
    orderType: { type: String, enum: ['dine-in', 'takeaway', 'counter'], default: 'dine-in' },
    table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', default: null },
    token: { type: String }, // takeaway / counter token
    items: [orderItemSchema],
    status: { type: String, enum: ORDER_STATUSES, default: 'PLACED', index: true },
    customerName: String,
    customerPhone: String,
    note: String,
    subtotal: { type: Number, default: 0 },
    discountType: { type: String, enum: ['none', 'flat', 'percent'], default: 'none' },
    discountValue: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    paid: { type: Boolean, default: false },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    stockDeducted: { type: Boolean, default: false },
    history: [
      {
        status: String,
        by: String,
        note: String,
        at: { type: Date, default: Date.now },
      },
    ],
    approvedAt: Date,
    readyAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);
module.exports.ORDER_STATUSES = ORDER_STATUSES;
