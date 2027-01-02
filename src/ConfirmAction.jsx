import { useId, useRef } from 'react'

export default function ConfirmAction({ label, title, group, children, onConfirm, disabled, danger = false }) {
  const dialog = useRef(null)
  const id = useId()
  const primary = danger ? 'bg-danger text-surface' : 'bg-accent text-paper'

  function confirm() {
    if (!dialog.current.open || disabled) return
    dialog.current.close()
    onConfirm()
  }

  return <>
    <button type="button" disabled={disabled} aria-haspopup="dialog"
      className={danger ? 'font-semibold text-danger' : 'rounded-md bg-accent px-4 py-2 font-semibold text-paper disabled:opacity-50'}
      onClick={() => dialog.current.showModal()}>
      {label}
    </button>
    <dialog ref={dialog} aria-labelledby={id} aria-describedby={id + '-description'}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-rule bg-surface p-6 text-left text-base text-ink shadow-xl backdrop:bg-black/55">
      <p className="mb-2 text-sm font-semibold text-clay wrap-anywhere">{group}</p>
      <h2 id={id} className="text-2xl font-bold wrap-anywhere">{title}</h2>
      <p id={id + '-description'} className="mt-3 text-sm leading-relaxed text-muted">{children}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3 font-semibold">
        <button type="button" className="rounded-lg border border-rule px-4 py-2 hover:bg-sand"
          onClick={() => dialog.current.close()}>Cancel</button>
        <button type="button" disabled={disabled} className={'rounded-lg px-4 py-2 ' + primary}
          onClick={confirm}>{label}</button>
      </div>
    </dialog>
  </>
}
