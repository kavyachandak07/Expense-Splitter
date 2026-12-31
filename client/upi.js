// Validate the format locally. Only the UPI app can resolve the bank account.
export function preparePayment(name, upiId, amount) {
  const pn = name.trim();
  const pa = upiId.trim();
  const value = amount.trim();
  const errors = {};

  if (!pn || pn.length > 60 || /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(pn)) {
    errors.name = 'Enter the recipient’s name (up to 60 characters).';
  }
  if (pa.length > 255 || !/^[a-z0-9][a-z0-9._+-]*@[a-z0-9][a-z0-9.-]*[a-z0-9]$/i.test(pa)
      || pa.includes('..')) {
    errors.upiId = 'Enter a UPI ID like name@bank.';
  }
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value) || !/[1-9]/.test(value)) {
    errors.amount = 'Enter a positive amount with up to 9 rupee digits and 2 decimal places.';
  }
  if (Object.keys(errors).length) return { errors };

  // Keep paise exact and encode each parameter separately, including spaces in names.
  const [rupees, paise = ''] = value.split('.');
  const am = Number(rupees) + '.' + paise.padEnd(2, '0');
  const query = Object.entries({ pa, pn, am, cu: 'INR' })
    .map(([key, text]) => key + '=' + encodeURIComponent(text)).join('&');
  return { errors, url: 'upi://pay?' + query, amount: am, name: pn, upiId: pa };
}
