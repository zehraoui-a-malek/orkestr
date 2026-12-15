/**
 * Admin · Accounts.
 *
 * A user is a login; a driver is a planning resource. They are linked by
 * `driverId` when the role is "driver", which is how the API knows whose
 * deliveries to return on /orders/mine.
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { initials } from "../../lib/format.js";
import {
  AlertIcon,
  CheckIcon,
  EditIcon,
  PlusIcon,
  ShieldIcon,
  TrashIcon,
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
  useToast,
} from "../../components/ui.jsx";

const ROLE_TONE = { admin: "danger", dispatcher: "brand", driver: "success" };

export default function Users() {
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      const [userList, driverList] = await Promise.all([api.users(), api.drivers()]);
      setUsers(userList);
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

  const openCreate = () => {
    setForm({ name: "", email: "", password: "", role: "dispatcher", driverId: "", active: true });
    setEditing({});
  };

  const openEdit = (user) => {
    setForm({
      name: user.name,
      email: user.email,
      password: "",
      role: user.role,
      driverId: user.driverId || "",
      active: user.active !== false,
    });
    setEditing(user);
  };

  const save = async () => {
    if (!form.name.trim() || !form.email.trim()) {
      toast.error("Name and email are required");
      return;
    }
    if (!editing?.id && form.password.length < 6) {
      toast.error("The password must be at least 6 characters");
      return;
    }
    if (form.role === "driver" && !form.driverId) {
      toast.error("Pick the driver profile this account belongs to");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name,
        email: form.email,
        role: form.role,
        driverId: form.role === "driver" ? form.driverId : null,
        active: form.active,
      };
      if (form.password) payload.password = form.password;

      if (editing?.id) {
        await api.updateUser(editing.id, payload);
        toast.success(`${form.name} updated`);
      } else {
        await api.createUser(payload);
        toast.success(`${form.name} can now sign in`);
      }
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (user) => {
    try {
      await api.updateUser(user.id, { active: user.active === false });
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await api.deleteUser(deleting.id);
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonTable rows={5} cols={5} />;

  const driverById = new Map(drivers.map((d) => [d.id, d]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {users.length} account{users.length === 1 ? "" : "s"} · roles decide what the API allows
        </p>
        <Button size="sm" onClick={openCreate}>
          <PlusIcon className="h-4 w-4" /> New account
        </Button>
      </div>

      <Card className="overflow-hidden">
        {users.length === 0 ? (
          <EmptyState icon={ShieldIcon} title="No accounts" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2.5">Account</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Driver profile</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((user) => {
                  const driver = user.driverId ? driverById.get(user.driverId) : null;
                  return (
                    <tr key={user.id} className="row-hover">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {initials(user.name)}
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {user.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={ROLE_TONE[user.role]}>{user.role}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {user.role === "driver" ? (
                          driver ? (
                            driver.name
                          ) : (
                            <Badge tone="warning">Unlinked</Badge>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleActive(user)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset transition ${
                            user.active === false
                              ? "bg-slate-100 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700"
                              : "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900"
                          }`}
                          title="Toggle active"
                        >
                          {user.active === false ? <XIcon className="h-3 w-3" /> : <CheckIcon className="h-3 w-3" />}
                          {user.active === false ? "Inactive" : "Active"}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openEdit(user)} title="Edit">
                            <EditIcon className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleting(user)}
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

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? `Edit ${editing.name}` : "New account"}
        subtitle="Drivers get a restricted interface; dispatchers plan orders; admins configure everything."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save changes" : "Create account"}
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
                  placeholder="Yacine Haddad"
                />
              </Field>
              <Field label="Email">
                <input
                  type="email"
                  className="input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="name@orkestr.dz"
                />
              </Field>

              <Field
                label={editing?.id ? "New password (optional)" : "Password"}
                hint="At least 6 characters"
              >
                <input
                  type="password"
                  className="input"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={editing?.id ? "Leave blank to keep" : "••••••••"}
                />
              </Field>

              <Field label="Role">
                <select
                  className="input"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                >
                  <option value="admin">Admin</option>
                  <option value="dispatcher">Dispatcher</option>
                  <option value="driver">Driver</option>
                </select>
              </Field>

              {form.role === "driver" && (
                <Field
                  label="Driver profile"
                  hint="The account can only ever see this driver's deliveries."
                  className="sm:col-span-2"
                >
                  <select
                    className="input"
                    value={form.driverId}
                    onChange={(e) => setForm({ ...form, driverId: e.target.value })}
                  >
                    <option value="">Select a driver…</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Account is active (can sign in)
            </label>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this account?"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)} disabled={saving}>
              Keep
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={saving}>
              {saving ? "Deleting…" : "Delete account"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className="flex items-start gap-3 rounded-lg bg-rose-50 p-3 dark:bg-rose-950/40">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="text-xs text-rose-800 dark:text-rose-300">
              <p className="font-semibold">
                {deleting.name} · {deleting.role}
              </p>
              <p className="mt-0.5">
                The driver profile and its orders are kept. Prefer deactivating if you may need the
                account again. The last active admin cannot be deleted.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
