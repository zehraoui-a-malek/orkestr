/**
 * Driver issues — the admin/dispatcher inbox.
 *
 * The live ops screen shows the same feed next to the map; this page is the
 * focused view for working through reports: acknowledge, then reassign the
 * affected orders to another driver and recalculate the plan.
 *
 * Reassignment goes through the planning engine (pinned orders), so capacity,
 * legal hours and availability are still enforced. The API returns warnings
 * for anything that no longer fits instead of silently overloading a driver.
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { useLive } from "../context/LiveContext.jsx";
import { IssueFeed } from "./LiveOps.jsx";
import { Button, Card, SkeletonTable, useToast } from "../components/ui.jsx";
import { RefreshIcon, WrenchIcon } from "../components/icons.jsx";

const TABS = [
  { id: "open", label: "Open", query: "?status=open" },
  { id: "resolved", label: "Resolved", query: "?status=resolved" },
  { id: "all", label: "All", query: "" },
];

export default function Issues() {
  const toast = useToast();
  const { issues: liveIssues, refresh: refreshLive } = useLive();

  const [tab, setTab] = useState("open");
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (which = tab) => {
      try {
        const query = TABS.find((t) => t.id === which)?.query ?? "";
        setIssues(await api.issues(query));
      } catch (err) {
        toast.error(err.message);
      } finally {
        setLoading(false);
      }
    },
    [tab, toast]
  );

  useEffect(() => {
    setLoading(true);
    load(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // The SSE feed carries open issues; when a driver reports one (or another
  // admin resolves one) the count changes, so reload the active tab.
  useEffect(() => {
    if (tab === "open") setIssues(liveIssues);
  }, [liveIssues, tab]);

  const acknowledge = async (id) => {
    setBusy(true);
    try {
      await api.acknowledgeIssue(id);
      await Promise.all([load(), refreshLive()]);
      toast.success("Issue acknowledged");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reassign = async (id, newDriverId) => {
    setBusy(true);
    try {
      const result = await api.reassignIssue(id, newDriverId);
      await Promise.all([load(), refreshLive()]);
      if (result.warnings?.length) {
        toast.error(`Reassigned, but: ${result.warnings.join("; ")}`);
      } else {
        toast.success("Orders reassigned and plan recalculated");
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <SkeletonTable rows={5} cols={4} />;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300">
            <WrenchIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Driver issues</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Reports from the driver screen. Reassigning recalculates the plan.
            </p>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/50">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  tab === t.id
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={() => load(tab)}>
            <RefreshIcon className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </Card>

      <IssueFeed
        issues={issues}
        onAcknowledge={acknowledge}
        onReassign={reassign}
        busy={busy}
      />
    </div>
  );
}
