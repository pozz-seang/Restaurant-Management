# Digital Menu & Restaurant Management System (SRE KHMER)

A full-stack, responsive **Digital Menu, QR Table Ordering, Kitchen Display System (KDS), and Restaurant Management Platform** built with **React 18, Vite, Tailwind CSS, Node.js, Express, Socket.IO, Prisma ORM, and PostgreSQL**.

---

## 1. Tech Stack

- **Frontend**: React 18, Vite 6, React Router 6, Tailwind CSS 3, Axios, Socket.IO Client, Lucide Icons, jsPDF (`jspdf` + `jspdf-autotable`), `qrcode`
- **Backend**: Node.js, Express 4, Socket.IO 4, Prisma 6, Zod, JWT (`jsonwebtoken`), `bcryptjs`, Helmet, Express Rate Limit, Multer, PDFKit, `qrcode`
- **Database**: PostgreSQL 16 (production / Docker) or embedded **PGlite** (`@electric-sql/pglite` + `pglite-prisma-adapter`) for zero-config local development
- **Testing**: Vitest, Supertest, React Testing Library
- **Deployment**: Docker Compose (`postgres` + `backend` + `frontend` Nginx) and `Makefile` SSH deployment

---

## 2. System Modules & Routes

### Public Customer Experience
- **Digital Menu (`/menu`)**: Mobile-first digital menu accessible directly or via table QR code (`/menu?table=<tableToken>` or `/menu?qr=<qrCode>`). Includes category filtering, search, popular/signature filters, availability badges, and dish customization (variants, extras, notes).
- **Cart & Checkout**: Automatic table detection from QR token or manual table/takeaway selection, with backend-enforced pricing and availability validation.
- **Live Order Tracker (`/track` & `/track/:reference`)**: Real-time order status updates powered by **Socket.IO**.

### Staff & Admin Portal (`/admin`)
- **Executive Dashboard (`/admin/dashboard`)**: KPI cards (sales, orders, pending/completed/cancelled counts, menu items, categories, active tables), 7-day revenue chart, popular dishes ranking, and recent orders.
- **Kitchen Display System — KDS (`/admin/kitchen`)**: Real-time Socket.IO ticket board with elapsed timers and status progression (`NEW` → `CONFIRMED` → `PREPARING` → `READY` → `SERVED`).
- **Order Management (`/admin/orders`)**: Search, filter by date/status, inspect order items, update statuses, cancel with audit reason, and print receipts.
- **Menu Management (`/admin/menu`)**: Full CRUD with image uploads, category assignment, availability toggles, popular badges, variants, and extras.
- **Category Management (`/admin/categories`)**: Create, edit, reorder, and enable/disable categories with image uploads.
- **Table & Floor Plan (`/admin/tables`)**: Visual floor layout with table statuses (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `CLEANING`) and reservations.
- **QR Code Studio (`/admin/qr-codes`)**: Generate restaurant-wide and table-specific QR codes, preview, download PNG/PDF, print standees, regenerate tokens, and toggle active status.
- **Payment & Cashier Desk (`/admin/payments`)**: Cash, Pay at Counter, Manual Confirmation, Configurable Online Payment Sandbox, and full/partial refunds.
- **Staff & Roles (`/admin/staff`)**: Super Admin user/role management and security audit trail.
- **Reports & Analytics (`/admin/reports`)**: Daily, weekly, monthly, and annual sales breakdowns, category/payment analytics, best-selling items, and PDF/CSV exports.
- **Restaurant Settings (`/admin/settings`)**: Restaurant profile, currency, tax %, service charge %, menu visibility, and ordering toggles.

---

## 3. Project Structure

```text
.
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma        # 21-table PostgreSQL schema
│   │   ├── migrations/          # SQL migrations
│   │   ├── migrate-local.js     # Local PGlite / Postgres migration runner
│   │   └── seed.js              # Demo restaurant, menu, tables, QR, & users seed
│   ├── src/
│   │   ├── config/              # Database & environment configuration
│   │   ├── controllers/         # Route handlers (auth, menu, orders, QR, etc.)
│   │   ├── middleware/          # Auth, RBAC, upload, error handling
│   │   ├── routes/              # Express API routes
│   │   ├── utils/               # Audit logger, helpers
│   │   └── server.js            # Express + Socket.IO entrypoint
│   ├── tests/                   # Vitest + Supertest API & RBAC tests
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── context/             # Auth, Cart, Toast contexts
│   │   ├── layouts/             # Public & Admin layouts
│   │   ├── pages/               # Customer & Admin pages
│   │   └── services/            # Axios API & Socket.IO clients
│   ├── nginx.conf               # Production Nginx config (SPA + /api proxy)
│   └── Dockerfile
├── compose.yaml                 # Docker Compose stack (postgres, backend, frontend)
├── Makefile                     # Remote SSH deploy, logs, and restart targets
└── package.json                 # pnpm workspace scripts
```

