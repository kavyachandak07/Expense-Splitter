import React, { useState } from 'react';
import { ArrowLeft, Calculator, ReceiptIndianRupee } from 'lucide-react';

const rupees = paise => '₹' + (paise / 100).toLocaleString('en-IN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export default function ExpenseForm({ names, groupName, onBack }) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Equal');
  const [splits, setSplits] = useState({ Exact: {}, Percentage: {} });
  const paise = Math.round(Number(amount) * 100);
  const equal = method === 'Equal';
  const percent = method === 'Percentage';
  const valid = Number.isSafeInteger(paise) && paise > 0 && /^\d*\.?\d{0,2}$/.test(amount);
  const target = percent ? 10000 : paise;
  const invalidShare = value => value && (!/^\d*\.?\d{0,2}$/.test(value) || Math.round(Number(value) * 100) > target);
  const entries = equal ? [] : Object.values(splits[method]);
  const remaining = target - entries.reduce((sum, v) => sum + Math.round(Number(v) * 100), 0);
  const formatShare = value => percent ? Number((value / 100).toFixed(2)) + '%' : rupees(value);

  function changeShare(index, value) {
    setSplits(previous => ({ ...previous, [method]: { ...previous[method], [index]: value } }));
  }

  return <section className="group-expense" aria-labelledby="expense-heading">
    <button className="text-button expense-back" type="button" onClick={onBack}>
      <ArrowLeft aria-hidden="true" />Back to {groupName}
    </button>
    <div className="expense-layout">
      <div className="expense-card">
        <h1 id="expense-heading">Add expense</h1>
        <p className="muted">Preview the split here. Expenses aren’t saved.</p>
        <label className="field">Description
          <input type="text" placeholder="e.g. Hotel bill" />
        </label>
        <label className="field">Amount (₹)
          <input type="number" placeholder="0.00" min="0.01" step="0.01" inputMode="decimal"
            aria-invalid={!!amount && !valid} value={amount} onChange={e => setAmount(e.target.value)} />
        </label>
        <label className="field">Paid by
          <select className="payer-select">
            {names.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>Split method</legend>
          <div className="split-methods">
            {['Equal', 'Exact', 'Percentage'].map(option =>
              <button key={option} type="button" aria-pressed={option === method}
                onClick={() => setMethod(option)}>{option}</button>)}
          </div>
        </fieldset>
      </div>
      <div className="expense-card split-preview">
        <h2><ReceiptIndianRupee aria-hidden="true" />Split preview</h2>
        {!valid ? <div className="split-empty">
          <Calculator aria-hidden="true" />
          <p>{amount ? 'Enter a positive amount with up to two decimal places.' :
            'Enter an amount to see each person’s share.'}</p>
        </div> : <>
          <div className="split-total"><span>Total</span><strong>{rupees(paise)}</strong></div>
          {names.map((name, index) => <div className="split-row" key={name}>
            <span>{name}</span>
            {equal ? <strong>{rupees(Math.floor(paise / names.length) + (index < paise % names.length ? 1 : 0))}</strong> :
              <input className="split-input" type="number" aria-label={name} inputMode="decimal"
                min="0" max={percent ? 100 : amount} step="0.01" placeholder={percent ? '%' : '₹'}
                aria-invalid={!!invalidShare(splits[method][index])}
                value={splits[method][index] ?? ''} onChange={e => changeShare(index, e.target.value)} />}
          </div>)}
          {!equal && <p className="split-remaining" role="status">
            {entries.some(invalidShare) ? 'Check the highlighted shares and use up to two decimal places.' :
              remaining === 0 ? 'The shares add up.' : formatShare(Math.abs(remaining)) +
              (remaining > 0 ? ' left to split' : ' over the total')}
          </p>}
        </>}
      </div>
    </div>
  </section>;
}
