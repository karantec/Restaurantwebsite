const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Order ke active items se subtotal / discount / GST / total nikalta hai.
// Tax discount ke baad taxable amount par lagta hai (proportional).
function calcTotals(items, discountType = 'none', discountValue = 0) {
  const active = items.filter((i) => !i.cancelled);
  const subtotal = round2(active.reduce((s, i) => s + i.unitPrice * i.qty, 0));

  let discountAmount = 0;
  if (discountType === 'flat') discountAmount = Math.min(discountValue, subtotal);
  if (discountType === 'percent') discountAmount = (subtotal * Math.min(discountValue, 100)) / 100;
  discountAmount = round2(discountAmount);

  const ratio = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 0;
  const taxAmount = round2(
    active.reduce((s, i) => s + i.unitPrice * i.qty * ratio * ((i.taxRate || 0) / 100), 0)
  );
  const total = round2(subtotal - discountAmount + taxAmount);
  return { subtotal, discountAmount, taxAmount, total };
}

module.exports = { calcTotals, round2 };
