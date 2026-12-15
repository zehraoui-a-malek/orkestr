/**
 * Admin · Drivers.
 *
 * Driver profiles carry the three constraints the planner respects: the
 * vehicle (capacity), the legal daily hours, and the day-by-day availability
 * calendar. The compliance score is a static input in this MVP and is shown
 * read-only to drivers.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { addDaysISO, kg, prettyDate, todayISO } from "../../lib/format.js";
import {
  AlertIcon,
  CheckIcon,
  EditIcon,
  PlusIcon,
  TrashIcon,
  UsersIcon,
  XIcon,
} from "../../components/icons.jsx";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  SkeletonTable,
  ProgressBar,
  useToast,
} from "../../components/ui.jsx";

const DAYS = Array.from({ length: 7 }, (_, i) => addDaysISO(todayISO(), i));

function emptyForm(vehicles) {
  return {
    name: "",
    vehicleId: vehicles[0]?.id || "",
    maxDailyHours: 8,
    complianceScore: 90,
    phone: "",
    availability: Object.fromEntries(DAYS.map((d) => [d, true])),
  };
}

function AvailabilityPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {DAYS.map((date) => {
        const available = value?.[date] !== false;
        return (
          <button
            key={date}
            type="button"
            onClick={() => onChange({ ...value, [date]: !available })}
            className={`flex flex-col items-center rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition ${
              available
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500"
            }`}
            title={`${prettyDate(date)} — ${available ? "available" : "unavailable"}`}
          >
            {prettyDate(date).split(" ")[0]}
            <span className="text-[9px] font-normal opacity-80">{date.slice(5)}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Drivers() {
  const toast = useToast();
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      const [driverList, vehicleList] = await Promise.all([api.drivers(), api.vehicles()]);
      setDrivers(driverList);
      setVehicles(vehicleList);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const vehicleById = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const openCreate = () => {
    setForm(emptyForm(vehicles));
    setEditing({});
  };

  const openEdit = (driver) => {
    setForm({
      name: driver.name,
      vehicleId: driver.vehicleId,
      maxDailyHours: driver.maxDailyHours,
      complianceScore: driver.complianceScore,
      phone: driver.phone || "",
      availability: { ...driver.availability },
    });
    setEditing(driver);
  };

  const save = async () => {
    if (!form?.name?.trim()) {
      toast.error("A driver needs a name");
      return;
    }
    setSaving(true);
    try {
      if (editing?.id) {
        await api.updateDriver(editing.id, form);
        toast.success(`${form.name} updated`);
      } else {
        await api.createDriver(form);
        toast.success(`${form.name} added to the fleet`);
      }
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await api.deleteDriver(deleting.id);
      toast.success(`${deleting.name} removed`);
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonTable rows={6} cols={6} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {drivers.length} driver{drivers.length === 1 ? "" : "s"} · availability feeds the next plan
        </p>
        <Button size="sm" onClick={openCreate} disabled={vehicles.length === 0}>
          <PlusIcon className="h-4 w-4" /> New driver
        </Button>
      </div>

      {vehicles.length === 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertIcon className="h-4 w-4" /> Add a vehicle first — every driver needs one.
        </div>
      )}

      <Card className="overflow-hidden">
        {drivers.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="No drivers yet"
            description="A driver needs a vehicle, a legal daily hour limit and an availability calendar."
            action={
              <Button size="sm" onClick={openCreate} disabled={vehicles.length === 0}>
                <PlusIcon className="h-4 w-4" /> New driver
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2.5">Driver</th>
                  <th className="px-4 py-2.5">Vehicle</th>
                  <th className="px-4 py-2.5">Max hours</th>
                  <th className="px-4 py-2.5">Compliance</th>
                  <th className="px-4 py-2.5">Availability</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {drivers.map((driver) => {
                  const vehicle = vehicleById.get(driver.vehicleId);
                  const availableDays = DAYS.filter((d) => driver.availability?.[d] !== false).length;
                  const compliance = Number(driver.complianceScore ?? 0);
                  return (
                    <tr key={driver.id} className="row-hover">
                      <td className="px-4 py-2.5">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {driver.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {driver.phone || "no phone"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {vehicle ? (
                          <>
                            {vehicle.label}
                            <span className="ml-1 text-slate-400">({kg(vehicle.capacity)})</span>
                          </>
                        ) : (
                          <Badge tone="danger">No vehicle</Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {driver.maxDailyHours}h
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex w-28 items-center gap-2">
                          <ProgressBar
                            value={compliance / 100}
                            tone={compliance >= 85 ? "emerald" : compliance >= 70 ? "amber" : "rose"}
                          />
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {compliance}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <Badge tone={availableDays === 7 ? "success" : availableDays === 0 ? "danger" : "warning"}>
                          {availableDays}/7 days
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openEdit(driver)} title="Edit">
                            <EditIcon className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleting(driver)}
                            title="Delete"
                            className="hover:text-rose-600"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ------------------------------------------------------------ edit modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? `Edit ${editing.name}` : "New driver"}
        subtitle="These three constraints are what the planning engine checks for every order."
        width="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save changes" : "Add driver"}
            </Button>
          </>
        }
      >
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name">
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Karim Zeroual"
                />
              </Field>
              <Field label="Phone">
                <input
                  className="input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+213 ..."
                />
              </Field>

              <Field label="Vehicle">
                <select
                  className="input"
                  value={form.vehicleId}
                  onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} · {kg(v.capacity)}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Legal max hours / day" hint="Between 1 and 12">
                <input
                  type="number"
                  min="1"
                  max="12"
                  className="input"
                  value={form.maxDailyHours}
                  onChange={(e) => setForm({ ...form, maxDailyHours: e.target.value })}
                />
              </Field>

              <Field
                label="Compliance score"
                hint="0–100. Static in this version; low scores are flagged in the plan."
                className="sm:col-span-2"
              >
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={form.complianceScore}
                  onChange={(e) => setForm({ ...form, complianceScore: e.target.value })}
                  className="w-full accent-brand-600"
                />
                <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {form.complianceScore} / 100
                </p>
              </Field>
            </div>

            <div>
              <p className="label">Availability (next 7 days)</p>
              <AvailabilityPicker
                value={form.availability}
                onChange={(availability) => setForm({ ...form, availability })}
              />
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Click a day to toggle it. Unavailable days are skipped by the planner.
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------------------------------------------------------- delete modal */}
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Remove this driver?"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)} disabled={saving}>
              Keep
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={saving}>
              {saving ? "Removing…" : "Remove driver"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className="flex items-start gap-3 rounded-lg bg-rose-50 p-3 dark:bg-rose-950/40">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="text-xs text-rose-800 dark:text-rose-300">
              <p className="font-semibold">{deleting.name}</p>
              <p className="mt-0.5">
                Any login linked to this driver will be deactivated. Recalculate the plan afterwards.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
