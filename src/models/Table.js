const mongoose = require('mongoose');
const crypto = require('crypto');

const tableSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, unique: true },
    name: { type: String, trim: true },
    capacity: { type: Number, default: 4 },
    qrToken: { type: String, unique: true, default: () => crypto.randomBytes(8).toString('hex') },
    status: { type: String, enum: ['available', 'occupied', 'billing'], default: 'available' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Table', tableSchema);
