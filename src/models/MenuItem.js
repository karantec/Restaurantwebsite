const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    price: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 5 }, // GST % (CGST+SGST)
    isVeg: { type: Boolean, default: true },
    image: { type: String, default: '' },
    prepTime: { type: Number, default: 10 }, // minutes
    isAvailable: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
    variants: [{ name: String, priceDelta: { type: Number, default: 0 } }],
    addOns: [{ name: String, price: { type: Number, default: 0 } }],
    recipe: [
      {
        ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient' },
        qty: Number,
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('MenuItem', menuItemSchema);
