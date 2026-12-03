# Cafe Management System - Backend (Node + Express + MongoDB)

## Setup
```
npm install
cp .env.example .env     # MONGODB_URI me email wali connection string paste karo
npm run seed             # demo "Green Leaf Cafe" data (wipe karke dobara: npm run seed -- --reset)
npm run dev
```

## Demo logins
| Role | Email | Password |
|---|---|---|
| Owner | owner@greenleaf.com | owner123 |
| Kitchen | kitchen@greenleaf.com | kitchen123 |
| Barista | barista@greenleaf.com | barista123 |

Customer ko login nahi chahiye: table QR URL `CLIENT_URL/menu/<qrToken>` (seed ke end me print hota hai).

## Order flow (Jira-style board)
`PLACED` -> owner **send-to-kitchen** -> `IN_KITCHEN` -> `PREPARING` -> `READY` -> `SERVED` -> `PAID`
Owner kisi bhi order ko board me status change / table transfer / merge kar sakta hai.
Payment: owner UPI / CASH / CARD select karke confirm karta hai (split tender supported).

## API (prefix /api)
**Auth**: POST /auth/login, GET /auth/me
**Customer (public)**: GET /public/menu/:qrToken, POST /public/orders/:qrToken, GET /public/orders/:qrToken, POST /public/bill-request/:qrToken
**Kitchen**: GET /kitchen/orders?station=barista|kitchen, PATCH /kitchen/orders/:id/status {status: PREPARING|READY|SERVED}
**Owner**
- Orders: GET /orders/board, GET /orders, POST /orders, PATCH /orders/:id (addItems, cancelItems[{itemId,reason}], discountType flat|percent, discountValue), POST /orders/:id/send-to-kitchen, PATCH /orders/:id/status, POST /orders/:id/cancel, POST /orders/:id/transfer {toTableId}
- Payments: GET /payments/bill?tableId=, POST /payments/confirm, GET /payments, GET /payments/:id/receipt
  - single: `{ tableId, mode: "CASH", cashTendered: 500 }`
  - split: `{ tableId, splits: [{mode:"UPI",amount:400,transactionRef:"..."},{mode:"CASH",amount:200}] }`
- Tables: GET/POST /tables, PATCH /tables/:id, POST /tables/merge {fromTableId,toTableId}
- Menu: /categories, /menu-items (+ PATCH /menu-items/:id/availability)
- Inventory: /ingredients, /ingredients/alerts, POST /ingredients/:id/stock {type: purchase|wastage|adjustment, qty}
- Reports: /reports/summary (UPI/Cash/Card totals, AOV), /reports/top-items, /reports/peak-hours, /reports/daily-sales
- Staff: GET/POST /staff

## Realtime (socket.io)
Connect with `auth: { token }` (owner/kitchen) or `auth: { tableToken }` (customer).
Events: `order:new`, `order:updated`, `table:updated`, `bill:requested`, `bill:paid`, `stock:low`.
