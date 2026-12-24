# StockRoom — Greenkettle Pharmacy Group

Multi-branch pharmacy inventory and stock management platform built with Next.js (App Router), TypeScript, Tailwind CSS, Prisma, and PostgreSQL (PGlite local dev server).

## Quick Start

```bash
npm install
npm run db:push
npm run db:seed
npm run dev
```

Open http://localhost:3000.

## Demo Development Accounts

All seeded demo accounts use the local development password `StockRoom#2026`:

| Username | Full Name | Role | Assigned Sites |
| --- | --- | --- | --- |
| `meera` | Meera Kulkarni | Administrator | All sites |
| `suresh` | Suresh Patil | Warehouse Manager | Satpur warehouse |
| `anita` | Dr. Anita Deshpande | Pharmacist | College Road |
| `storemgr` | Rajesh Joshi | Store Manager | College Road, Nashik Road, Store 3, Store 5 |
| `nashikmgr` | Kavita Deshmukh | Store Manager | Nashik Road |
| `staff` | Priya Sharma | Store Staff | College Road |

## Tests

```bash
npm run test:unit
npm run test:e2e
```
