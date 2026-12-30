import { useRef, useState } from "react";

import { errorText } from "../api/client";

/**
 * The saving part that all forms share: send once, and show the reason if it fails.
 *
 * `saving` greys out the button, but only when React draws the page again. Two clicks in the same
 * instant would both get through before that. The ref changes at once, so the second one is ignored.
 * After a success it stays locked, because the form is about to close.
 */
export function useSave<Input>(save: (input: Input) => Promise<void>) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);

  async function run(input: Input) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    setSaving(true);
    try {
      await save(input);
    } catch (caught) {
      setError(errorText(caught));
      setSaving(false);
      locked.current = false;
    }
  }

  return { saving, error, setError, run };
}
