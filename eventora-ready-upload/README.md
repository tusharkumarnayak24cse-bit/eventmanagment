# Eventora V3

A fuller event-management and ticketing platform built with Node.js, Express and SQLite.

## What was upgraded

- SQLite database instead of JSON booking files
- Secure admin login with bcrypt password hashing
- JWT admin sessions
- Rate limiting
- Helmet security headers
- Ticket inventory and capacity tracking
- Razorpay-ready checkout
- Server-side Razorpay signature verification
- Razorpay webhook verification endpoint
- QR-code ticket generation
- Gate check-in page
- Duplicate check-in prevention
- Admin booking dashboard
- Revenue, booking, ticket and check-in stats
- Responsive public website

## Run locally

Install Node.js, then:

```bash
npm install
```

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Edit `.env` and set a strong JWT secret and admin password.

Then:

```bash
npm start
```

Open:

- Public website: http://localhost:3000
- Admin dashboard: http://localhost:3000/admin.html
- Check-in page: http://localhost:3000/checkin.html

## Default local admin

The example values are:

- Email: `admin@eventora.local`
- Password: `ChangeThis123!`

Change them before using the project beyond local testing.

## Payments

With blank Razorpay keys, Eventora runs in **demo mode** and confirms bookings automatically.

For Razorpay checkout, set:

```env
RAZORPAY_KEY_ID=your_key_id
RAZORPAY_KEY_SECRET=your_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

Restart the app.

## Database

The app creates this file automatically:

`data/eventora.db`

It contains admins, events, passes and bookings.

## Production checklist

Before a real public launch:

1. Use HTTPS behind a reverse proxy or hosting platform.
2. Use a strong JWT secret.
3. Change the default admin email/password.
4. Configure Razorpay test keys first, then live keys.
5. Add a real transactional email/WhatsApp provider for ticket delivery.
6. Configure Razorpay webhooks.
7. Add database backups.
8. Consider PostgreSQL when traffic grows.
9. Add terms, privacy policy, cancellation/refund policy and tax/GST handling as required.
10. Test the complete booking, payment, refund and check-in flow before ticket sales go live.
