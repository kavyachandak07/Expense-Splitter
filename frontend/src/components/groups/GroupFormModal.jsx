import { useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Modal } from '../common/Modal'

const MAX_NAME_LENGTH = 120
const MAX_DESCRIPTION_LENGTH = 2000

function GroupFormContent({ mode, initialValues, onSubmit, onClose, onSubmittingChange }) {
  const [name, setName] = useState(initialValues?.name || '')
  const [description, setDescription] = useState(initialValues?.description || '')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const isEdit = mode === 'edit'

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')

    const trimmedName = name.trim()
    const trimmedDescription = description.trim()

    if (!trimmedName) {
      setErrorMessage('Group name is required.')
      return
    }
    if (trimmedName.length > MAX_NAME_LENGTH) {
      setErrorMessage(`Group name must be ${MAX_NAME_LENGTH} characters or fewer.`)
      return
    }
    if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
      setErrorMessage(`Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`)
      return
    }

    const payload = {
      name: trimmedName,
      description: trimmedDescription || null,
    }

    setIsSubmitting(true)
    onSubmittingChange(true)
    try {
      await onSubmit(payload)
    } catch (messageOrError) {
      setErrorMessage(
        typeof messageOrError === 'string'
          ? messageOrError
          : 'Unable to save the group. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
      onSubmittingChange(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="group-name-input" className="block text-xs font-medium text-slate-700">
            Group name <span className="text-rose-500">*</span>
          </label>
          <span className="text-[11px] text-slate-400">
            {name.trim().length}/{MAX_NAME_LENGTH}
          </span>
        </div>
        <input
          id="group-name-input"
          type="text"
          required
          autoFocus
          maxLength={MAX_NAME_LENGTH}
          disabled={isSubmitting}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            if (errorMessage) setErrorMessage('')
          }}
          placeholder="e.g., Goa Trip 2026 or Apartment 4B"
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="group-description-input"
            className="block text-xs font-medium text-slate-700"
          >
            Description <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <span className="text-[11px] text-slate-400">
            {description.length}/{MAX_DESCRIPTION_LENGTH}
          </span>
        </div>
        <textarea
          id="group-description-input"
          rows={3}
          maxLength={MAX_DESCRIPTION_LENGTH}
          disabled={isSubmitting}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value)
            if (errorMessage) setErrorMessage('')
          }}
          placeholder="Briefly describe what this group tracks..."
          className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onClose}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-emerald-400"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {isEdit ? 'Saving...' : 'Creating...'}
            </>
          ) : isEdit ? (
            'Save changes'
          ) : (
            'Create group'
          )}
        </button>
      </div>
    </form>
  )
}

export function GroupFormModal({
  isOpen,
  onClose,
  onSubmit,
  mode = 'create',
  initialValues = null,
}) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isEdit = mode === 'edit'

  const handleClose = () => {
    if (!isSubmitting) {
      onClose()
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeDisabled={isSubmitting}
      title={isEdit ? 'Edit group' : 'Create a new group'}
      description={
        isEdit
          ? 'Update the name or description shared with all members.'
          : 'Start a shared circle for a trip, household, or recurring expenses.'
      }
    >
      {isOpen && (
        <GroupFormContent
          key={`${mode}-${initialValues?.name || ''}-${initialValues?.description || ''}`}
          mode={mode}
          initialValues={initialValues}
          onSubmit={onSubmit}
          onClose={handleClose}
          onSubmittingChange={setIsSubmitting}
        />
      )}
    </Modal>
  )
}
