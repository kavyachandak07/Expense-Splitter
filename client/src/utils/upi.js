export function generateUpiLink({ upiId, payeeName, amount, note }) {
  if (!upiId || !upiId.includes('@') || !amount || Number(amount) <= 0) {
    return null;
  }

  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: payeeName || 'Friend',
    am: Number(amount).toFixed(2),
    cu: 'INR',
    tn: note || 'Hisaab-Kitaab Settlement',
  });

  return `upi://pay?${params.toString()}`;
}