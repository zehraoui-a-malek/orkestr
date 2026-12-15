/**
 * Orders manager, shared by the admin and dispatcher dashboards.
 *
 * The two roles have the same CRUD rights on orders (the brief only forbids
 * dispatchers from touching users and planning weights), so there is one
 * implementation with no role branching inside.
 *
 * Phase 4 adds a file import (CSV via PapaParse, Excel via SheetJS) with a
 * column-mapping step, plus a mini-analytics row that follows the active
 * filters. Imported orders go through the normal POST /orders endpoint, so the
 * store cannot tell an imported command from a typed one.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { api } from "../lib/api.js";
import { PRIORITIES, WILAYAS } from "../lib/constants.js";
import {
  addDaysISO,
  daysUntil,
  kg,
  prettyDate,
  todayISO,
} from "../lib/format.js";
import {
  AlertIcon,
  ArrowLeftIcon,
  EditIcon,
  FileSpreadsheetIcon,
  PackageIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
  UploadIcon,
} from "./icons.jsx";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  SkeletonTable,
  PriorityBadge,
  StatusBadge,
  useToast,
} from "./ui.jsx";
import {
  ChartCard,
  DriverLoadBar,
  OrdersPerDayChart,
  PRIORITY_COLORS,
  PriorityDonut,
  STATUS_COLORS,
  STATUS_LABELS,
  StatusBarChart,
  countBy,
  shortDay,
} from "./charts.jsx";

const EMPTY_FORM = {
  destination: "Alger",
  size: 100,
  priority: "Medium",
  deadlineDate: todayISO(),
  reference: "",
};

const EMPTY_MAPPING = {
  destination: "",
  size: "",
  priority: "",
  deadlineDate: "",
  reference: "",
};

const REQUIRED_FIELDS = [
  { key: "destination", label: "Destination / wilaya", aliases: ["destination", "wilaya", "ville", "city", "dest", "lieu"] },
  { key: "size", label: "Load (kg)", aliases: ["size", "load", "charge", "poids", "weight", "kg", "taille", "quantite"] },
  { key: "priority", label: "Priority", aliases: ["priority", "priorite", "urgence", "urgency", "niveau"] },
  { key: "deadlineDate", label: "Deadline", aliases: ["deadline", "deadlinedate", "date", "datelimite", "echeance", "deliverydate", "livraison"] },
];

const OPTIONAL_FIELDS = [
  { key: "reference", label: "Reference (optional)", aliases: ["reference", "ref", "code", "id", "commande"] },
];

/* ------------------------------------------------------------- parse helpers */

const normaliseKey = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

function guessMapping(columns) {
  const lookup = new Map(columns.map((column) => [normaliseKey(column), column]));
  const mapping = { ...EMPTY_MAPPING };
  const used = new Set();

  for (const field of [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS]) {
    // Exact alias first (fast, predictable).
    let match = field.aliases.find((alias) => lookup.has(alias) && !used.has(lookup.get(alias)));
    if (match) {
      match = lookup.get(match);
    } else {
      // Then a conservative containment pass: "Destinataire" contains "dest",
      // "Poids (kg)" contains "poids". Aliases shorter than 3 characters are
      // too ambiguous for this pass.
      match = columns.find(
        (column) =>
          !used.has(column) &&
          field.aliases.some(
            (alias) => alias.length >= 3 && normaliseKey(column).includes(alias)
          )
      );
    }
    if (match) {
      mapping[field.key] = match;
      used.add(match);
    }
  }
  return mapping;
}

function normalisePriority(value) {
  const key = normaliseKey(value);
  if (!key) return "Medium";
  if (["high", "haute", "elevee", "urgent", "urgente", "1", "h"].includes(key)) return "High";
  if (["low", "basse", "faible", "3", "l"].includes(key)) return "Low";
  return "Medium";
}

function parseSize(value) {
  const cleaned = String(value ?? "").replace(/\s/g, "").replace(",", ".");
  const number = Number(cleaned);
  return Number.isFinite(number) && number > 0 ? Math.min(5000, Math.round(number)) : null;
}

