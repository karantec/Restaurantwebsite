const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    billNumber: { type: Number, index: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', default: null },
    orders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }],
    subtotal: Number,
    discountAmount: { type: Number, default: 0 },
    taxAmount: Number,
    total: Number,
    // Split tender: ek bill multiple modes me
    splits: [
      {
        mode: { type: String, enum: ['UPI', 'CASH', 'CARD'], required: true },
        amount: { type: Number, required: true, min: 0 },
        transactionRef: String, // UPI txn id / card approval code
        cardLast4: String,
        cashTendered: Number,
        changeReturned: Number,
      },
    ],
    status: { type: String, enum: ['PAID'], default: 'PAID' },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    confirmedAt: { type: Date, default: Date.now },
    customerName: String,
    customerPhone: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Payment', paymentSchema);
