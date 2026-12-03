const mongoose = require('mongoose');

const ingredientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    unit: { type: String, default: 'pcs' },
    currentQty: { type: Number, default: 0 },
    minThreshold: { type: Number, default: 0 },
    expiryDate: Date,
    logs: [
      {
        type: { type: String, enum: ['purchase', 'usage', 'wastage', 'adjustment'] },
        qty: Number,
        note: String,
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Ingredient', ingredientSchema);
