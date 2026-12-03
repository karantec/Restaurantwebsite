// Demo data: "Green Leaf Cafe"
// Usage:  npm run seed            (khali DB me hi chalega)
//         npm run seed -- --reset (is app ke collections wipe karke dobara banata hai)
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Table = require('./models/Table');
const Category = require('./models/Category');
const MenuItem = require('./models/MenuItem');
const Ingredient = require('./models/Ingredient');
const Order = require('./models/Order');
const Payment = require('./models/Payment');
const nextSeq = require('./utils/counter');
const { calcTotals } = require('./utils/totals');

const reset = process.argv.includes('--reset');
const pick = (a) => a[Math.floor(Math.random() * a.length)];

async function run() {
  await connectDB();

  const existing = await User.countDocuments();
  if (existing && !reset) {
    console.log('DB me pehle se data hai. Wipe karke seed karna ho to: npm run seed -- --reset');
    return;
  }
  if (reset) {
    await Promise.all(
      [User, Table, Category, MenuItem, Ingredient, Order, Payment, mongoose.model('Counter')].map((m) => m.deleteMany({}))
    );
    console.log('Purana data hata diya');
  }

  // ---- Users ----
  const owner = await User.create({ name: 'Rohan (Owner)', email: 'owner@greenleaf.com', password: 'owner123', role: 'owner' });
  await User.create({ name: 'Kitchen Staff', email: 'kitchen@greenleaf.com', password: 'kitchen123', role: 'kitchen', station: 'all' });
  await User.create({ name: 'Barista Amit', email: 'barista@greenleaf.com', password: 'barista123', role: 'kitchen', station: 'barista' });

  // ---- Tables ----
  const tables = [];
  for (let n = 1; n <= 10; n++) tables.push(await Table.create({ number: n, name: `Table ${String(n).padStart(2, '0')}`, capacity: n <= 6 ? 4 : 6 }));

  // ---- Ingredients ----
  const ing = {};
  const ingData = [
    ['Coffee Beans', 'kg', 8, 2], ['Milk', 'L', 40, 10], ['Oat Milk', 'L', 10, 3], ['Sugar', 'kg', 10, 2],
    ['Chocolate Syrup', 'L', 4, 1], ['Paper Cups', 'pcs', 400, 100], ['Croissant (frozen)', 'pcs', 30, 10],
    ['Bread Slices', 'pcs', 120, 30], ['Paneer', 'kg', 5, 1.5], ['Cheese', 'kg', 4, 1], ['Potato', 'kg', 15, 5], ['Tea Leaves', 'kg', 3, 0.5],
  ];
  for (const [name, unit, currentQty, minThreshold] of ingData) ing[name] = await Ingredient.create({ name, unit, currentQty, minThreshold });
  const r = (name, qty) => ({ ingredient: ing[name]._id, qty });

  // ---- Categories ----
  const cat = {};
  const catData = [
    ['Hot Coffee', 1, 'barista'], ['Cold Brews', 2, 'barista'], ['Tea & More', 3, 'barista'],
    ['Bakery', 4, 'kitchen'], ['Snacks', 5, 'kitchen'], ['Combos', 6, 'kitchen'],
  ];
  for (const [name, sortOrder, station] of catData) cat[name] = await Category.create({ name, sortOrder, station });

  // ---- Menu ----
  const size = [{ name: 'Regular', priceDelta: 0 }, { name: 'Large', priceDelta: 40 }];
  const coffeeAddOns = [{ name: 'Extra Espresso Shot', price: 40 }, { name: 'Whipped Cream', price: 30 }, { name: 'Oat Milk', price: 50 }];
  const img = (id) => `https://images.unsplash.com/${id}?w=400&q=70`;
  const items = [
    ['Hot Coffee', 'Espresso', 'Rich single-origin shot', 120, true, 'photo-1510707577719-ae7c14805e3a', 4, size, coffeeAddOns, [r('Coffee Beans', 0.018), r('Paper Cups', 1)]],
    ['Hot Coffee', 'Cappuccino', 'Espresso with steamed milk foam', 180, true, 'photo-1572442388796-11668a67e53d', 6, size, coffeeAddOns, [r('Coffee Beans', 0.018), r('Milk', 0.15), r('Paper Cups', 1)]],
    ['Hot Coffee', 'Cafe Latte', 'Smooth milky coffee', 190, true, 'photo-1461023058943-07fcbe16d735', 6, size, coffeeAddOns, [r('Coffee Beans', 0.018), r('Milk', 0.2), r('Paper Cups', 1)]],
    ['Hot Coffee', 'Hot Chocolate', 'Belgian-style cocoa', 200, true, 'photo-1542990253-0d0f5be5f0ed', 6, size, [{ name: 'Whipped Cream', price: 30 }], [r('Milk', 0.2), r('Chocolate Syrup', 0.03), r('Paper Cups', 1)]],
    ['Cold Brews', 'Classic Cold Brew', '18-hour steeped cold brew', 210, true, 'photo-1517701604599-bb29b565090c', 3, size, coffeeAddOns, [r('Coffee Beans', 0.025), r('Paper Cups', 1)]],
    ['Cold Brews', 'Iced Latte', 'Espresso over milk and ice', 210, true, 'photo-1517701550927-30cf4ba1dba5', 5, size, coffeeAddOns, [r('Coffee Beans', 0.018), r('Milk', 0.2), r('Paper Cups', 1)]],
    ['Cold Brews', 'Mocha Frappe', 'Blended chocolate coffee', 250, true, 'photo-1572490122747-3968b75cc699', 7, size, [{ name: 'Whipped Cream', price: 30 }], [r('Coffee Beans', 0.018), r('Milk', 0.2), r('Chocolate Syrup', 0.03), r('Paper Cups', 1)]],
    ['Tea & More', 'Masala Chai', 'Kadak ginger-cardamom chai', 90, true, 'photo-1565200003361-27e2b5d2a3f8', 5, [{ name: 'Cup', priceDelta: 0 }, { name: 'Kettle (3 cups)', priceDelta: 150 }], [], [r('Tea Leaves', 0.005), r('Milk', 0.1), r('Sugar', 0.01)]],
    ['Tea & More', 'Green Tea', 'Light and refreshing', 110, true, 'photo-1556679343-c7306c1976bc', 4, [], [], [r('Tea Leaves', 0.004)]],
    ['Bakery', 'Butter Croissant', 'Flaky, baked fresh', 120, true, 'photo-1555507036-ab1f4038808a', 8, [], [{ name: 'Warm with Butter', price: 15 }], [r('Croissant (frozen)', 1)]],
    ['Bakery', 'Chocolate Muffin', 'Double choc chip', 110, true, 'photo-1607958996333-41aef7caefaa', 3, [], [], []],
    ['Bakery', 'Blueberry Cheesecake Slice', 'Baked NY style', 190, true, 'photo-1533134242443-d4fd215305ad', 3, [], [], []],
    ['Snacks', 'Veg Grilled Sandwich', 'Loaded veggies and cheese', 160, true, 'photo-1528735602780-2552fd46c7af', 12, [], [{ name: 'Extra Cheese', price: 30 }], [r('Bread Slices', 2), r('Cheese', 0.03)]],
    ['Snacks', 'Paneer Tikka Sandwich', 'Smoky paneer and mint chutney', 190, true, 'photo-1539252554453-80ab65ce3586', 12, [], [{ name: 'Extra Cheese', price: 30 }], [r('Bread Slices', 2), r('Paneer', 0.06), r('Cheese', 0.02)]],
    ['Snacks', 'Peri Peri Fries', 'Crispy fries with peri-peri', 140, true, 'photo-1573080496219-bb080dd4f877', 10, [{ name: 'Regular', priceDelta: 0 }, { name: 'Large', priceDelta: 50 }], [{ name: 'Cheese Dip', price: 30 }], [r('Potato', 0.2)]],
    ['Snacks', 'Chicken Club Sandwich', 'Grilled chicken, egg and lettuce', 230, false, 'photo-1553909489-cd47e0907980', 14, [], [], [r('Bread Slices', 3)]],
    ['Snacks', 'Egg Bhurji Toast', 'Spicy scrambled eggs on toast', 150, false, 'photo-1525351484163-7529414344d8', 10, [], [], [r('Bread Slices', 2)]],
    ['Combos', 'Coffee + Croissant', 'Cappuccino with butter croissant', 270, true, 'photo-1495474472287-4d71bcdd2085', 8, [], [], [r('Coffee Beans', 0.018), r('Milk', 0.15), r('Croissant (frozen)', 1), r('Paper Cups', 1)]],
    ['Combos', 'Sandwich + Cold Brew', 'Any grilled veg sandwich with cold brew', 330, true, 'photo-1565299624946-b28f40a0ae38', 12, [], [], [r('Bread Slices', 2), r('Coffee Beans', 0.025), r('Paper Cups', 1)]],
  ];
  const menu = [];
  for (const [c, name, description, price, isVeg, photo, prepTime, variants, addOns, recipe] of items) {
    menu.push(
      await MenuItem.create({ name, description, category: cat[c]._id, price, isVeg, image: img(photo), prepTime, variants, addOns, recipe })
    );
  }
  // Demo ke liye ek item out-of-stock
  await MenuItem.updateOne({ name: 'Blueberry Cheesecake Slice' }, { isAvailable: false });

  // ---- Past paid orders (reports ke liye pichle 7 din) ----
  const stationOf = (m) => (String(m.category) === String(cat['Snacks']._id) || String(m.category) === String(cat['Bakery']._id) || String(m.category) === String(cat['Combos']._id) ? 'kitchen' : 'barista');
  const modes = ['UPI', 'UPI', 'UPI', 'CASH', 'CASH', 'CARD'];
  let count = 0;
  for (let d = 6; d >= 0; d--) {
    const ordersToday = 8 + Math.floor(Math.random() * 8);
    for (let k = 0; k < ordersToday; k++) {
      const when = new Date();
      when.setDate(when.getDate() - d);
      when.setHours(pick([8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20]), Math.floor(Math.random() * 60), 0, 0);
      if (when > new Date()) continue;

      const lines = Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => {
        const m = pick(menu.filter((x) => x.isAvailable));
        return { menuItem: m._id, name: m.name, qty: 1 + Math.floor(Math.random() * 2), unitPrice: m.price, taxRate: m.taxRate, station: stationOf(m), addOns: [] };
      });
      const table = pick(tables);
      const totals = calcTotals(lines);
      const order = await Order.create({
        orderNumber: await nextSeq('order'), orderType: 'dine-in', table: table._id, items: lines,
        status: 'PAID', paid: true, stockDeducted: true, ...totals, createdAt: when, updatedAt: when,
        history: [{ status: 'PAID', by: 'seed', at: when }],
      });
      const mode = pick(modes);
      const pay = await Payment.create({
        billNumber: await nextSeq('bill'), table: table._id, orders: [order._id], ...totals,
        splits: [{ mode, amount: totals.total, ...(mode === 'CASH' ? { cashTendered: totals.total, changeReturned: 0 } : {}) }],
        confirmedBy: owner._id, confirmedAt: when,
      });
      order.payment = pay._id;
      await order.save();
      count++;
    }
  }

  // ---- Live orders (dashboards demo ke liye) ----
  const mk = (name, qty = 1) => {
    const m = menu.find((x) => x.name === name);
    return { menuItem: m._id, name: m.name, qty, unitPrice: m.price, taxRate: m.taxRate, station: stationOf(m), addOns: [] };
  };
  const live = [
    [tables[0], 'PLACED', [mk('Cappuccino', 2), mk('Butter Croissant')]],
    [tables[1], 'IN_KITCHEN', [mk('Veg Grilled Sandwich'), mk('Classic Cold Brew')]],
    [tables[2], 'PREPARING', [mk('Peri Peri Fries'), mk('Masala Chai', 2)]],
    [tables[3], 'READY', [mk('Cafe Latte'), mk('Chocolate Muffin')]],
    [tables[4], 'SERVED', [mk('Paneer Tikka Sandwich'), mk('Iced Latte')]],
  ];
  for (const [table, status, lines] of live) {
    await Order.create({
      orderNumber: await nextSeq('order'), orderType: 'dine-in', table: table._id, items: lines, status,
      ...calcTotals(lines), approvedAt: status === 'PLACED' ? undefined : new Date(),
      history: [{ status, by: 'seed' }],
    });
    await Table.updateOne({ _id: table._id }, { status: status === 'SERVED' ? 'billing' : 'occupied' });
  }

  console.log(`\nSeed complete: ${menu.length} menu items, ${tables.length} tables, ${count} past bills, ${live.length} live orders`);
  console.log('\nLogins:');
  console.log('  Owner   : owner@greenleaf.com   / owner123');
  console.log('  Kitchen : kitchen@greenleaf.com / kitchen123');
  console.log('  Barista : barista@greenleaf.com / barista123');
  console.log('\nCustomer QR menu URLs (CLIENT_URL/menu/<token>):');
  tables.forEach((t) => console.log(`  Table ${t.number}: /menu/${t.qrToken}`));
}

run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
