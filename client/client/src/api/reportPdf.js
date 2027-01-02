import { categoryLabel } from "./contract";
import { formatDay, formatMoney } from "./money";
import { getBudget, highlights, monthLabel, monthly, perDay } from "./insights";

const rs = (paise) => formatMoney(paise).replace("₹", "Rs. ");
const slug = (name) => String(name).normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "group";
const clean = (text) => String(text ?? "").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "?");

export async function downloadReportPdf({ group, expenses, balances }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 44;
  let y = M;

  const need = (h) => {
    if (y + h > H - M) {
      doc.addPage();
      y = M;
    }
  };
  const heading = (text) => {
    need(40);
    y += 12;
    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(15, 118, 110);
    doc.text(text, M, y);
    y += 8;
    doc.setDrawColor(200).line(M, y, W - M, y);
    y += 16;
    doc.setTextColor(0);
  };
  const line = (left, right, bold = false) => {
    need(16);
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(10.5);
    doc.text(clean(left), M, y, { maxWidth: W - 2 * M - 110 });
    if (right !== undefined) doc.text(clean(right), W - M, y, { align: "right" });
    y += 16;
  };

  const total = balances.totalSpent;
  doc.setFont("helvetica", "bold").setFontSize(20);
  doc.text(clean(`${group.name}: trip report`), M, y);
  y += 20;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(110);
  doc.text(`Created on ${new Date().toLocaleDateString()} with Kharcha Club — Apna group, apna hisaab.`, M, y);
  doc.setTextColor(0);
  y += 8;

  heading("Summary");
  line("Total spent", rs(total), true);
  line("Number of expenses", String(expenses.length));
  line("Average per day", rs(perDay(expenses, total)));
  const budget = getBudget(group.id);
  if (budget) line("Budget", `${rs(budget)} (${total > budget ? `${rs(total - budget)} over` : `${rs(budget - total)} left`})`);

  const months = monthly(expenses);
  if (months.length) {
    heading("Month by month");
    months.forEach((m) => line(monthLabel(m.key), rs(m.amount)));
  }

  const facts = highlights(expenses, balances.members);
  if (facts.length) {
    heading("Highlights");
    facts.forEach((f) => line(`${f.title}: ${f.text || (f.category ? categoryLabel(f.category) : formatDay(f.date))}`, f.amount !== undefined ? rs(f.amount) : ""));
  }

  heading("Who paid and who needs to pay");
  balances.members.forEach((m) =>
    line(`${m.name}  (paid ${rs(m.paid)}, share ${rs(m.owed)})`, m.net > 0 ? `will receive ${rs(m.net)}` : m.net < 0 ? `needs to pay ${rs(-m.net)}` : "settled up")
  );

  heading("All expenses");
  expenses.forEach((e) => line(`${formatDay(e.expenseDate)}  ${e.description}  (paid by ${e.paidBy.name})`, rs(e.amount)));

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(130);
    doc.text(`Page ${i} of ${pages}`, W / 2, H - 20, { align: "center" });
  }
  doc.save(`${slug(group.name)}-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}