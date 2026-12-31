import React, { useState } from 'react';

export default function ExpenseForm({ names, onBack }) {

    const [amount, setAmount] = useState("");
    const [splitMethod, setSplitMethod] = useState("Equal");
    const [splits, setSplits] = useState({
        Exact: {},
        Percentage: {}
    });
    function handleSplitChange(index, value) {
        setSplits(previous => ({
            ...previous,
            [splitMethod]: {
                ...previous[splitMethod],
                [index]: value
            }
        }));
    }
    return (
        <div>
            <button type="button" onClick={onBack}>
                ← Back
            </button>

            <h2 id="group-heading">Add Expense</h2>

            <label className="field">
                Description
                <input type="text" placeholder="e.g.Hotel Bill" />
            </label>
            <label className="field">
                Amount (₹)
                <input
                    type="number"
                    placeholder="0.00"
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                />
            </label>

            <label className="field">
                Paid By
                <select className="payer-select">
                    {names.map((name) => (
                        <option key={name} value={name}>
                            {name}
                        </option>
                    ))}
                </select>
            </label>
            <h3>Split Method</h3>

            <div className="split-methods">
                {["Equal", "Exact", "Percentage"].map((method) => (
                    <button
                        key={method}
                        type="button"
                        className={splitMethod === method ? "active" : ""}
                        onClick={() => setSplitMethod(method)}
                    >
                        {method}
                    </button>
                ))}
            </div>
            {Number(amount) > 0 && splitMethod === "Equal" && (
                <div className="split-preview">
                    <h3>Split Equally</h3>

                    {names.map((name, index) => {
                        const paise = Math.round(Number(amount) * 100);
                        const share = Math.floor(paise / names.length);
                        const extra = index < paise % names.length ? 1 : 0;

                        return (
                            <div className="split-row" key={name}>
                                <span>{name}</span>
                                <strong>
                                    ₹{((share + extra) / 100).toFixed(2)}
                                </strong>
                            </div>
                        );
                    })}
                </div>
            )}
            {Number(amount) > 0 && splitMethod !== "Equal" && (
                <div className="split-preview">
                    <h3>
                        {splitMethod === "Exact"
                            ? "Enter individual amounts"
                            : "Enter percentages"}
                    </h3>

                    {names.map((name, index) => (
                        <div className="split-row" key={name}>
                            <span>{name}</span>

                            <input
                                className="split-input"
                                type="number"
                                aria-label={name}
                                min="0"
                                max={splitMethod === "Percentage" ? 100 : amount}
                                step="0.01"
                                placeholder={splitMethod === "Exact" ? "₹" : "%"}
                                value={splits[splitMethod][index] ?? ""}
                                onChange={(e) =>
                                    handleSplitChange(index, e.target.value)
                                }
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
