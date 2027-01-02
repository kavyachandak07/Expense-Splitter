// The "Settle up" list and payment history on a group's page.
// Uses helpers from app.js and expenses.js.

async function sendPayment(path, data, method) {
  message.textContent = "";
  try {
    await api(path, data, method);
  } catch (error) {
    message.textContent = error.message;
    message.scrollIntoView();
  }
  await refreshMoney();
}

function planItem(step) {
  const text = `${nameOf(step.from_id)} pays ${nameOf(step.to_id)} ${rupees(step.amount)}`;
  const item = listItem(text + " ");
  const button = element("button", "Record payment");
  button.type = "button";
  button.addEventListener("click", async () => {
    // The suggested amount is filled in; a smaller part-payment can be typed.
    const amount = prompt(text + "\nAmount paid (₹):", (step.amount / 100).toFixed(2));
    if (amount === null) return; // cancelled
    button.disabled = true;
    await sendPayment(`/api/groups/${group.id}/settlements`,
      { from_id: step.from_id, to_id: step.to_id, amount });
    button.disabled = false;
  });
  item.append(button);
  return item;
}

function paymentItem(payment) {
  const text = `${nameOf(payment.from_id)} paid ${nameOf(payment.to_id)} ${rupees(payment.amount)}`;
  const item = listItem(`${text} on ${payment.created_at} `);
  const button = element("button", "Undo");
  button.type = "button";
  button.addEventListener("click", async () => {
    if (!confirm(`Remove this record?\n${text}`)) return;
    await sendPayment(`/api/groups/${group.id}/settlements/${payment.id}`, undefined, "DELETE");
  });
  item.append(button);
  return item;
}

function drawSettleUp(plan, payments) {
  byId("plan-list").replaceChildren(...plan.map(planItem));
  byId("all-settled").hidden = plan.length > 0;
  byId("payment-list").replaceChildren(...payments.map(paymentItem));
  byId("no-payments").hidden = payments.length > 0;
}
