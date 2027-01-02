import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney, parsePercent, parseRupees } from "../api/money";
import { splitBill } from "../api/billSplit";
import { shareText, whatsappLink } from "../api/time";
import { Avatar } from "../components/Bits";
import { Alert } from "../components/Fields";
import "./calculator.css";

function specOf(c) {
  const raw = c.value.trim();
  const v = raw === "" ? 0 : c.mode === "fixed" ? parseRupees(raw) : parsePercent(raw);
  return { spec: { mode: c.mode, value: v ?? 0, split: c.split }, invalid: v === null };
}

function ChargeBox({ id, label, hint, charge, onChange, total }) {
  const set = (patch) => onChange({ ...charge, ...patch });
  return (
    <fieldset className="bs-charge">
      <legend>{label}</legend>
      <div className="bs-line">
        <div className="bs-seg" role="group" aria-label={`${label} type`}>
          <button type="button" className={charge.mode === "percent" ? "on" : ""} aria-pressed={charge.mode === "percent"} onClick={() => set({ mode: "percent" })}>
            %
          </button>
          <button type="button" className={charge.mode === "fixed" ? "on" : ""} aria-pressed={charge.mode === "fixed"} onClick={() => set({ mode: "fixed" })}>
            ₹ fixed
          </button>
        </div>
        <input id={id} aria-label={`${label} ${charge.mode === "fixed" ? "amount in rupees" : "percentage"}`} inputMode="decimal" placeholder={charge.mode === "fixed" ? "₹ amount" : "e.g. 5"} value={charge.value} onChange={(e) => set({ value: e.target.value })} />
      </div>
      <div className="bs-seg bs-split" role="group" aria-label={`How to divide ${label}`}>
        <button type="button" className={charge.split === "proportional" ? "on" : ""} aria-pressed={charge.split === "proportional"} onClick={() => set({ split: "proportional" })}>
          By what each ordered
        </button>
        <button type="button" className={charge.split === "equal" ? "on" : ""} aria-pressed={charge.split === "equal"} onClick={() => set({ split: "equal" })}>
          Equally
        </button>
      </div>
      <p className="hint">{total > 0 ? <>Adds <strong>{formatMoney(total)}</strong> to the bill. {hint}</> : hint}</p>
    </fieldset>
  );
}

let nextId = 10;
const uid = () => `x${nextId++}`;
const START_PEOPLE = [
  { id: "p1", name: "Me" },
  { id: "p2", name: "Friend 1" },
];

