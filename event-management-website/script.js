const menuBtn = document.getElementById("menuBtn");
const nav = document.getElementById("nav");

menuBtn.addEventListener("click", () => nav.classList.toggle("nav-open"));
document.querySelectorAll("nav a").forEach(link => link.addEventListener("click", () => nav.classList.remove("nav-open")));

document.querySelectorAll(".book-event").forEach(button => {
  button.addEventListener("click", () => {
    document.getElementById("eventName").value = button.dataset.event;
    document.getElementById("booking").scrollIntoView({ behavior: "smooth" });
  });
});

const passPrices = { Single: 999, Couple: 1799, VIP: 2999 };

document.getElementById("bookingForm").addEventListener("submit", e => {
  e.preventDefault();

  const booking = {
    event: document.getElementById("eventName").value,
    name: document.getElementById("fullName").value.trim(),
    phone: document.getElementById("phone").value.trim(),
    pass: document.getElementById("passType").value,
    quantity: Number(document.getElementById("quantity").value),
    email: document.getElementById("email").value.trim(),
    bookedAt: new Date().toISOString()
  };

  booking.total = passPrices[booking.pass] * booking.quantity;

  const bookings = JSON.parse(localStorage.getItem("eventoraBookings") || "[]");
  bookings.push(booking);
  localStorage.setItem("eventoraBookings", JSON.stringify(bookings));

  document.getElementById("bookingMessage").textContent =
    `Booking saved! ${booking.pass} pass × ${booking.quantity}. Total: ₹${booking.total.toLocaleString("en-IN")}.`;

  e.target.reset();
});

document.getElementById("contactForm").addEventListener("submit", e => {
  e.preventDefault();
  document.getElementById("contactMessage").textContent = "Thanks! Your inquiry has been recorded.";
  e.target.reset();
});

function updateCountdown() {
  const target = new Date("2026-12-31T20:00:00+05:30").getTime();
  const now = Date.now();
  const diff = Math.max(0, target - now);

  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);

  document.getElementById("days").textContent = String(days).padStart(2, "0");
  document.getElementById("hours").textContent = String(hours).padStart(2, "0");
  document.getElementById("minutes").textContent = String(minutes).padStart(2, "0");
  document.getElementById("seconds").textContent = String(seconds).padStart(2, "0");
}
updateCountdown();
setInterval(updateCountdown, 1000);
