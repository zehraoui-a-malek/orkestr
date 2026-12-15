/**
 * Admin · Transport providers.
 *
 * A provider is the company that supplies trucks and drivers. Every driver
 * belongs to one, and the reassignment flow prefers replacements from the same
 * provider before looking at the wider fleet.
 *
 * Deleting a provider that still has drivers is refused by the API — the
 * relationship is contractual, so the admin has to move the drivers first.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { initials } from "../../lib/format.js";
import {
  AlertIcon,
  BuildingIcon,
  EditIcon,
  PlusIcon,
  TrashIcon,
  UsersIcon,
} from "../../components/icons.jsx";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  SkeletonTable,
  useToast,
} from "../../components/ui.jsx";

const EMPTY = { name: "", contactName: "", contactPhone: "", contactEmail: "" };

export default function Providers() {
  const toast = useToast();
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      setProviders(await api.providers());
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

  const totalDrivers = useMemo(
    () => providers.reduce((sum, p) => sum + (p.driverCount || 0), 0),
    [providers]
  );

  const openCreate = () => {
    setForm({ ...EMPTY });
    setEditing({});
  };

  const openEdit = (provider) => {
    setForm({
      name: provider.name || "",
      contactName: provider.contactName || "",
      contactPhone: provider.contactPhone || "",
      contactEmail: provider.contactEmail || "",
    });
    setEditing(provider);
  };

  const save = async () => {
    if (!form?.name?.trim()) {
      toast.error("A provider needs a name");
      return;
    }
    setSaving(true);
    try {
      if (editing?.id) {
        await api.updateProvider(editing.id, form);
        toast.success(`${form.name} updated`);
      } else {
        await api.createProvider(form);
        toast.success(`${form.name} added`);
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
      await api.deleteProvider(deleting.id);
      toast.success(`${deleting.name} removed`);
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonTable rows={4} cols={4} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {providers.length} provider{providers.length === 1 ? "" : "s"} · {totalDrivers} driver
          {totalDrivers === 1 ? "" : "s"} under contract
        </p>
        <Button size="sm" onClick={openCreate}>
          <PlusIcon className="h-4 w-4" /> New provider
        </Button>
      </div>

      <Card className="overflow-hidden">
        {providers.length === 0 ? (
          <EmptyState
            icon={BuildingIcon}
            title="No transport providers yet"
            description="Add the companies that supply your trucks and drivers. Reassignments prefer the same provider."
            action={
              <Button size="sm" onClick={openCreate}>
                <PlusIcon className="h-4 w-4" /> New provider
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2.5">Provider</th>
                  <th className="px-4 py-2.5">Contact</th>
                  <th className="px-4 py-2.5">Drivers</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {providers.map((provider) => (
                  <tr key={provider.id} className="row-hover">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                          {initials(provider.name)}
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {provider.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {provider.id}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs text-slate-700 dark:text-slate-200">
                        {provider.contactName || "—"}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {[provider.contactPhone, provider.contactEmail].filter(Boolean).join(" · ") ||
                          "no contact details"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <Badge tone={provider.driverCount ? "brand" : "neutral"}>
                        <UsersIcon className="h-3 w-3" /> {provider.driverCount || 0}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEdit(provider)}
                          title="Edit"
                        >
                          <EditIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleting(provider)}
                          title="Delete"
                          className="hover:text-alert-600"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ------------------------------------------------------------ edit modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? `Edit ${editing.name}` : "New transport provider"}
        subtitle="A provider supplies both the trucks and the drivers. Reassignments prefer the same provider."
        width="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save changes" : "Add provider"}
            </Button>
          </>
        }
      >
        {form && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name" className="sm:col-span-2">
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Sahara Logistics"
              />
            </Field>
            <Field label="Contact name">
              <input
                className="input"
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                placeholder="Nadia Cherif"
              />
            </Field>
            <Field label="Contact phone">
              <input
                className="input"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                placeholder="+213 ..."
              />
            </Field>
            <Field label="Contact email" className="sm:col-span-2">
              <input
                type="email"
                className="input"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                placeholder="ops@provider.dz"
              />
            </Field>
          </div>
        )}
      </Modal>

      {/* ---------------------------------------------------------- delete modal */}
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Remove this provider?"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)} disabled={saving}>
              Keep
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={saving}>
              {saving ? "Removing…" : "Remove provider"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className="flex items-start gap-3 rounded-lg bg-alert-50 p-3 dark:bg-alert-950/40">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-alert-600 dark:text-alert-400" />
            <div className="text-xs text-alert-800 dark:text-alert-300">
              <p className="font-semibold">{deleting.name}</p>
              <p className="mt-0.5">
                {deleting.driverCount
                  ? `${deleting.driverCount} driver(s) still belong to this provider. Move them to another provider first — the API will refuse the delete.`
                  : "This provider has no drivers. The delete cannot be undone."}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