---

## 4. Database Schema (21 Tables)

Defined in [backend/prisma/schema.prisma](backend/prisma/schema.prisma) with `DECIMAL(10, 2)` for all monetary fields:

1. `roles`
2. `permissions`
3. `restaurants`
4. `restaurant_settings`
5. `users`
6. `categories`
7. `menu_items`
8. `menu_item_images`
9. `menu_item_variants`
10. `menu_item_extras`
11. `restaurant_tables`
12. `qr_codes`
13. `orders`
14. `order_status_history`
15. `order_items`
16. `order_item_extras`
17. `payments`
18. `payment_transactions`
19. `reservations`
20. `notifications`
21. `audit_logs`

---

## 5. Demo Accounts (Seeded Automatically)

All seeded accounts use the password **`Password123!`**:

| Role | Email | Access Scope |
| :--- | :--- | :--- |
| **Super Admin** | `superadmin@srekhmer.com` | Full system access, Staff & Role CRUD, Settings, Audit Logs |
| **Admin** | `admin@srekhmer.com` | Dashboard, Menu, Categories, Tables, QR, Orders, Payments, Reports |
| **Cashier** | `cashier@srekhmer.com` | Dashboard, Orders, Payments, Receipts, Tables |
| **Kitchen Staff** | `kitchen@srekhmer.com` | Real-time Kitchen Display System (KDS) & Order Preparation |
| **Customer** | `customer@srekhmer.com` | Digital Menu, Cart, Ordering, Real-time Order Tracking |

---

## 6. Local Development

### Prerequisites
- **Node.js** v18+ (tested with v24)
- **pnpm** v12+ (`corepack enable` or `npm install -g pnpm`)
- **Database**: By default, `USE_PGLITE=true` in `backend/.env` runs an embedded PostgreSQL 16 engine persisted to `backend/prisma/pglite-data` with zero external database setup. To use an external PostgreSQL server, set `USE_PGLITE=false` and configure `DATABASE_URL` in `backend/.env`.

### Setup & Run
```powershell
# 1. Install all workspace dependencies
pnpm install

# 2. Generate Prisma client, run migrations, and seed demo data
pnpm --filter restaurant-management-backend prisma:generate
pnpm db:migrate
pnpm db:seed

# 3. Start Backend API & Socket.IO (http://localhost:5000)
pnpm dev:backend

# 4. In a second terminal, start Frontend Vite dev server (http://localhost:5173)
pnpm dev:frontend
```

---

## 7. Automated Testing

Run both the backend API/RBAC suite and frontend component tests from the repository root:

```powershell
pnpm test
```

Or run each workspace individually:
```powershell
pnpm --filter restaurant-management-backend test
pnpm --filter restaurant-management-frontend test
```

---

## 8. Docker & Production Deployment

### Local / Server Docker Compose
The included `compose.yaml` runs three services: `postgres` (PostgreSQL 16), `backend` (port `5000` internal), and `frontend` (Nginx serving the built SPA and proxying `/api`, `/uploads`, and `/socket.io`, exposed on `${FRONTEND_PORT:-1998}:80`).

Key environment variables in `compose.yaml`:
- `FRONTEND_URL` (defaults to `https://rms.jseang.site` — used for QR code deep links)
- `FRONTEND_PORT` (defaults to `1998`)
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `ALLOWED_ORIGINS` (defaults to `*`)

```bash
# Build and start in detached mode
pnpm docker

# Stop containers
pnpm docker:down
```

### Remote SSH Deployment (`Makefile`)
Deploy the workspace to the configured remote host (`REMOTE_HOST` / `REMOTE_DIR` in `Makefile`):

```bash
make deploy   # Sync files via tar+ssh and rebuild/recreate Docker Compose services
make logs     # Tail Docker Compose logs
make restart  # Restart Docker Compose services
```
