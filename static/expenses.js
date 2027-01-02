// The expense form, expense list and balances on a group's page.
// Uses api(), byId(), listItem() and message from app.js.

let group = null;      // the group on screen
let myId = null;       // the logged-in user's id
let editingId = null;  // the expense being edited, or null when adding

const form = byId("expense-form");
const rupees = (paise) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nameOf = (id) => group.members.find((m) => m.id === id).name;

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text; // always shown as text, never run as code
  return node;
}

// One row per member: a tick box, the name, and an amount or percent box.
function buildMemberRows() {
  byId("split-rows").replaceChildren(...group.members.map((member) => {
    const row = document.createElement("div");
    row.className = "split-row";
    row.dataset.id = member.id;

    const label = document.createElement("label");
    const tick = document.createElement("input");
    tick.type = "checkbox";
    tick.checked = true;
    label.append(tick, " " + member.name);

    const value = document.createElement("input");
    value.inputMode = "decimal";
    value.setAttribute("aria-label", "Share of " + member.name);

    row.append(label, value);
    return row;
  }));
}

function updateSplitBoxes() {
  const type = form.elements.split_type.value;
  for (const row of byId("split-rows").children) {
    const [tick, value] = row.querySelectorAll("input");
    value.hidden = type === "equal";
    value.disabled = !tick.checked;
    value.placeholder = type === "percent" ? "%" : "₹";
  }
}

function resetExpenseForm() {
  editingId = null;
  form.reset();
  buildMemberRows();
  byId("payer").value = String(myId);
  byId("expense-title").textContent = "Add an expense";
  byId("save-expense").textContent = "Add expense";
  byId("cancel-edit").hidden = true;
  updateSplitBoxes();
}

function startEditing(expense) {
  resetExpenseForm();
  editingId = expense.id;
  form.elements.description.value = expense.description;
  form.elements.amount.value = (expense.amount / 100).toFixed(2);
  form.elements.payer_id.value = String(expense.payer_id);
  form.elements.split_type.value = expense.split_type;
  for (const row of byId("split-rows").children) {
    const share = expense.shares.find((s) => s.user_id === Number(row.dataset.id));
    const [tick, value] = row.querySelectorAll("input");
    tick.checked = Boolean(share);
    if (share && expense.split_type === "exact") value.value = (share.share / 100).toFixed(2);
    if (share && expense.split_type === "percent") value.value = String(share.percent / 100);
  }
  byId("expense-title").textContent = "Edit expense";
  byId("save-expense").textContent = "Save changes";
  byId("cancel-edit").hidden = false;
  updateSplitBoxes();
  form.scrollIntoView();
}

function expenseItem(expense) {
  const names = expense.shares.map((s) => `${nameOf(s.user_id)} ${rupees(s.share)}`).join(", ");
  const item = listItem(element("strong", `${expense.description}: ${rupees(expense.amount)}`));
  item.append(
    element("div", `${nameOf(expense.payer_id)} paid on ${expense.created_at}`),
    element("small", "Split: " + names),
  );

  const edit = element("button", "Edit");
  edit.type = "button";
  edit.addEventListener("click", () => startEditing(expense));

  const remove = element("button", "Delete");
  remove.type = "button";
  remove.addEventListener("click", async () => {
    if (!confirm(`Delete "${expense.description}"?`)) return;
    message.textContent = "";
    try {
      await api(`/api/groups/${group.id}/expenses/${expense.id}`, undefined, "DELETE");
      if (editingId === expense.id) resetExpenseForm();
    } catch (error) {
      message.textContent = error.message;
    }
    await refreshMoney();
  });

  const buttons = document.createElement("div");
  buttons.append(edit, " ", remove);
  item.append(buttons);
  return item;
}

// Fetch balances and expenses again and redraw them.
async function refreshMoney() {
  const id = group.id;
  const [balances, expenses, plan, payments] = await Promise.all([
    api(`/api/groups/${id}/balances`),
    api(`/api/groups/${id}/expenses`),
    api(`/api/groups/${id}/settle-plan`),
    api(`/api/groups/${id}/settlements`),
  ]);
  if (group.id !== id) return; // another group was opened meanwhile

  // Someone may have joined since the page was opened.
  if (balances.length !== group.members.length) return showPage();

  byId("balance-list").replaceChildren(...balances.map((b) => {
    let text = `${b.name} is settled up`;
    if (b.net > 0) text = `${b.name} gets back ${rupees(b.net)}`;
    if (b.net < 0) text = `${b.name} owes ${rupees(-b.net)}`;
    const item = listItem(text);
    if (b.net !== 0) item.className = b.net > 0 ? "gets" : "owes";
    return item;
  }));
  drawSettleUp(plan, payments);
  byId("expense-list").replaceChildren(...expenses.map(expenseItem));
  byId("no-expenses").hidden = expenses.length > 0;
}

// Called by app.js when a group is opened.
async function showMoney(openedGroup, userId) {
  group = openedGroup;
  myId = userId;
  byId("balance-list").replaceChildren();
  byId("expense-list").replaceChildren();
  byId("plan-list").replaceChildren();
  byId("payment-list").replaceChildren();
  byId("all-settled").hidden = true;
  byId("no-expenses").hidden = true;
  byId("no-payments").hidden = true;
  byId("payer").replaceChildren(...group.members.map((m) => new Option(m.name, m.id)));
  resetExpenseForm();
  await refreshMoney();
}

byId("split-rows").addEventListener("change", updateSplitBoxes);
form.elements.split_type.addEventListener("change", updateSplitBoxes);
byId("cancel-edit").addEventListener("click", resetExpenseForm);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  const shares = {};
  for (const row of byId("split-rows").children) {
    const [tick, value] = row.querySelectorAll("input");
    if (tick.checked) shares[row.dataset.id] = value.value;
  }
  const data = {
    description: form.elements.description.value,
    amount: form.elements.amount.value,
    payer_id: Number(form.elements.payer_id.value),
    split_type: form.elements.split_type.value,
    shares,
  };
  const path = `/api/groups/${group.id}/expenses`;
  const button = byId("save-expense");
  button.disabled = true; // stops a double tap from adding it twice
  try {
    if (editingId) await api(`${path}/${editingId}`, data, "PUT");
    else await api(path, data);
    resetExpenseForm();
    await refreshMoney();
  } catch (error) {
    message.textContent = error.message;
    message.scrollIntoView();
  } finally {
    button.disabled = false;
  }
});
