import { useState } from "react";

import { errorText } from "../api/client";
import { downloadLedger } from "../api/groups";
import type { GroupDetail } from "../api/types";
import { Button, ErrorMessage } from "../components/ui";
import { saveFile } from "../saveFile";

export function ExportButton({ group }: { group: GroupDetail }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    setBusy(true);
    try {
      saveFile(await downloadLedger(group.id), `HostelSplit ${group.name}.csv`);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">Export</h2>
      <p className="mb-2 text-sm text-slate-600">
        Every expense and payment, with each person&apos;s share, for Excel or Google Sheets.
      </p>
      <Button variant="secondary" onClick={handleClick} disabled={busy}>
        {busy ? "Preparing…" : "Download CSV"}
      </Button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </section>
  );
}