export default function Calculator() {
  const [people, setPeople] = useState(START_PEOPLE);
  const [items, setItems] = useState(() => [{ id: uid(), name: "", price: "", sharedBy: START_PEOPLE.map((p) => p.id) }]);
  const [tax, setTax] = useState({ mode: "percent", value: "5", split: "proportional" });
  const [tip, setTip] = useState({ mode: "percent", value: "0", split: "proportional" });
  const [message, setMessage] = useState("");

  const taxSpec = specOf(tax);
  const tipSpec = specOf(tip);

  const parsedItems = items.map((it) => ({ ...it, paise: parseRupees(it.price) || 0 }));
  const result = useMemo(
    () =>
      splitBill({
        people,
        items: parsedItems.map((it) => ({ name: it.name, price: it.paise, sharedBy: it.sharedBy })),
        tax: taxSpec.spec,
        tip: tipSpec.spec,
      }),
    [people, items, tax, tip]
  );

  const unassigned = parsedItems.filter((it) => it.paise > 0 && it.sharedBy.length === 0);

  const setPerson = (id, name) => setPeople(people.map((p) => (p.id === id ? { ...p, name } : p)));
  const addPerson = () => people.length < 12 && setPeople([...people, { id: uid(), name: `Friend ${people.length}` }]);
  const removePerson = (id) => {
    if (people.length <= 1) return;
    setPeople(people.filter((p) => p.id !== id));
    setItems(items.map((it) => ({ ...it, sharedBy: it.sharedBy.filter((x) => x !== id) })));
  };

  const setItem = (id, patch) => setItems(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  const toggle = (it, pid) => setItem(it.id, { sharedBy: it.sharedBy.includes(pid) ? it.sharedBy.filter((x) => x !== pid) : [...it.sharedBy, pid] });
  const addItem = () => items.length < 40 && setItems([...items, { id: uid(), name: "", price: "", sharedBy: people.map((p) => p.id) }]);

  const summary = () =>
    [
      "Bill split (Expense Splitter)",
      ...result.rows.filter((r) => r.total > 0).map((r) => `• ${r.name}: ${formatMoney(r.total)}`),
      `Total: ${formatMoney(result.total)}${result.tax ? ` (tax ${formatMoney(result.tax)}` : ""}${result.tip ? `${result.tax ? ", " : " ("}tip ${formatMoney(result.tip)}` : ""}${result.tax || result.tip ? ")" : ""}`,
    ].join("\n");

  async function onShare() {
    const r = await shareText(summary(), "Bill split");
    setMessage(r === "copied" ? "Copied. Paste it in your group chat." : r === "failed" ? "Could not share from this browser." : "");
  }

  return (
    <>
      <Link to="/" className="back-link">
        ← Groups
      </Link>
      <div className="page-head">
        <div>
          <h1>Split a bill</h1>
          <p className="subtitle">For a restaurant bill or a shared order. Tick who shared each dish. Nothing is saved.</p>
        </div>
      </div>

      <section className="panel" aria-labelledby="ppl-h">
        <h2 id="ppl-h">Who is eating?</h2>
        <ul className="people-edit">
          {people.map((p) => (
            <li key={p.id}>
              <Avatar name={p.name} />
              <input aria-label="Name" value={p.name} maxLength={30} onChange={(e) => setPerson(p.id, e.target.value)} />
              {people.length > 1 && (
                <button className="btn link danger-text" onClick={() => removePerson(p.id)} aria-label={`Remove ${p.name}`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {people.length < 12 && (
          <button className="btn ghost small" onClick={addPerson}>
            + Add person
          </button>
        )}
      </section>

      <section className="panel" aria-labelledby="itm-h">
        <h2 id="itm-h">Dishes and items</h2>
        <ul className="item-list">
          {items.map((it, i) => (
            <li key={it.id} className="item-card">
              <div className="item-top">
                <input aria-label={`Item ${i + 1} name`} placeholder="Item (optional)" value={it.name} maxLength={40} onChange={(e) => setItem(it.id, { name: e.target.value })} />
                <input aria-label={`Item ${i + 1} price in rupees`} inputMode="decimal" placeholder="₹ price" value={it.price} onChange={(e) => setItem(it.id, { price: e.target.value })} />
              </div>
              <div className="chips-pick" role="group" aria-label={`Who shared item ${i + 1}`}>
                {people.map((p) => (
                  <button key={p.id} type="button" className={`pick ${it.sharedBy.includes(p.id) ? "on" : ""}`} aria-pressed={it.sharedBy.includes(p.id)} onClick={() => toggle(it, p.id)}>
                    {p.name || "?"}
                  </button>
                ))}
                <button type="button" className="pick all" onClick={() => setItem(it.id, { sharedBy: it.sharedBy.length === people.length ? [] : people.map((p) => p.id) })}>
                  Everyone
                </button>
              </div>
              {items.length > 1 && (
                <button className="btn link danger-text" onClick={() => setItems(items.filter((x) => x.id !== it.id))}>
                  Remove item
                </button>
              )}
            </li>
          ))}
        </ul>
        <button className="btn ghost small" onClick={addItem}>
          + Add item
        </button>

        <div className="bs-charges">
          <ChargeBox id="c-tax" label="Tax / GST" hint="Usually 5% or 18% on a restaurant bill." charge={tax} onChange={setTax} total={result.tax} />
          <ChargeBox id="c-tip" label="Tip / service charge" hint="Optional. Pick % or a fixed amount." charge={tip} onChange={setTip} total={result.tip} />
        </div>
        {(taxSpec.invalid || tipSpec.invalid) && <p className="field-error">Enter a valid number: a percentage between 0 and 100, or an amount in rupees.</p>}
        {unassigned.length > 0 && <p className="field-error">{unassigned.length === 1 ? "One item has" : `${unassigned.length} items have`} nobody ticked, so it is not counted yet.</p>}
      </section>

      <section className="panel" aria-labelledby="res-h">
        <h2 id="res-h">Each person pays</h2>
        {result.total === 0 ? (
          <p className="subtitle">Add a price above and the split appears here.</p>
        ) : (
          <>
            <ul className="list">
              {result.rows.map((r) => (
                <li key={r.id} className="row">
                  <Avatar name={r.name} />
                  <span className="row-main">
                    <span className="row-title">{r.name || "?"}</span>
                    <span className="row-sub">
                      items {formatMoney(r.items)}
                      {r.tax ? ` · tax ${formatMoney(r.tax)}` : ""}
                      {r.tip ? ` · tip ${formatMoney(r.tip)}` : ""}
                    </span>
                  </span>
                  <strong>{formatMoney(r.total)}</strong>
                </li>
              ))}
            </ul>
            <p className="hint">
              Bill total <strong>{formatMoney(result.total)}</strong>. The shares always add up to exactly this.
            </p>
            <Alert message={message} kind="success" />
            <div className="actions-row">
              <button className="btn primary small" onClick={onShare}>
                Share result
              </button>
              <a className="btn ghost small" target="_blank" rel="noreferrer" href={whatsappLink(summary())}>
                WhatsApp
              </a>
            </div>
          </>
        )}
      </section>
    </>
  );
}