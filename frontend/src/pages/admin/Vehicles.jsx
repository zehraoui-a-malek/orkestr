/** Admin · Vehicles. Capacity is what the planning engine compares order loads against. */
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { VEHICLE_TYPES } from "../../lib/constants.js";
import { kg } from "../../lib/format.js";
import { AlertIcon, EditIcon, PlusIcon, TrashIcon, TruckIcon } from "../../components/icons.jsx";
import {
  InspectionHistoryModal,
  InspectionModal,
  InspectionPanel,
} from "../../components/inspection.jsx";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  SkeletonGrid,
  useToast,
} from "../../components/ui.jsx";

const TYPE_TONE = { small: "neutral", medium: "brand", large: "warning" };

export default function Vehicles() {
  const toast = useToast();
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ type: "medium", label: "", plate: "" });
  const [deleting, setDeleting] = useState(null);
  const [inspecting, setInspecting] = useState(null);
  const [viewingHistory, setViewingHistory] = useState(null);

  const load = useCallback(async () => {
    try {
      const [vehicleList, driverList] = await Promise.all([api.vehicles(), api.drivers()]);
      setVehicles(vehicleList);
      setDrivers(driverList);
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

  const driverByVehicle = (vehicleId) => drivers.find((d) => d.vehicleId === vehicleId);

  const openCreate = () => {
    setForm({ type: "medium", label: "", plate: "" });
    setEditing({});
  };

  const openEdit = (vehicle) => {
    setForm({ type: vehicle.type, label: vehicle.label, plate: vehicle.plate || "" });
    setEditing(vehicle);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        type: form.type,
        label: form.label || VEHICLE_TYPES[form.type].label,
        plate: form.plate,
      };
      if (editing?.id) {
        await api.updateVehicle(editing.id, payload);
        toast.success("Vehicle updated");
      } else {
        await api.createVehicle(payload);
        toast.success("Vehicle added");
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
      await api.deleteVehicle(deleting.id);
      toast.success("Vehicle removed");
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonGrid cards={6} />;

  const totalCapacity = vehicles.reduce((sum, v) => sum + v.capacity, 0);
  const blocked = vehicles.filter((v) => v.inspection && v.inspection.status !== "passed").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {vehicles.length} vehicle{vehicles.length === 1 ? "" : "s"} ·{" "}
          {kg(totalCapacity)} combined daily capacity
          {blocked > 0 && (
            <span className="ml-2 font-semibold text-alert-600 dark:text-alert-400">
              · {blocked} blocked from dispatch by inspection
            </span>
          )}
        </p>
        <Button size="sm" onClick={openCreate}>
          <PlusIcon className="h-4 w-4" /> New vehicle
        </Button>
      </div>

      {vehicles.length === 0 ? (
        <Card>
          <EmptyState
            icon={TruckIcon}
            title="No vehicles"
            description="A driver cannot be planned without a vehicle: capacity is a hard constraint."
            action={
              <Button size="sm" onClick={openCreate}>
                <PlusIcon className="h-4 w-4" /> New vehicle
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((vehicle) => {
            const driver = driverByVehicle(vehicle.id);
            return (
              <Card key={vehicle.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                      <TruckIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {vehicle.label}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {vehicle.plate || "no plate"}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(vehicle)} title="Edit">
                      <EditIcon className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleting(vehicle)}
                      title="Delete"
                      className="hover:text-rose-600"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <Badge tone={TYPE_TONE[vehicle.type]}>{VEHICLE_TYPES[vehicle.type]?.label || vehicle.type}</Badge>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {kg(vehicle.capacity)}
                  </span>
                </div>

                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {driver ? `Assigned to ${driver.name}` : "Not assigned to a driver"}
                </p>

                <InspectionPanel
                  vehicle={vehicle}
                  onInspect={setInspecting}
                  onHistory={setViewingHistory}
                />
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? "Edit vehicle" : "New vehicle"}
        subtitle="Capacity is fixed by type: small 300 kg, medium 900 kg, large 2,000 kg."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save changes" : "Add vehicle"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Type">
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(VEHICLE_TYPES).map(([type, meta]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setForm({ ...form, type })}
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    form.type === type
                      ? "border-brand-500 bg-brand-50 dark:border-brand-600 dark:bg-brand-950/50"
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{meta.label}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{kg(meta.capacity)}</p>
                </button>
              ))}
            </div>
          </Field>

          <Field label="Label">
            <input
              className="input"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder={VEHICLE_TYPES[form.type].label}
            />
          </Field>

          <Field label="Plate">
            <input
              className="input"
              value={form.plate}
              onChange={(e) => setForm({ ...form, plate: e.target.value })}
              placeholder="16-2140-118"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this vehicle?"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)} disabled={saving}>
              Keep
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={saving}>
              {saving ? "Deleting…" : "Delete vehicle"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className="flex items-start gap-3 rounded-lg bg-rose-50 p-3 dark:bg-rose-950/40">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="text-xs text-rose-800 dark:text-rose-300">
              <p className="font-semibold">{deleting.label}</p>
              <p className="mt-0.5">
                {driverByVehicle(deleting.id)
                  ? `It is assigned to ${driverByVehicle(deleting.id).name}. Reassign that driver first — the server will refuse otherwise.`
                  : "This vehicle is not assigned to any driver."}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <InspectionModal
        open={Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        vehicle={inspecting}
        onSaved={() => load()}
      />

      <InspectionHistoryModal
        open={Boolean(viewingHistory)}
        onClose={() => setViewingHistory(null)}
        vehicle={viewingHistory}
      />
    </div>
  );
}
