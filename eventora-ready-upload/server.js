require("dotenv").config();
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const QRCode = require("qrcode");
const Razorpay = require("razorpay");
const { v4: uuidv4 } = require("uuid");
const { db, initDb, getEvents } = require("./src/db");
const { signAdmin, requireAdmin } = require("./src/auth");

initDb();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(express.json({
  limit: "1mb",
  verify: (req, res, buf) => { req.rawBody = buf; }
}));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", rateLimit({ windowMs: 60 * 1000, max: 120 }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });

function razorpayReady() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}
function rp() {
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
  });
}
function cleanText(value, max=120) {
  return String(value || "").trim().slice(0, max);
}
function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function getEvent(eventId) {
  return getEvents().find(e => e.id === eventId);
}
function createQrPayload(booking) {
  return JSON.stringify({
    ticket: booking.id,
    event: booking.event_id,
    guest: booking.guest_name,
    qty: booking.quantity
  });
}
async function attachQr(bookingId) {
  const booking = db.prepare("SELECT * FROM bookings WHERE id=?").get(bookingId);
  const qr = await QRCode.toDataURL(createQrPayload(booking), { margin: 1, width: 320 });
  db.prepare("UPDATE bookings SET qr_data_url=? WHERE id=?").run(qr, bookingId);
  return db.prepare("SELECT * FROM bookings WHERE id=?").get(bookingId);
}

app.get("/api/health", (req,res) => res.json({ ok:true, service:"Eventora V3" }));

app.get("/api/config", (req,res) => {
  res.json({
    paymentMode: razorpayReady() ? "razorpay" : "demo",
    razorpayKeyId: razorpayReady() ? process.env.RAZORPAY_KEY_ID : null
  });
});

app.get("/api/events", (req,res) => res.json(getEvents()));

app.post("/api/admin/login", authLimiter, (req,res) => {
  const email = cleanText(req.body.email, 180).toLowerCase();
  const password = String(req.body.password || "");
  const admin = db.prepare("SELECT * FROM admins WHERE email=?").get(email);
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ error:"Invalid email or password" });
  }
  res.json({ token: signAdmin(admin), admin:{ email:admin.email } });
});

app.post("/api/bookings", async (req,res) => {
  try {
    const eventId = cleanText(req.body.eventId, 80);
    const guestName = cleanText(req.body.name, 100);
    const phone = cleanText(req.body.phone, 30);
    const email = cleanText(req.body.email, 180).toLowerCase();
    const passType = cleanText(req.body.passType, 40);
    const quantity = Math.max(1, Math.min(10, Number(req.body.quantity || 1)));

    if (!guestName || !phone || !validEmail(email)) {
      return res.status(400).json({ error:"Please enter valid contact details" });
    }

    const event = getEvent(eventId);
    if (!event) return res.status(404).json({ error:"Event not found" });
    if (!Object.prototype.hasOwnProperty.call(event.passes, passType)) {
      return res.status(400).json({ error:"Invalid pass type" });
    }
    if (quantity > event.remaining) {
      return res.status(409).json({ error:`Only ${event.remaining} tickets remain` });
    }

    const amount = event.passes[passType] * quantity;
    const id = "EVT-" + uuidv4().split("-")[0].toUpperCase();
    let status = razorpayReady() ? "payment-pending" : "demo-confirmed";
    let orderId = null;

    if (razorpayReady()) {
      const order = await rp().orders.create({
        amount: amount * 100,
        currency: "INR",
        receipt: id,
        notes: { bookingId:id, eventId }
      });
      orderId = order.id;
    }

    db.prepare(`
      INSERT INTO bookings
      (id,event_id,guest_name,phone,email,pass_type,quantity,amount,status,razorpay_order_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id,eventId,guestName,phone,email,passType,quantity,amount,status,orderId,new Date().toISOString()
    );

    let booking = db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
    if (status === "demo-confirmed") booking = await attachQr(id);

    res.json({
      booking,
      paymentRequired: razorpayReady(),
      razorpayKeyId: razorpayReady() ? process.env.RAZORPAY_KEY_ID : null
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error:"Could not create booking" });
  }
});

app.post("/api/payments/verify", async (req,res) => {
  if (!razorpayReady()) return res.status(400).json({ error:"Razorpay is not configured" });

  const bookingId = cleanText(req.body.bookingId, 80);
  const orderId = cleanText(req.body.razorpay_order_id, 120);
  const paymentId = cleanText(req.body.razorpay_payment_id, 120);
  const signature = cleanText(req.body.razorpay_signature, 200);

  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`).digest("hex");

  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature || ""))) {
    return res.status(400).json({ error:"Payment verification failed" });
  }

  const booking = db.prepare("SELECT * FROM bookings WHERE id=?").get(bookingId);
  if (!booking || booking.razorpay_order_id !== orderId) {
    return res.status(404).json({ error:"Booking not found" });
  }

  db.prepare(`
    UPDATE bookings SET status='confirmed', razorpay_payment_id=? WHERE id=?
  `).run(paymentId, bookingId);

  res.json({ booking: await attachQr(bookingId) });
});

