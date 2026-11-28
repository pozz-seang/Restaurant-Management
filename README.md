# Complete Digital Menu & Restaurant Management System

A full-stack, responsive **Digital Menu, QR Table Ordering, Kitchen Display System (KDS), and Restaurant Management Platform** built with **React (Vite), Tailwind CSS, Node.js, Express, Socket.IO, Prisma ORM, and PostgreSQL**.

---

## 1. System Architecture & Modules

### Module A: Digital Menu Only
- Public mobile-first digital menu accessible via QR code scan (`/menu` or `/menu?table=T01&qr=QR-T01`).
- Displays restaurant cover photography, logo, opening hours, address, and contact details.
- Real-time category filtering, search by dish/ingredient, "Popular / Chef Signatures" filter, availability badges, and rich dish customization modal.

### Module B: Digital Menu + Online Ordering
- Full shopping cart with dish variants (size/preparation), extra toppings, special instructions, and quantity controls.
- Automatic table identification when a customer scans a table-specific QR code, or manual table selection / Takeaway mode.
- Strict backend price calculation and availability validation (frontend prices are never trusted).
- Real-time order status tracker (`/track/:reference`) powered by **Socket.IO**, plus order history lookup and configurable online sandbox payment checkout.

### Module C: Full Restaurant Management System
- **Executive Dashboard (`/admin/dashboard`)**: KPI cards (Total Sales, Total Orders, Pending, Completed, Cancelled, Menu Items, Categories, Active Tables), 7-day revenue bar chart, popular dishes ranking, and recent order feed.
- **Kitchen Display System — KDS (`/admin/kitchen`)**: Real-time Socket.IO ticket board for kitchen tablets and screens with elapsed timers, priority flags, and 1-tap preparation status progression (`NEW` -> `CONFIRMED` -> `PREPARING` -> `READY` -> `SERVED`).
- **Menu Management (`/admin/menu`)**: Full CRUD with image file upload, category assignment, availability toggle, popular badge, dynamic variants builder, and extras builder.
- **Category Management (`/admin/categories`)**: Create, edit, reorder, enable/disable categories with image uploads.
- **QR Code Studio (`/admin/qr-codes`)**: Generate restaurant-wide and individual table QR codes, download PNG, download printable PDF, print standees, regenerate tokens, and enable/disable QR codes.
- **Table & Floor Plan Management (`/admin/tables`)**: Visual floor layout with color-coded statuses (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `CLEANING`) and guest reservation booking.
- **Order Management (`/admin/orders`)**: Search, filter by date and status, inspect items, update status, cancel with audit reason, and print thermal receipts.
- **Payment & Cashier Desk (`/admin/payments`)**: Support for Cash, Pay at Counter, Manual Confirmation, and Configurable Online Payment Sandbox (requires explicit provider confirmation before marking `PAID`), plus full/partial refunds.
- **Reports & Analytics (`/admin/reports`)**: Daily, weekly, monthly, and annual sales breakdowns, category sales, payment methods, best-selling items, PDF export, and Excel (CSV) export.
- **Restaurant Settings & RBAC (`/admin/settings`)**: Manage restaurant profile, currency, tax %, service charge %, menu visibility, ordering toggle, plus Super Admin user/role management and security audit logs.

---

## 2. Normalized PostgreSQL Database Schema (20 Tables)

Defined in `backend/prisma/schema.prisma` and `backend/prisma/migrations/20261110000000_init/migration.sql`:
1. `roles`
2. `permissions`
3. `users`
4. `restaurants`
5. `restaurant_settings`
6. `categories`
7. `menu_items`
8. `menu_item_images`
9. `menu_item_variants`
10. `menu_item_extras`
11. `restaurant_tables`
12. `qr_codes`
13. `orders`
14. `order_items`
15. `order_item_extras`
16. `payments`
17. `payment_transactions`
18. `reservations`
19. `notifications`
20. `audit_logs`

All monetary columns use `DECIMAL(10, 2)` (`@db.Decimal(10, 2)`).

---

## 3. Demo Accounts (Seeded Automatically)

| Role | Email | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `superadmin@aurelia-dining.com` | `Password123!` | Full system access, Staff & Role CRUD, Settings, Audit Logs |
| **Admin** | `admin@aurelia-dining.com` | `Password123!` | Dashboard, Menu, Categories, Tables, QR, Orders, Payments, Reports |
| **Cashier** | `cashier@aurelia-dining.com` | `Password123!` | Dashboard, Orders, Payments, Receipts, Tables |
| **Kitchen Staff** | `kitchen@aurelia-dining.com` | `Password123!` | Real-time Kitchen Display System (KDS) & Order Preparation |
| **Customer** | `customer@aurelia-dining.com` | `Password123!` | Digital Menu, Cart, Ordering, Real-time Order Tracking |

