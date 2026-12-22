export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/;

export const GROUP_CATEGORIES = [
  "Room",
  "Mess / Canteen",
  "Trip",
  "Club",
  "Other",
];

export const PENDING_INVITE_KEY = "pending_invite_code";

export function validateUpiId(rawValue) {
  const cleaned = (rawValue || "").trim();
  if (!cleaned) {
    return { valid: true, value: null, error: "" };
  }
  if (!UPI_ID_REGEX.test(cleaned)) {
    return {
      valid: false,
      value: cleaned,
      error: "Enter a valid UPI ID (e.g. name@oksbi)",
    };
  }
  return { valid: true, value: cleaned, error: "" };
}