app.post("/api/razorpay/webhook", (req,res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error:"Webhook secret not configured" });

  const signature = req.headers["x-razorpay-signature"];
  const digest = crypto.createHmac("sha256", secret).update(req.rawBody).digest("hex");
  if (digest !== signature) return res.status(400).json({ error:"Invalid webhook signature" });

  res.json({ received:true });
});

app.get("/api/tickets/:id", (req,res) => {
  const booking = db.prepare("SELECT * FROM bookings WHERE id=?").get(cleanText(req.params.id,80));
  if (!booking) return res.status(404).json({ error:"Ticket not found" });
  if (!["confirmed","demo-confirmed"].includes(booking.status)) {
    return res.status(403).json({ error:"Ticket is not confirmed" });
  }
  res.json(booking);
});

app.get("/api/admin/stats", requireAdmin, (req,res) => {
  const total = db.prepare("SELECT COUNT(*) c FROM bookings").get().c;
  const confirmed = db.prepare("SELECT COUNT(*) c FROM bookings WHERE status IN ('confirmed','demo-confirmed')").get().c;
  const tickets = db.prepare("SELECT COALESCE(SUM(quantity),0) s FROM bookings WHERE status IN ('confirmed','demo-confirmed')").get().s;
  const revenue = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bookings WHERE status IN ('confirmed','demo-confirmed')").get().s;
  const checkedIn = db.prepare("SELECT COUNT(*) c FROM bookings WHERE checked_in=1").get().c;
  res.json({ total, confirmed, tickets, revenue, checkedIn });
});

app.get("/api/admin/bookings", requireAdmin, (req,res) => {
  const rows = db.prepare(`
    SELECT b.*, e.name AS event_name
    FROM bookings b JOIN events e ON e.id=b.event_id
    ORDER BY datetime(b.created_at) DESC
  `).all();
  res.json(rows);
});

app.post("/api/admin/checkin", requireAdmin, (req,res) => {
  const ticketId = cleanText(req.body.ticketId, 80);
  const booking = db.prepare("SELECT * FROM bookings WHERE id=?").get(ticketId);
  if (!booking) return res.status(404).json({ error:"Ticket not found" });
  if (!["confirmed","demo-confirmed"].includes(booking.status)) {
    return res.status(403).json({ error:"Ticket is not confirmed" });
  }
  if (booking.checked_in) {
    return res.status(409).json({ error:`Already checked in at ${booking.checked_in_at}` });
  }
  const at = new Date().toISOString();
  db.prepare("UPDATE bookings SET checked_in=1, checked_in_at=? WHERE id=?").run(at, ticketId);
  res.json({ ok:true, checkedInAt:at, booking:db.prepare("SELECT * FROM bookings WHERE id=?").get(ticketId) });
});

app.listen(PORT, () => {
  console.log(`Eventora V3: http://localhost:${PORT}`);
  console.log(`Admin: http://localhost:${PORT}/admin.html`);
  console.log(`Check-in: http://localhost:${PORT}/checkin.html`);
  console.log(`Payments: ${razorpayReady() ? "Razorpay" : "DEMO"}`);
});