function parseDate(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmy) {
    let [, day, month, year] = dmy;
    if (year.length === 2) year = `20${year}`;
    const dd = String(Number(day)).padStart(2, "0");
    const mm = String(Number(month)).padStart(2, "0");
    return `${year}-${mm}-${dd}`;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(
      parsed.getDate()
    ).padStart(2, "0")}`;
  }
  return null;
}

function normaliseDestination(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const match = WILAYAS.find((wilaya) => normaliseKey(wilaya) === normaliseKey(text));
  return match || text;
}

function buildPreview(rows, mapping) {
  return rows.map((row, index) => {
    const destination = mapping.destination ? normaliseDestination(row[mapping.destination]) : "";
    const size = mapping.size ? parseSize(row[mapping.size]) : null;
    const deadlineDate = mapping.deadlineDate ? parseDate(row[mapping.deadlineDate]) : null;
    const priority = normalisePriority(mapping.priority ? row[mapping.priority] : "");
    const reference = mapping.reference ? String(row[mapping.reference] ?? "").trim() : "";

    const errors = [];
    if (!destination) errors.push("destination");
    if (!size) errors.push("load");
    if (!deadlineDate) errors.push("deadline");

    return {
      rowNumber: index + 2,
      destination,
      size,
      priority,
      deadlineDate,
      reference,
      errors,
      valid: errors.length === 0,
    };
  });
}

function eachDay(start, end) {
  if (!start || !end) return [];
  const days = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 14) {
    days.push(cursor);
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }
  return days;
}

/* -------------------------------------------------------------------- cells */

function DeadlineCell({ iso }) {
  const days = daysUntil(iso);
  const tone =
    days < 0 ? "text-rose-600 dark:text-rose-400" : days === 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-600 dark:text-slate-300";
  const suffix = days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? "today" : `in ${days}d`;
  return (
    <div className="whitespace-nowrap">
      <p className="text-xs font-medium text-slate-700 dark:text-slate-200">{prettyDate(iso)}</p>
      <p className={`text-[10px] ${tone}`}>{suffix}</p>
    </div>
  );
}

/* ------------------------------------------------------------ import modal */

function ImportModal({
  open,
  onClose,
  stage,
  setStage,
  fileName,
  headers,
  rawRows,
  mapping,
  setMapping,
  preview,
  setPreview,
  error,
  setError,
  onFile,
  onReset,
  onConfirm,
  importing,
}) {
  const mappedCount = REQUIRED_FIELDS.filter((field) => mapping[field.key]).length;
  const validRows = preview.filter((row) => row.valid);

  const footer = (() => {
    if (stage === "pick") {
      return (
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      );
    }
    if (stage === "map") {
      return (
        <>
          <Button variant="secondary" onClick={onReset} disabled={importing}>
            <ArrowLeftIcon className="h-4 w-4" /> Another file
          </Button>
          <Button
            onClick={() => {
              setPreview(buildPreview(rawRows, mapping));
              setStage("preview");
            }}
            disabled={mappedCount < REQUIRED_FIELDS.length}
          >
            Preview {rawRows.length} row{rawRows.length === 1 ? "" : "s"}
          </Button>
        </>
      );
    }
    return (
      <>
        <Button variant="secondary" onClick={() => setStage("map")} disabled={importing}>
          <ArrowLeftIcon className="h-4 w-4" /> Columns
        </Button>
        <Button onClick={onConfirm} disabled={importing || validRows.length === 0}>
          <UploadIcon className="h-4 w-4" />
          {importing
            ? "Importing…"
            : `Import ${validRows.length} order${validRows.length === 1 ? "" : "s"}`}
        </Button>
      </>
    );
  })();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import orders"
      subtitle="CSV or Excel. Preview first, map columns if the headers differ, then commit."
      width="max-w-3xl"
      footer={footer}
    >
      {stage === "pick" && (
        <div className="space-y-4">
          <label
            htmlFor="order-import-file"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center transition hover:border-brand-400 hover:bg-brand-50/40 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-brand-700"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-300">
              <FileSpreadsheetIcon className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Choose a .csv, .xlsx or .xls file
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Nothing is written until you press Import.
            </span>
            <input
              id="order-import-file"
              type="file"
              accept=".csv,.xlsx,.xls,text/csv"
              className="sr-only"
              onChange={onFile}
            />
          </label>

          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-[11px] dark:border-slate-800 dark:bg-slate-900">
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Expected columns
            </p>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              destination · size (kg) · priority · deadlineDate
              <span className="text-slate-400"> — reference is optional.</span>
            </p>
            <p className="mt-1.5 font-mono text-[10px] text-slate-400 dark:text-slate-500">
              CMD-101, Alger, 120, High, {todayISO()}
            </p>
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
            </p>
          )}
        </div>
      )}

      {stage === "map" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] dark:bg-slate-800/50">
            <span className="font-semibold text-slate-700 dark:text-slate-200">{fileName}</span>
            <span className="text-slate-500 dark:text-slate-400">
              {rawRows.length} row{rawRows.length === 1 ? "" : "s"} · {headers.length} column
              {headers.length === 1 ? "" : "s"}
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300">
            Some headers did not match. Pick which column feeds each order field.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            {REQUIRED_FIELDS.map((field) => (
              <Field key={field.key} label={field.label}>
                <select
                  className="input"
                  value={mapping[field.key]}
                  onChange={(event) =>
                    setMapping((current) => ({ ...current, [field.key]: event.target.value }))
                  }
                >
                  <option value="">— choose a column —</option>
                  {headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
            {OPTIONAL_FIELDS.map((field) => (
              <Field key={field.key} label={field.label}>
                <select
                  className="input"
                  value={mapping[field.key]}
                  onChange={(event) =>
                    setMapping((current) => ({ ...current, [field.key]: event.target.value }))
                  }
                >
                  <option value="">— none —</option>
                  {headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Raw preview
            </p>
            <div className="max-h-52 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="table-head sticky top-0">
                  <tr>
                    {headers.map((header) => (
                      <th key={header} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rawRows.slice(0, 5).map((row, index) => (
                    <tr key={index}>
                      {headers.map((header) => (
                        <td
                          key={header}
                          className="max-w-[180px] truncate whitespace-nowrap px-2.5 py-1.5 text-slate-600 dark:text-slate-300"
                        >
                          {String(row[header] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {mappedCount < REQUIRED_FIELDS.length && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Map all four required columns to continue.
            </p>
          )}
        </div>
      )}

      {stage === "preview" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <Badge tone="neutral">{fileName}</Badge>
            <Badge tone="brand">{preview.length} rows read</Badge>
            <Badge tone="success">{validRows.length} ready</Badge>
            {preview.length - validRows.length > 0 && (
              <Badge tone="danger">{preview.length - validRows.length} to fix</Badge>
            )}
          </div>

          <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="table-head sticky top-0">
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Row</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Reference</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Destination</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Load</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Priority</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Deadline</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {preview.slice(0, 40).map((row) => (
                  <tr key={row.rowNumber} className={row.valid ? "" : "bg-rose-50/50 dark:bg-rose-950/20"}>
                    <td className="px-2.5 py-1.5 text-slate-400">{row.rowNumber}</td>
                    <td className="px-2.5 py-1.5 font-mono text-slate-500 dark:text-slate-400">
                      {row.reference || "—"}
                    </td>
                    <td className="px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      {row.destination || "—"}
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                      {row.size ? kg(row.size) : "—"}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <PriorityBadge priority={row.priority} />
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                      {row.deadlineDate ? prettyDate(row.deadlineDate) : "—"}
                    </td>
                    <td className="px-2.5 py-1.5">
                      {row.valid ? (
                        <Badge tone="success">OK</Badge>
                      ) : (
                        <Badge tone="danger">missing {row.errors.join(", ")}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Imported orders land in the same order book as manually created ones. Recalculate
            the plan afterwards to include them.
          </p>
        </div>
      )}
    </Modal>
  );
}

/* -------------------------------------------------------------------- page */

export default function OrdersManager({ title = "Orders" }) {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const [editing, setEditing] = useState(null); // null | {} | order
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleting, setDeleting] = useState(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importStage, setImportStage] = useState("pick");
  const [importFileName, setImportFileName] = useState("");
  const [importHeaders, setImportHeaders] = useState([]);
  const [importRows, setImportRows] = useState([]);
  const [importMapping, setImportMapping] = useState(EMPTY_MAPPING);
  const [importPreview, setImportPreview] = useState([]);
  const [importError, setImportError] = useState(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [orderList, driverList, currentPlan] = await Promise.all([
        api.orders(),
        api.drivers(),
        api.currentPlan(),
      ]);
      setOrders(orderList);
      setDrivers(driverList);
      setPlan(currentPlan?.plan ?? null);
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

  const driverName = useMemo(() => {
    const map = new Map(drivers.map((d) => [d.id, d.name]));
    return (id) => (id ? map.get(id) || "—" : "—");
  }, [drivers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (priorityFilter !== "all" && o.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        o.reference.toLowerCase().includes(q) ||
        o.destination.toLowerCase().includes(q) ||
        (o.assignedDriverId || "").toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, priorityFilter]);

  const analytics = useMemo(() => {
    const statusCounts = countBy(filtered, (order) => order.status);
    const statusData = ["pending", "assigned", "delivered"].map((status) => ({
      status,
      label: STATUS_LABELS[status],
      value: statusCounts.get(status) || 0,
      color: STATUS_COLORS[status],
    }));

    const priorityCounts = countBy(filtered, (order) => order.priority);
    const priorityData = PRIORITIES.map((priority) => ({
      label: priority,
      value: priorityCounts.get(priority) || 0,
      color: PRIORITY_COLORS[priority],
    }));

    const destinationData = [...countBy(filtered, (order) => order.destination)]
      .map(([name, value]) => ({ name, value, color: "#0B6358" }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    const dates = filtered
      .map((order) => order.deadlineDate)
      .filter(Boolean)
      .sort();
    const start = dates[0] || plan?.periodStart || todayISO();
    const end = dates[dates.length - 1] || plan?.periodEnd || addDaysISO(todayISO(), 2);
    const perDay = eachDay(start, end).map((date) => ({
      key: date,
      label: shortDay(date),
      value: filtered.filter((order) => order.deadlineDate === date).length,
      color: "#0B6358",
    }));

    return {
      statusData,
      priorityData,
      priorityTotal: priorityData.reduce((sum, entry) => sum + entry.value, 0),
      destinationData,
      perDay,
      periodLabel: `${prettyDate(start)} → ${prettyDate(end)}`,
    };
  }, [filtered, plan]);

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, deadlineDate: todayISO() });
    setEditing({});
  };

  const openEdit = (order) => {
    setForm({
      destination: order.destination,
      size: order.size,
      priority: order.priority,
      deadlineDate: order.deadlineDate,
      reference: order.reference,
    });
    setEditing(order);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        destination: form.destination,
        size: Number(form.size),
        priority: form.priority,
        deadlineDate: form.deadlineDate,
        reference: form.reference || undefined,
      };
      if (editing?.id) {
        await api.updateOrder(editing.id, payload);
        toast.success(`Order ${editing.reference} updated`);
      } else {
        const created = await api.createOrder(payload);
        toast.success(`Order ${created.reference} created`);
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
      await api.deleteOrder(deleting.id);
      toast.success(`Order ${deleting.reference} deleted`);
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  /* ------------------------------------------------------------ import flow */

  const openImport = () => {
    setImportStage("pick");
    setImportFileName("");
    setImportHeaders([]);
    setImportRows([]);
    setImportMapping(EMPTY_MAPPING);
    setImportPreview([]);
    setImportError(null);
    setImportOpen(true);
  };

  const resetImportFile = () => {
    setImportStage("pick");
    setImportFileName("");
    setImportHeaders([]);
    setImportRows([]);
    setImportMapping(EMPTY_MAPPING);
    setImportPreview([]);
    setImportError(null);
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImportError(null);
    setImportFileName(file.name);

    try {
      let rows = [];

      if (/\.csv$/i.test(file.name)) {
        const text = await file.text();
        const result = Papa.parse(text, {
          header: true,
          skipEmptyLines: "greedy",
          transformHeader: (header) => String(header).trim(),
        });
        rows = result.data;
        if (!rows.length && result.errors?.length) {
          throw new Error(result.errors[0].message || "Could not read that CSV.");
        }
      } else if (/\.(xlsx|xls)$/i.test(file.name)) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
      } else {
        throw new Error("Only .csv, .xlsx and .xls files are supported.");
      }

      const cleaned = rows.filter((row) =>
        Object.values(row || {}).some((value) => String(value ?? "").trim() !== "")
      );
      if (!cleaned.length) throw new Error("The file has no data rows.");

      const columns = [...new Set(cleaned.flatMap((row) => Object.keys(row)))]
        .filter((column) => column !== "__parsed_extra");

      const guessed = guessMapping(columns);
      setImportHeaders(columns);
      setImportRows(cleaned);
      setImportMapping(guessed);

      const ready = REQUIRED_FIELDS.every((field) => guessed[field.key]);
      if (ready) {
        setImportPreview(buildPreview(cleaned, guessed));
        setImportStage("preview");
      } else {
        setImportStage("map");
      }
    } catch (err) {
      setImportError(err.message);
      setImportStage("pick");
    }
  };

  const confirmImport = async () => {
    const validRows = importPreview.filter((row) => row.valid);
    if (!validRows.length) return;

    setImporting(true);
    let created = 0;
    let failed = 0;

    for (const row of validRows) {
      try {
        await api.createOrder({
          destination: row.destination,
          size: row.size,
          priority: row.priority,
          deadlineDate: row.deadlineDate,
          reference: row.reference || undefined,
        });
        created += 1;
      } catch {
        failed += 1;
      }
    }

    setImporting(false);
    setImportOpen(false);
    if (created) {
      toast.success(
        `${created} order${created === 1 ? "" : "s"} imported${failed ? `, ${failed} failed` : ""}.`
      );
      await load();
    } else {
      toast.error(`Import failed for all ${failed} row${failed === 1 ? "" : "s"}.`);
    }
  };

  if (loading) return <SkeletonTable rows={8} cols={6} />;

  return (
    <div className="space-y-4">
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input h-9 max-w-xs flex-1"
            placeholder="Search reference or wilaya…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select
            className="input h-9 w-auto"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="assigned">Assigned</option>
            <option value="delivered">Delivered</option>
          </select>

          <select
            className="input h-9 w-auto"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="all">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <Button variant="ghost" size="sm" onClick={load} title="Reload">
            <RefreshIcon className="h-4 w-4" />
          </Button>

          <div className="ml-auto flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {filtered.length} of {orders.length}
            </span>
            <Button size="sm" variant="secondary" onClick={openImport}>
              <UploadIcon className="h-4 w-4" /> Import
            </Button>
            <Button size="sm" onClick={openCreate}>
              <PlusIcon className="h-4 w-4" /> New order
            </Button>
          </div>
        </div>
      </Card>

      {/* live mini-analytics — follows the filters above */}
      <ChartCard
        icon={PackageIcon}
        title="Orders per day"
        subtitle={`Where the filtered orders land, by deadline (${analytics.periodLabel}). Follows the filters above.`}
        height={180}
        action={
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {filtered.length} shown
          </span>
        }
      >
        <OrdersPerDayChart data={analytics.perDay} />
      </ChartCard>

      <div className="grid gap-3 sm:grid-cols-3">
        <ChartCard
          icon={PackageIcon}
          title="By status"
          subtitle="Filtered orders."
          height={170}
        >
          <PriorityDonut data={analytics.statusData} centerLabel="orders" />
        </ChartCard>

        <ChartCard
          icon={AlertIcon}
          title="By priority"
          subtitle="Red / amber / teal, app-wide."
          height={170}
        >
          <StatusBarChart data={analytics.priorityData} />
        </ChartCard>

        <ChartCard
          icon={PackageIcon}
          title="Top destinations"
          subtitle="Five busiest wilayas in the current filter."
          height={170}
        >
          <DriverLoadBar data={analytics.destinationData} />
        </ChartCard>
      </div>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={PackageIcon}
            title="No orders match"
            description="Clear the filters, or create the first command for this period."
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={openImport}>
                  <UploadIcon className="h-4 w-4" /> Import
                </Button>
                <Button size="sm" onClick={openCreate}>
                  <PlusIcon className="h-4 w-4" /> New order
                </Button>
              </div>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Destination</th>
                  <th className="px-4 py-2.5">Load</th>
                  <th className="px-4 py-2.5">Priority</th>
                  <th className="px-4 py-2.5">Deadline</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Driver</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((order) => (
                  <tr key={order.id} className="row-hover">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {order.reference}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {order.destination}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      {kg(order.size)}
                    </td>
                    <td className="px-4 py-2.5">
                      <PriorityBadge priority={order.priority} />
                    </td>
                    <td className="px-4 py-2.5">
                      <DeadlineCell iso={order.deadlineDate} />
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      {driverName(order.assignedDriverId)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(order)} title="Edit">
                          <EditIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleting(order)}
                          title="Delete"
                          className="hover:text-rose-600"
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

      <p className="px-1 text-[11px] text-slate-500 dark:text-slate-400">
        Orders are planning inputs. After editing or importing them, recalculate the plan on the
        planning board to see the effect.
      </p>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        stage={importStage}
        setStage={setImportStage}
        fileName={importFileName}
        headers={importHeaders}
        rawRows={importRows}
        mapping={importMapping}
        setMapping={setImportMapping}
        preview={importPreview}
        setPreview={setImportPreview}
        error={importError}
        setError={setImportError}
        onFile={handleFile}
        onReset={resetImportFile}
        onConfirm={confirmImport}
        importing={importing}
      />

      {/* ------------------------------------------------------------ edit modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? `Edit ${editing.reference}` : "New order"}
        subtitle="A command is one delivery: destination, load, priority and deadline."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save changes" : "Create order"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Destination wilaya">
              <select
                className="input"
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
              >
                {WILAYAS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Load (kg)" hint="Must fit in a vehicle: 300 / 900 / 2000 kg">
              <input
                type="number"
                min="1"
                max="5000"
                className="input"
                value={form.size}
                onChange={(e) => setForm({ ...form, size: e.target.value })}
              />
            </Field>

            <Field label="Priority">
              <select
                className="input"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Deadline">
              <input
                type="date"
                className="input"
                value={form.deadlineDate}
                onChange={(e) => setForm({ ...form, deadlineDate: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Reference (optional)" hint="Leave blank to auto-generate CMD-###">
            <input
              className="input"
              placeholder="CMD-041"
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
          </Field>
        </div>
      </Modal>

      {/* ---------------------------------------------------------- delete modal */}
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this order?"
        subtitle="This cannot be undone."
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)} disabled={saving}>
              Keep it
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={saving}>
              {saving ? "Deleting…" : "Delete order"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className="flex items-start gap-3 rounded-lg bg-rose-50 p-3 dark:bg-rose-950/40">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="text-xs text-rose-800 dark:text-rose-300">
              <p className="font-semibold">
                {deleting.reference} · {deleting.destination}
              </p>
              <p className="mt-0.5">
                {kg(deleting.size)} · {deleting.priority} priority · due {prettyDate(deleting.deadlineDate)}
              </p>
              <p className="mt-1">
                {deleting.status === "assigned"
                  ? "It is currently assigned in the plan and will disappear from it."
                  : "It is not part of the current plan."}
              </p>
            </div>
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
          <Badge tone="neutral">{title}</Badge> Tip: recalculate the plan afterwards to redistribute
          the freed capacity.
        </p>
      </Modal>
    </div>
  );
}
