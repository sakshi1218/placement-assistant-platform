# PlacementHub — TPO-Only College Placement Management Platform

A multi-college Training & Placement Officer (TPO) platform built with **HTML, CSS, Vanilla JavaScript**, **Node.js + Express**, and **Prisma ORM** (SQLite out of the box, PostgreSQL-ready).

## Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (`frontend/`)
- **Backend:** Node.js, Express.js, JWT Authentication, Multer, SheetJS (`xlsx`), Nodemailer (`backend/`)
- **ORM & Database:** Prisma (`backend/prisma/schema.prisma`) with **SQLite** (`file:./dev.db`) out of the box (switchable to **PostgreSQL** via `provider = "postgresql"` and `DATABASE_URL`)

## Quick Start

```powershell
# 1. Install backend dependencies & initialize database (first time only)
cd backend
npm install
npx prisma generate
npx prisma db push
npm run seed
cd ..

# 2. Start the application (serves both HTML/CSS/JS UI and /api/* on port 3000)
npm start
```

Open **http://localhost:3000** in your browser.

## Switching to PostgreSQL

1. Update `datasource db { provider = "postgresql" url = env("DATABASE_URL") }` in `backend/prisma/schema.prisma`.
2. Set `DATABASE_URL="postgresql://postgres:password@localhost:5432/placement_assistant"` in `backend/.env`.
3. Run:
   ```powershell
   cd backend
   npx prisma db push
   npm run seed
   ```

## Bulk Email SMTP Configuration (Optional)

By default, bulk emails are written as `.eml` files in `backend/media/sent_emails/` (`LOCAL_OUTBOX` mode).
To send live emails, configure `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, and `EMAIL_PASS` in `backend/.env` and restart the server.

## Demo Login Credentials (2 Portal Views)

| View | Email | Password | Scope |
|---|---|---|---|
| **1. TPO View (ABCIT)** | `tpo@abcit.edu` | `Tpo@123` | ABC Institute of Technology (Drives, Students, Rounds, Offers, Mail) |
| **1. TPO View (XYZCE)** | `tpo@xyzce.edu` | `Tpo@123` | XYZ College of Engineering |
| **1. TPO View (NICS)** | `tpo@nics.edu` | `Tpo@123` | National Institute of Computer Studies |
| **2. Administration View (Central)** | `admin@placementassistant.edu` | `Admin@123` | All 3 Colleges (Colleges, Departments, TPO Accounts, Reports, Audits) |
| **2. Administration View (ABCIT)** | `admin@abcit.edu` | `Admin@123` | ABC Institute of Technology Administration |
