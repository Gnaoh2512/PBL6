/**
 * Icon + colour tone for a notification, chosen from its `type`.
 * Exact types come first (they keep the look they already had); anything else is matched by keyword,
 * so new backend types such as BOOKING_CANCELED or PAYMENT_RECEIVED still get a fitting icon.
 */
const EXACT = {
  CLEANING: { icon: "bi-stars", tone: "cleaning" },
  MAINTENANCE: { icon: "bi-tools", tone: "maintenance" },
  SERVICE_REQUEST: { icon: "bi-bell", tone: "service" },
  BOOKING: { icon: "bi-calendar-check", tone: "booking" },
};

// Order matters: the first matching keyword wins, so specific words go before general ones.
const KEYWORDS = [
  [["CHECK_IN", "CHECKIN"], { icon: "bi-box-arrow-in-right", tone: "success" }],
  [["CHECK_OUT", "CHECKOUT"], { icon: "bi-box-arrow-right", tone: "booking" }],
  [["NO_SHOW"], { icon: "bi-person-x", tone: "danger" }],
  [["CANCEL", "REJECT"], { icon: "bi-calendar-x", tone: "danger" }],
  [["EXPIRE", "OVERDUE", "LATE"], { icon: "bi-hourglass-bottom", tone: "warning" }],
  [["REFUND"], { icon: "bi-arrow-counterclockwise", tone: "warning" }],
  [["DEPOSIT"], { icon: "bi-cash-coin", tone: "warning" }],
  [["PAYMENT", "PAID", "INVOICE", "RECEIPT", "TRANSACTION"], { icon: "bi-credit-card-2-front", tone: "success" }],
  [["VOUCHER", "PROMO", "COUPON", "DISCOUNT", "OFFER"], { icon: "bi-ticket-perforated", tone: "loyalty" }],
  [["LOYALTY", "TIER", "POINT", "MEMBER"], { icon: "bi-gem", tone: "loyalty" }],
  [["SHIFT", "SCHEDULE", "ROSTER"], { icon: "bi-calendar-week", tone: "info" }],
  [["EQUIPMENT", "DEVICE"], { icon: "bi-cpu", tone: "maintenance" }],
  [["INSPECT"], { icon: "bi-patch-check", tone: "success" }],
  [["ROOM"], { icon: "bi-door-open", tone: "booking" }],
  [["REVIEW", "FEEDBACK", "RATING"], { icon: "bi-star", tone: "loyalty" }],
  [["ACCOUNT", "PASSWORD", "SECURITY", "LOGIN"], { icon: "bi-shield-lock", tone: "info" }],
  [["MESSAGE", "CHAT", "ASSISTANT"], { icon: "bi-chat-dots", tone: "info" }],
  [["ALERT", "WARNING", "URGENT", "EMERGENCY"], { icon: "bi-exclamation-triangle", tone: "danger" }],
  [["SYSTEM", "ANNOUNCEMENT", "NEWS", "BROADCAST"], { icon: "bi-megaphone", tone: "info" }],
];

export function notificationVisual(item) {
  const type = String(item?.type || "").toUpperCase();
  if (EXACT[type]) return EXACT[type];
  const hit = KEYWORDS.find(([words]) => words.some((w) => type.includes(w)));
  if (hit) return hit[1];
  return { icon: item?.isRead ? "bi-bell" : "bi-bell-fill", tone: "default" };
}
