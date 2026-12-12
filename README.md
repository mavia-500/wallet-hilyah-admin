# Hilyah Admin

Separate admin panel for Hilyah. Uses the **same MongoDB** as the storefront (`ecoom-wallet-app`).

## Setup

1. Copy env file:

```bash
copy .env.example .env.local
```

2. Put the same `MONGO_URI` from the store `.env.local` into this app’s `.env.local`.
3. Set a `JWT_SECRET`.
4. Add the same WhatsApp bot env as the store:

```env
WHATSAPP_BOT_URL=...
WHATSAPP_BOT_SECRET=...
WHATSAPP_SEND_DELAY_MS=75000
```

5. Install and run:

```bash
npm install
npm run dev
```

Open [http://localhost:3001](http://localhost:3001)

## Features

- Admin login (`/`)
- Products upload (`/dashboard`)
- Orders list + detail (`/orders`)
- **Auto WhatsApp confirmations** on the Orders page:
  - Sends pending orders one by one
  - Waits ~75s (+ jitter) between messages
  - Skips already-sent / invalid phone
  - Max 3 attempts per order
  - Storefront checkout WhatsApp send is **kept** and unchanged

## APIs

- `POST /api/admin` — login
- `POST /api/products` — create product
- `GET /api/orders` — list orders
- `GET /api/orders/[orderId]` — order detail
- `GET|POST /api/whatsapp/send-next` — auto-send next pending confirmation
