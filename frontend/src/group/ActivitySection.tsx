/** The history of a group, so that nobody has to ask "who deleted the dinner?" */

import { useCallback, useEffect, useRef, useState } from "react";

import { listActivity } from "../api/groups";
import type { GroupDetail } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Card, LoadError, LoadingMessage, RowButton } from "../components/ui";
import { shortDate } from "../dates";
import { useApiData } from "../hooks/useApiData";
import { activityText } from "./activityText";
import { everyoneIn, makeNameOf } from "./names";

const PAGE = 10;
const MOST = 200; // the server's limit

interface ActivitySectionProps {
  group: GroupDetail;
  /** Goes up whenever something in the group changed. Then there is a new line to load. */
  changes: number;
}

export function ActivitySection({ group, changes }: ActivitySectionProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(everyoneIn(group), me.id);
  const [limit, setLimit] = useState(PAGE);
  // "Show older" asks for a longer list from the start. That repeats a few lines, but new lines
  // that arrived in the meantime can't cause a gap or a double.
  const load = useCallback(() => listActivity(group.id, limit), [group.id, limit]);
  const [activity, , reload] = useApiData(load);

  const seenChanges = useRef(changes);
  useEffect(() => {
    if (changes === seenChanges.current) return; // the first time, useApiData already loads
    seenChanges.current = changes;
    reload();
  }, [changes, reload]);

  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Activity</h2>
      {activity.status === "loading" && <LoadingMessage>Loading activity…</LoadingMessage>}
      {activity.status === "error" && <LoadError message={activity.message} onRetry={reload} />}
      {activity.status === "ready" && activity.data.length === 0 && (
        <Card className="text-slate-600">Nothing has happened here yet.</Card>
      )}
      {activity.status === "ready" && activity.data.length > 0 && (
        <Card>
          <ul aria-label="Activity" className="space-y-2 text-sm">
            {activity.data.map((line) => (
              <li key={line.id} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{activityText(line, nameOf)}</span>
                <span className="shrink-0 text-slate-500">{shortDate(line.created_at)}</span>
              </li>
            ))}
          </ul>
          {/* A full page means there may be more. */}
          {activity.data.length === limit && limit < MOST && (
            <RowButton className="mt-2 -ml-2" onClick={() => setLimit(Math.min(MOST, limit + 2 * PAGE))}>
              Show older
            </RowButton>
          )}
        </Card>
      )}
    </section>
  );
}
