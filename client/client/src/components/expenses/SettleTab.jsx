import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { cancelSettlement, confirmSettlement, deleteSettlement, getMyUpi, getSettlePlan, getUpiLinks, listSettlements, recordSettlement, rejectSettlement } from "../../api/expenses";
import { shareText, whatsappLink, timeAgo } from "../../api/time";
import { formatDay, formatMoney, parseRupees, paiseToText } from "../../api/money";
import useLoad, { useAction } from "../../hooks/useLoad";
import useLive from "../../hooks/useLive";
import { Alert } from "../Fields";
import { ConfirmDialog, Dialog } from "../Dialog";
import { LoadError, Spinner } from "../Bits";
import UpiPanel from "./UpiPanel";
import { useToast } from "../Toast";
import ShareQrButton from "../QrShare";
function RecordDialog({ open, onClose, group, myMemberId, prefill, onSaved }) {
  return (
    <Dialog open={open} onClose={onClose} title="Record a payment">
      <RecordForm group={group} myMemberId={myMemberId} prefill={prefill} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}

function RecordForm({ group, myMemberId, prefill, onClose, onSaved }) {
  const members = group.members;
  const [from, setFrom] = useState(prefill?.fromMemberId || myMemberId);
  const [to, setTo] = useState(prefill?.toMemberId || members.find((m) => m.id !== myMemberId)?.id || "");
  const [amount, setAmount] = useState(prefill ? paiseToText(prefill.amount) : "");
  const [note, setNote] = useState("");
  const [utr, setUtr] = useState("");
  const [localError, setLocalError] = useState("");
  const { busy, error, run } = useAction();
  const locked = Boolean(prefill);
  const iReceive = to === myMemberId;
  const name = (id) => members.find((m) => m.id === id)?.name || "";

  async function onSubmit(e) {
    e.preventDefault();
    setLocalError("");
    const paise = parseRupees(amount);
    if (!paise || paise <= 0) return setLocalError("Enter the amount that was paid, like 500 or 500.50.");
    if (!from || !to || from === to) return setLocalError("Choose two different people.");
    const cleanUtr = utr.replace(/\s+/g, "");
    if (cleanUtr && !/^\d{12}$/.test(cleanUtr)) return setLocalError("The UPI transaction id is 12 digits. Leave it empty if you paid in cash.");
    let result;
    const ok = await run(async () => {
      result = await recordSettlement(group.id, { fromMemberId: from, toMemberId: to, amount: paise, note: note.trim() || null, utr: cleanUtr || null });
    });
    if (ok) {
      onSaved(
        result?.settlement?.status === "PENDING"
          ? `Sent. Waiting for ${name(to)} to confirm that ${formatMoney(paise)} arrived. Balances change after they confirm.`
          : `Recorded: ${name(from)} paid ${name(to)} ${formatMoney(paise)}.`
      );
      onClose();
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {locked ? (
        <p className="dialog-text">
          {iReceive ? (
            <>
              Record that <strong>{name(from)}</strong> paid you. Because you are the one who received it, it is confirmed right away.
            </>
          ) : (
            <>
              Tell <strong>{name(to)}</strong> that you paid. They will check their bank or UPI app and confirm, and only then do the balances change.
            </>
          )}
        </p>
      ) : (
        <div className="two-col">
          <div className="field">
            <label htmlFor="rp-from">Paid by</label>
            <select id="rp-from" value={from} onChange={(e) => setFrom(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === myMemberId ? " (you)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="rp-to">Paid to</label>
            <select id="rp-to" value={to} onChange={(e) => setTo(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === myMemberId ? " (you)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="field">
        <label htmlFor="rp-amount">Amount (₹)</label>
        <input id="rp-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        {locked && <p className="hint">You can lower it if only part was paid.</p>}
      </div>
      {!iReceive && (
        <div className="field">
          <label htmlFor="rp-utr">
            UPI transaction id <span className="optional">(optional, helps them find it)</span>
          </label>
          <input id="rp-utr" inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value)} maxLength={14} placeholder="12 digits, from GPay / PhonePe / Paytm" />
          <p className="hint">Open the payment in your UPI app and look for “UPI transaction ID” or “UTR”.</p>
        </div>
      )}
      <div className="field">
        <label htmlFor="rp-note">
          Note <span className="optional">(optional)</span>
        </label>
        <input id="rp-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="UPI ref, cash, etc." />
      </div>
      <Alert message={localError || error} />
      <div className="dialog-actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "Saving…" : "Record payment"}
        </button>
      </div>
    </form>
  );
}

const STATUS_LABEL = { PENDING: "Waiting for confirmation", CONFIRMED: "Confirmed", REJECTED: "Not received", CANCELLED: "Cancelled" };

function RejectDialog({ payment, onClose, onDone, groupId }) {
  return (
    <Dialog open={Boolean(payment)} onClose={onClose} title="Money not received?">
      {payment && <RejectForm payment={payment} onClose={onClose} onDone={onDone} groupId={groupId} />}
    </Dialog>
  );
}

function RejectForm({ payment, onClose, onDone, groupId }) {
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  async function submit(e) {
    e.preventDefault();
    if (await run(() => rejectSettlement(groupId, payment.id, reason.trim()))) {
      onDone(`Marked as not received. ${payment.from.name} has been told.`);
      onClose();
    }
  }
  return (
    <form onSubmit={submit}>
      <p className="dialog-text">
        <strong>{payment.from.name}</strong> said they paid you <strong>{formatMoney(payment.amount)}</strong>, but you did not get it. Their balance stays as it was.
      </p>
      <div className="field">
        <label htmlFor="rj-reason">
          Reason <span className="optional">(optional)</span>
        </label>
        <input id="rj-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Not in my account yet" autoFocus />
      </div>
      <Alert message={error} />
      <div className="dialog-actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
          Back
        </button>
        <button type="submit" className="btn danger" disabled={busy}>
          {busy ? "Saving…" : "I did not receive it"}
        </button>
      </div>
    </form>
  );
}

function PendingCard({ p, onConfirm, onReject, onCancel, busy }) {
  return (
    <li className="pending-card">
      <div className="transfer-main">
        <span className="transfer-text">
          <strong>{p.from.name}</strong> says they paid <strong>{p.to.name}</strong>
        </span>
        <span className="transfer-amount">{formatMoney(p.amount)}</span>
      </div>
      <p className="row-sub">
        {timeAgo(p.createdAt)}
        {p.utr ? ` · UPI transaction id ${p.utr}` : ""}
        {p.note ? ` · ${p.note}` : ""}
      </p>
      {p.canConfirm ? (
        <>
          <p className="hint">Open your bank or UPI app and check that the money is there before you confirm.</p>
          <div className="actions-row">
            <button className="btn primary small" onClick={() => onConfirm(p)} disabled={busy}>
              Yes, I received it
            </button>
            <button className="btn ghost small danger-text" onClick={() => onReject(p)} disabled={busy}>
              I did not receive it
            </button>
          </div>
        </>
      ) : (
        <div className="actions-row">
          <span className="status-pill pending">Waiting for {p.to.name} to confirm</span>
          {p.canCancel && (
            <button className="btn ghost small" onClick={() => onCancel(p)} disabled={busy}>
              Cancel
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Transfer({ t, group, myMemberId, upi, myUpiId, waiting, onRecord }) {
  const [showQr, setShowQr] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 900px)").matches);
  const toast = useToast();
  const qrBox = useRef(null);
  const copyUpi = async (id) => {
    try {
      await navigator.clipboard.writeText(id);
      toast?.success("UPI id copied.");
    } catch {
      toast?.error("Could not copy. Select the id and copy it by hand.");
    }
  };
  const iPay = t.fromMemberId === myMemberId;
  const iGet = t.toMemberId === myMemberId;
  const canRecord = iPay || iGet || group.isOwner;
  return (
    <li className="transfer">
      <div className="transfer-main">
        <span className="transfer-text">
          <strong>{iPay ? "You" : t.fromName}</strong> {iPay ? "need to pay" : "needs to pay"} <strong>{iGet ? "you" : t.toName}</strong>
        </span>
        <span className="transfer-amount">{formatMoney(t.amount)}</span>
      </div>

      {waiting ? (
        <p className="hint">A payment is already waiting for {t.toName} to confirm (see above). Balances change after they confirm.</p>
      ) : (
        <>
          {iPay && upi && (
            <div className="transfer-upi">
              {upi.hasUpi ? (
                <>
                  <p className="hint step">Step 1: pay {t.toName} in your UPI app.</p>
                  <div className="actions-row">
                    <a className="btn primary small" href={upi.link}>
                      Pay with UPI app
                    </a>
                    <button className="btn ghost small" onClick={() => setShowQr(!showQr)} aria-expanded={showQr}>
                      {showQr ? "Hide QR" : "Show QR"}
                    </button>
                  </div>
                  {showQr && (
                    <div className="qr">
                      <QRCodeSVG value={upi.link} size={208} level="M" includeMargin />
                      <p className="qr-caption">
                        Pay <strong>{formatMoney(t.amount)}</strong> to <strong>{t.toName}</strong>
                      </p>
                      <p className="hint">
                        Scan with GPay, PhonePe or Paytm on your phone. The amount is already filled in.
                      </p>
                      <p className="qr-id">
                        <code>{upi.upiId}</code>
                        <button type="button" className="btn ghost small" onClick={() => copyUpi(upi.upiId)}>
                          Copy UPI id
                        </button>
                        <ShareQrButton boxRef={qrBox} caption={`Pay ${formatMoney(t.amount)} to ${t.toName}`} filename="upi-qr.png" />

                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="hint">{t.toName} has not added a UPI id yet. Pay them in cash or by bank transfer.</p>
              )}
            </div>
          )}

          <div className="actions-row">
            {canRecord && (
              <button className="btn ghost small" onClick={() => onRecord({ fromMemberId: t.fromMemberId, toMemberId: t.toMemberId, amount: t.amount })}>
                {iPay ? "Step 2: I have paid" : iGet ? "I received this" : "Record as paid"}
              </button>
            )}
            {iGet && (
              <a
                className="btn ghost small"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(
                  `*KHARCHA CLUB*\n_Apna group, apna hisaab._\n\nHey ${t.fromName}!\nFriendly payment reminder for *${group.name}*:\n\n*Amount due:* ${formatMoney(t.amount)}${myUpiId ? `\n*Pay via UPI:* ${myUpiId}` : ""}\n\nSettle up in seconds & track every group expense fairly on *Kharcha Club*:\n${window.location.origin}\n\nThanks!`
                )}
              >
                Remind on WhatsApp
              </a>
            )}
          </div>
        </>
      )}
    </li>
  );
}

export default function SettleTab({ group, myMemberId }) {
  const { data, error, loading, reload } = useLoad(async () => {
    const [plan, history, links, mine] = await Promise.all([
      getSettlePlan(group.id),
      listSettlements(group.id, { limit: 50 }),
      getUpiLinks(group.id).catch(() => null),
      getMyUpi().catch(() => null),
    ]);
    return { plan, history, links, myUpiId: mine?.upiId || null };
  }, [group.id]);

  useLive(reload, { groupId: group.id });
  const [record, setRecord] = useState(null);
  const [toUndo, setToUndo] = useState(null);
  const [toReject, setToReject] = useState(null);
  const [message, setMessage] = useState("");
  const undo = useAction();
  const answer = useAction();

  if (loading && !data) return <Spinner />;
  if (error) return <LoadError error={error} onRetry={reload} />;

  const { plan, history, links, myUpiId } = data;
  const upiFor = (t) => links?.payments?.find((p) => p.toMemberId === t.toMemberId && t.fromMemberId === myMemberId) || null;
  const waitingFor = (t) => plan.pending.some((p) => p.from.id === t.fromMemberId && p.to.id === t.toMemberId);
  const needMyAnswer = plan.pending.filter((p) => p.canConfirm);

  async function onConfirm(p) {
    setMessage("");
    if (await answer.run(() => confirmSettlement(group.id, p.id))) {
      setMessage(`Confirmed. ${p.from.name}'s payment of ${formatMoney(p.amount)} is now counted.`);
      reload();
    }
  }

  async function onCancel(p) {
    setMessage("");
    if (await answer.run(() => cancelSettlement(group.id, p.id))) {
      setMessage("Payment cancelled.");
      reload();
    }
  }

  async function onShare() {
    const lines = plan.transfers.map((t) => `• ${t.fromName} pays ${t.toName} ${formatMoney(t.amount)}`);
    const text = `✨ *Kharcha Club* — _Apna group, apna hisaab._\n\nSettle up for *${group.name}*:\n${lines.join("\n")}\n\n(${plan.beforeCount} debts simplified to ${plan.afterCount} payments • ${window.location.origin})`;
    const result = await shareText(text, `Settle up: ${group.name}`);
    setMessage(result === "copied" ? "Copied. Paste it in your group chat." : result === "failed" ? "Could not share from this browser." : "");
  }

  async function confirmUndo() {
    if (await undo.run(() => deleteSettlement(group.id, toUndo.id))) {
      setToUndo(null);
      setMessage("Payment removed. Balances updated.");
      reload();
    }
  }

  return (
    <>
      <Alert message={message} kind="success" />
      <Alert message={answer.error} />

      {needMyAnswer.length > 0 && (
        <section className="panel attention" aria-labelledby="ask-h">
          <h2 id="ask-h">Please check your money</h2>
          <p className="subtitle">Someone says they paid you. Confirm only if you can see it in your bank or UPI app.</p>
          <ul className="transfers">
            {needMyAnswer.map((p) => (
              <PendingCard key={p.id} p={p} busy={answer.busy} onConfirm={onConfirm} onReject={setToReject} onCancel={onCancel} />
            ))}
          </ul>
        </section>
      )}

      <section className="panel" aria-labelledby="plan-h">
        <h2 id="plan-h">Settle up</h2>
        {plan.allSettled ? (
          <p className="all-settled">Everyone is settled up. Nothing to pay.</p>
        ) : (
          <>
            <p className="subtitle">
              {plan.beforeCount > plan.afterCount ? (
                <>
                  <strong>{plan.beforeCount} debts</strong> simplified to just <strong>{plan.afterCount} {plan.afterCount === 1 ? "payment" : "payments"}</strong>.
                </>
              ) : (
                <>
                  <strong>{plan.afterCount} {plan.afterCount === 1 ? "payment" : "payments"}</strong> {plan.afterCount === 1 ? "clears" : "clear"} everything.
                </>
              )}
            </p>
            <ul className="transfers">
              {plan.transfers.map((t) => (
                <Transfer key={`${t.fromMemberId}-${t.toMemberId}`} t={t} group={group} myMemberId={myMemberId} upi={upiFor(t)} myUpiId={myUpiId} waiting={waitingFor(t)} onRecord={(prefill) => setRecord({ prefill })} />
              ))}
            </ul>
          </>
        )}
        <div className="actions-row">
          <button className="btn ghost small" onClick={() => setRecord({ prefill: null })}>
            Record a different payment
          </button>
          {!plan.allSettled && (
            <button className="btn ghost small" onClick={onShare}>
              Share plan
            </button>
          )}
        </div>
      </section>

      {plan.pending.filter((p) => !p.canConfirm).length > 0 && (
        <section className="panel" aria-labelledby="wait-h">
          <h2 id="wait-h">Waiting for confirmation</h2>
          <ul className="transfers">
            {plan.pending
              .filter((p) => !p.canConfirm)
              .map((p) => (
                <PendingCard key={p.id} p={p} busy={answer.busy} onConfirm={onConfirm} onReject={setToReject} onCancel={onCancel} />
              ))}
          </ul>
        </section>
      )}

      <UpiPanel onChanged={reload} />

      <section className="panel" aria-labelledby="hist-h">
        <h2 id="hist-h">Payment history</h2>
        {history.settlements.length === 0 ? (
          <p className="subtitle">No payments yet. When someone pays, it shows here once the receiver confirms.</p>
        ) : (
          <ul className="list">
            {history.settlements.map((s) => (
              <li key={s.id} className="row">
                <span className="row-main">
                  <span className="row-title">
                    {s.from.id === myMemberId ? "You" : s.from.name} paid {s.to.id === myMemberId ? "you" : s.to.name}
                  </span>
                  <span className="row-sub">
                    <span className={`status-pill ${s.status.toLowerCase()}`}>{STATUS_LABEL[s.status] || s.status}</span> {formatDay(s.settledAt)}
                    {s.utr ? ` · UPI ${s.utr}` : ""}
                    {s.note ? ` · ${s.note}` : ""}
                    {s.status === "REJECTED" && s.rejectReason ? ` · ${s.rejectReason}` : ""}
                  </span>
                </span>
                <strong>{formatMoney(s.amount)}</strong>
                {s.status === "CONFIRMED" && s.canModify && (
                  <button className="btn link danger-text" onClick={() => setToUndo(s)}>
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <RecordDialog
        open={Boolean(record)}
        prefill={record?.prefill || null}
        group={group}
        myMemberId={myMemberId}
        onClose={() => setRecord(null)}
        onSaved={(msg) => {
          setMessage(msg);
          reload();
        }}
      />

      <RejectDialog
        payment={toReject}
        groupId={group.id}
        onClose={() => setToReject(null)}
        onDone={(msg) => {
          setMessage(msg);
          reload();
        }}
      />

      <ConfirmDialog
        open={Boolean(toUndo)}
        title="Undo this payment?"
        confirmLabel="Undo payment"
        danger
        busy={undo.busy}
        error={undo.error}
        onConfirm={confirmUndo}
        onCancel={() => {
          setToUndo(null);
          undo.setError("");
        }}
      >
        <p>
          Remove the payment of <strong>{toUndo && formatMoney(toUndo.amount)}</strong> from {toUndo?.from.name} to {toUndo?.to.name}? The balances will be recalculated.
        </p>
      </ConfirmDialog>
    </>
  );
}