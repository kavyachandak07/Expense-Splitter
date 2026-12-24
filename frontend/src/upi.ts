/**
 * UPI payment links: upi://pay?pa=riya@okaxis&pn=Riya&am=70.00&cu=INR&tn=HostelSplit%20Room%20214
 *
 * A phone opens such a link in a UPI app with everything filled in, and the same text inside a
 * QR code can be scanned by any UPI app. The person still checks it and enters their PIN there:
 * a link can't move money by itself.
 */

interface UpiPayment {
  /** pa, "payee address": who gets the money. The backend has checked its characters. */
  upiId: string;
  /** pn, "payee name". */
  name: string;
  /** am, "amount": in rupees with two decimals. */
  amountPaise: number;
  /** tn, "transaction note": what the bank statement may show. */
  note: string;
}

export function upiLink({ upiId, name, amountPaise, note }: UpiPayment): string {
  const rupees = `${Math.floor(amountPaise / 100)}.${String(amountPaise % 100).padStart(2, "0")}`;
  return (
    `upi://pay?pa=${upiId}&pn=${encodeURIComponent(plainText(name))}` +
    `&am=${rupees}&cu=INR&tn=${encodeURIComponent(plainText(note))}`
  );
}

const MAX_TEXT_LENGTH = 50;

/** Letters (of any language), digits and single spaces only: apps may refuse other characters. */
function plainText(text: string): string {
  const cleaned = text.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  return [...cleaned].slice(0, MAX_TEXT_LENGTH).join("").trim();
}
