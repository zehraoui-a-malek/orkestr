/**
 * Planning board page, shared by admin and dispatcher.
 *
 * Owns the data flow: load current plan + orders, run generation, refresh the
 * order list afterwards (the backend writes assignments back onto the orders).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";
import PlanBoard from "./PlanBoard.jsx";
import { SkeletonGrid, useToast } from "./ui.jsx";

export default function PlanPage() {
  const toast = useToast();
  const [plan, setPlan] = useState(null);
  const [stale, setStale] = useState(false);
  const [timeModel, setTimeModel] = useState(null);
  const [orders, setOrders] = useState([]);
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    try {
      const [current, orderList, issueList] = await Promise.all([
        api.currentPlan(),
        api.orders(),
        api.issues("?status=open"),
      ]);
      setPlan(current.plan);
      setStale(current.stale);
      setTimeModel(current.timeModel || null);
      setOrders(orderList);
      setIssues(issueList);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  /**
   * Orders that a driver-reported issue puts at risk. A whole-day issue
   * covers every stop the driver has that day, which the API has already
   * resolved into `affectedOrders`.
   */
  const atRiskOrderIds = useMemo(() => {
    const ids = new Set();
    for (const issue of issues) {
      if (issue.status === "resolved") continue;
      for (const order of issue.affectedOrders || []) ids.add(order.id);
      for (const id of issue.affectedOrderIds || []) ids.add(id);
    }
    return ids;
  }, [issues]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generate = async (periodStart, periodEnd) => {
    setGenerating(true);
    try {
      const generated = await api.generatePlan(periodStart, periodEnd);
      setPlan(generated);
      setStale(false);
      toast.success(
        `Plan generated: ${generated.metrics.assigned} assigned, ${generated.metrics.unassigned} unassigned`
      );
      // The backend writes assignments back onto the orders; refresh them so
      // the stop rows show the new status.
      const [orderList, issueList] = await Promise.all([
        api.orders(),
        api.issues("?status=open"),
      ]);
      setOrders(orderList);
      setIssues(issueList);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonGrid cards={4} />
        <SkeletonGrid cards={4} />
      </div>
    );
  }

  return (
    <PlanBoard
      plan={plan}
      orders={orders}
      atRiskOrderIds={atRiskOrderIds}
      stale={stale}
      loading={generating}
      onGenerate={generate}
      timeModel={timeModel}
    />
  );
}