---

## 4. Running Locally on Windows (VS Code)

### Prerequisites
- **Node.js** v18+ (tested with v24)
- **Database**: Out of the box, `USE_PGLITE=true` runs an embedded PostgreSQL 16 engine (via `@electric-sql/pglite` + `pglite-prisma-adapter`) that persists data to `backend/prisma/pglite-data` with zero external setup required. To connect to an external PostgreSQL server (Neon, Supabase, or local Postgres service), set `USE_PGLITE=false` and set `DATABASE_URL` in `backend/.env`.

### Step-by-Step Local Startup

1. **Open the project in VS Code**:
   ```powershell
   cd "d:\Year  4\Proje\restaurant-management"
   ```

2. **Install Backend & Frontend Dependencies**:
   ```powershell
   pnpm install
   cd backend
   pnpm prisma:generate
   pnpm prisma:migrate
   pnpm prisma:seed
   ```

3. **Start the Backend API & Socket.IO Server (Terminal 1)**:
   ```powershell
   cd "d:\Year  4\Proje\restaurant-management\backend"
   pnpm dev
   ```
   The backend server starts on `http://localhost:5000` (and automatically runs migrations and seeds demo data if empty).

4. **Start the React (Vite) Frontend (Terminal 2)**:
   ```powershell
   cd "d:\Year  4\Proje\restaurant-management\frontend"
   pnpm dev
   ```
   Open `http://localhost:5173` in your browser.

---

## 5. Automated Testing

Run the automated 14-step end-to-end backend API & RBAC test suite and frontend component tests:

```powershell
# Run Backend 14-Step Workflow & Security Suite (Vitest + Supertest)
cd "d:\Year  4\Proje\restaurant-management\backend"
pnpm test

# Run Frontend Component & Cart Tests (Vitest + React Testing Library)
cd "d:\Year  4\Proje\restaurant-management\frontend"
pnpm test
```

---

## 6. Free-Tier Production Deployment Guide

### Verified Free-Tier Provider Comparison & Limitations
1. **Database — Neon PostgreSQL (Recommended Free Tier)**
   - **Included**: 1 GB storage per project, 100 CU-hours compute/month, scales to zero after 5 minutes of inactivity and wakes within milliseconds on new queries.
   - **Alternative (Supabase Free Tier)**: 500 MB database storage, 1 GB file storage, but **pauses automatically after 7 days of inactivity** requiring manual reactivation in dashboard.
   - *Avoid Render Free PostgreSQL for long-term persistence as it expires 30 days after creation.*
2. **Backend — Render Web Service (Free Tier)**
   - **Included**: 512 MB RAM, 750 free instance hours/month, native WebSocket (Socket.IO) support.
   - **Limitation**: Spins down after 15 minutes of inactivity (~45-60s cold start on first request). Upload images to cloud storage or external URLs in production since Render's local disk is ephemeral across deploys.
3. **Frontend — Vercel Hobby or Netlify Starter (Free Tier)**
   - **Included**: 100 GB bandwidth/month, automatic HTTPS, instant Git deployments.

### Deployment Steps
1. **Provision Neon PostgreSQL**:
   - Create a project at `https://neon.tech` and copy your pooled/direct PostgreSQL connection string (`postgresql://user:pass@ep-xyz.region.aws.neon.tech/neondb?sslmode=require`).
2. **Deploy Backend to Render**:
   - Create a **Web Service** on Render pointing to the `backend` root directory.
   - Build Command: `pnpm install && pnpm prisma:generate && pnpm exec prisma migrate deploy && pnpm prisma:seed`
   - Start Command: `pnpm start`
   - Environment Variables:
     - `NODE_ENV=production`
     - `PORT=5000`
     - `USE_PGLITE=false`
     - `DATABASE_URL=<your-neon-postgresql-url>`
     - `JWT_SECRET=<strong-random-64-char-secret>`
     - `FRONTEND_URL=https://your-frontend.vercel.app`
     - `ALLOWED_ORIGINS=https://your-frontend.vercel.app`
     - `PAYMENT_PROVIDER=SANDBOX`
3. **Deploy Frontend to Vercel**:
   - Import repository in Vercel with Root Directory set to `frontend`.
   - Framework Preset: `Vite`, Build Command: `pnpm build`, Output Directory: `dist`.
   - Environment Variables:
     - `VITE_API_URL=https://your-backend.onrender.com/api`
     - `VITE_SOCKET_URL=https://your-backend.onrender.com`
   - Add `vercel.json` (included in `frontend/vercel.json`) for SPA client-side routing.
