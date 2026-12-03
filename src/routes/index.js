const router = require('express').Router();
const { protect, allow } = require('../middleware');
const auth = require('../controllers/authController');
const pub = require('../controllers/publicController');
const orders = require('../controllers/orderController');
const kitchen = require('../controllers/kitchenController');
const pay = require('../controllers/paymentController');
const admin = require('../controllers/adminController');
const reports = require('../controllers/reportController');

router.get('/health', (req, res) => res.json({ ok: true, restaurant: process.env.RESTAURANT_NAME }));

// ---- Auth ----
router.post('/auth/login', auth.login);
router.get('/auth/me', protect, auth.me);

// ---- Customer (public, QR token se) ----
router.get('/public/menu/:qrToken', pub.getMenu);
router.get('/public/orders/:qrToken', pub.tableOrders);
router.post('/public/orders/:qrToken', pub.placeOrder);
router.post('/public/bill-request/:qrToken', pub.requestBill);

// ---- Kitchen (kitchen + owner) ----
router.get('/kitchen/orders', protect, allow('kitchen', 'owner'), kitchen.list);
router.patch('/kitchen/orders/:id/status', protect, allow('kitchen', 'owner'), kitchen.updateStatus);

// ---- Owner only ----
const owner = [protect, allow('owner')];

router.get('/orders/board', ...owner, orders.board);
router.get('/orders', ...owner, orders.list);
router.post('/orders', ...owner, orders.create);
router.get('/orders/:id', ...owner, orders.get);
router.patch('/orders/:id', ...owner, orders.update);
router.post('/orders/:id/send-to-kitchen', ...owner, orders.sendToKitchen);
router.patch('/orders/:id/status', ...owner, orders.moveStatus);
router.post('/orders/:id/cancel', ...owner, orders.cancel);
router.post('/orders/:id/transfer', ...owner, orders.transfer);

router.get('/payments/bill', ...owner, pay.getBill);
router.post('/payments/confirm', ...owner, pay.confirm);
router.get('/payments', ...owner, pay.list);
router.get('/payments/:id', ...owner, pay.get);
router.get('/payments/:id/receipt', ...owner, pay.receipt);

router.get('/tables', ...owner, admin.listTables);
router.post('/tables', ...owner, admin.createTable);
router.post('/tables/merge', ...owner, admin.mergeTables);
router.patch('/tables/:id', ...owner, admin.updateTable);
router.patch('/tables/:id/status', ...owner, admin.setTableStatus);
router.delete('/tables/:id', ...owner, admin.deleteTable);

router.get('/categories', ...owner, admin.listCategories);
router.post('/categories', ...owner, admin.createCategory);
router.patch('/categories/:id', ...owner, admin.updateCategory);
router.delete('/categories/:id', ...owner, admin.deleteCategory);

router.get('/menu-items', ...owner, admin.listItems);
router.post('/menu-items', ...owner, admin.createItem);
router.patch('/menu-items/:id', ...owner, admin.updateItem);
router.patch('/menu-items/:id/availability', ...owner, admin.toggleAvailability);
router.post('/menu-items/:id/archive', ...owner, admin.archiveItem);
router.delete('/menu-items/:id', ...owner, admin.deleteItem);

router.get('/ingredients', ...owner, admin.listIngredients);
router.get('/ingredients/alerts', ...owner, admin.lowStock);
router.post('/ingredients', ...owner, admin.createIngredient);
router.patch('/ingredients/:id', ...owner, admin.updateIngredient);
router.post('/ingredients/:id/stock', ...owner, admin.stockEntry);

router.get('/reports/summary', ...owner, reports.summary);
router.get('/reports/top-items', ...owner, reports.topItems);
router.get('/reports/peak-hours', ...owner, reports.peakHours);
router.get('/reports/daily-sales', ...owner, reports.dailySales);

router.get('/staff', ...owner, auth.listStaff);
router.post('/staff', ...owner, auth.createStaff);

module.exports = router;
