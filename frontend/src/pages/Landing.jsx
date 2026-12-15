/**
 * Public landing page.
 *
 * This is the only page an unauthenticated visitor sees. It is deliberately
 * honest: simulated positions are labelled as simulated, there are no invented
 * customers or logos, and the prices are marked as a launch hypothesis. The
 * demo CTA writes a lead to the JSON store; it does not send email or take
 * payment.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { useAuth } from "../context/AuthContext.jsx";
import { HOME_BY_ROLE } from "../lib/format.js";
import Logo from "../components/Logo.jsx";
import ChatWidget, { ChatTeaser, DemoRequestModal } from "../components/ChatWidget.jsx";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  InfoIcon,
  MapPinIcon,
  MessageCircleIcon,
  RouteIcon,
  SparkIcon,
  TruckIcon,
  TrophyIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
} from "../components/icons.jsx";
import { Badge, Button } from "../components/ui.jsx";

const fadeUp = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.45, ease: "easeOut" },
};

function HeroMap({ reduce = false }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-edge-light bg-white p-3 shadow-lift dark:border-edge-dark dark:bg-surface-dark-raised">
      <div className="absolute left-5 top-5 z-10 flex flex-wrap gap-1.5">
        <Badge tone="brand">Tournée optimisée</Badge>
        <Badge tone="neutral">3 arrêts</Badge>
      </div>
      <div className="absolute bottom-5 left-5 z-10 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200 backdrop-blur dark:bg-surface-dark/90 dark:text-slate-300 dark:ring-slate-700">
        <InfoIcon className="h-3 w-3 text-accent-600" />
        Positions simulées — démo
      </div>

      <svg
        viewBox="0 0 520 360"
        className="h-auto w-full"
        role="img"
        aria-label="Illustration d'une tournée à trois arrêts avec un camion simulé"
      >
        <defs>
          <pattern id="landing-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M32 0H0V32" fill="none" stroke="#E4E1D8" strokeWidth="1" />
          </pattern>
          <linearGradient id="landing-land" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F7F6F2" />
            <stop offset="100%" stopColor="#EEF5F2" />
          </linearGradient>
        </defs>

        <rect width="520" height="360" rx="14" fill="url(#landing-land)" />
        <rect width="520" height="360" rx="14" fill="url(#landing-grid)" opacity="0.7" />

        {/* abstract terrain blocks: decorative, not data */}
        <path
          d="M28 76h84l26 40-38 54H38L16 116z"
          fill="#0B6358"
          opacity="0.07"
        />
        <path
          d="M392 42h100v58l-64 22-50-34z"
          fill="#E8A33D"
          opacity="0.14"
        />
        <path
          d="M330 268h138l24 44-62 28-100-24z"
          fill="#0B6358"
          opacity="0.05"
        />

        {/* route */}
        <motion.path
          d="M78 292C150 292 150 214 232 214S344 122 450 112"
          fill="none"
          stroke="#0B6358"
          strokeWidth="4"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0, opacity: 0.2 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: reduce ? 0 : 1.6, ease: "easeInOut" }}
        />

        {/* stops */}
        <g>
          <circle cx="78" cy="292" r="9" fill="#0B6358" stroke="#fff" strokeWidth="3" />
          <circle cx="232" cy="214" r="9" fill="#0B6358" stroke="#fff" strokeWidth="3" />
          <circle cx="450" cy="112" r="9" fill="#0B6358" stroke="#fff" strokeWidth="3" />

          <text x="94" y="312" className="fill-slate-500" fontSize="11" fontWeight="600">
            Dépôt
          </text>
          <text x="248" y="222" className="fill-slate-500" fontSize="11" fontWeight="600">
            Blida
          </text>
          <text x="436" y="96" className="fill-slate-500" fontSize="11" fontWeight="600">
            Tipaza
          </text>
        </g>

        {/* truck following the route */}
        <g>
          <circle r="17" fill="#0B6358" stroke="#fff" strokeWidth="3" />
          <g fill="#fff" transform="translate(-9,-6)">
            <rect x="1" y="2" width="10" height="6" rx="1.4" />
            <path d="M11 3.5h3.2L17 6.8V8h-6z" />
            <circle cx="4.5" cy="9.5" r="1.8" />
            <circle cx="13.5" cy="9.5" r="1.8" />
          </g>
          <animateMotion
            dur="9s"
            repeatCount="indefinite"
            rotate="0"
            path="M78 292C150 292 150 214 232 214S344 122 450 112"
          />
        </g>

        {/* subtle pulse on the alert stop */}
        <circle cx="450" cy="112" r="9" fill="none" stroke="#D64545" strokeWidth="2">
          {!reduce && (
            <>
              <animate attributeName="r" values="9;22;9" dur="3.2s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.55;0;0.55" dur="3.2s" repeatCount="indefinite" />
            </>
          )}
        </circle>
      </svg>
    </div>
  );
}

const PROBLEMS = [
  {
    icon: RouteIcon,
    title: "Le planning vit dans un tableur",
    body:
      "Capacités, priorités, dates limites et heures légales sont recopiés à la main. Une ligne oubliée et la journée déraille.",
  },
  {
    icon: AlertIcon,
    title: "Une règle oubliée coûte une journée",
    body:
      "Repos de 9 heures, conduite continue, coupure de nuit : ces contrôles arrivent souvent après le départ, quand il est trop tard.",
  },
  {
    icon: WrenchIcon,
    title: "Les preuves arrivent trop tard",
    body:
      "Une inspection sur papier, un pneu lisse, un document expiré : sans registre, la décision se prend sans preuve.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Importez la journée",
    body: "Commandes, destinations, priorités, chauffeurs, véhicules et disponibilités.",
  },
  {
    n: "02",
    title: "Générez le plan",
    body: "Le moteur affecte les arrêts, ordonne les tournées et compare avec une base FIFO.",
  },
  {
    n: "03",
    title: "Vérifiez les règles",
    body: "Repos, conduite continue, nuit, inspection et documents sont contrôlés avant le départ.",
  },
  {
    n: "04",
    title: "Suivez la démo",
    body: "La carte rejoue le plan sur une horloge accélérée, avec des alertes clairement étiquetées.",
  },
];

const RULES = [
  { label: "9 h de repos avant la prise de service", detail: "Calculé dès la génération du plan." },
  { label: "4 h de conduite continue maximum", detail: "Lecture du journal de statut, pas d'inférence GPS." },
  { label: "Pas de conduite entre 20 h et 5 h", detail: "Rappel souple vers 19 h 45, puis violation." },
  { label: "80 km/h et itinéraire approuvé", detail: "Événements scriptés pour la démo, étiquetés comme tels." },
];

/* ---------------------------------------------------------- landing demos */

/**
 * Four compact, self-contained demos built from the same visual language as
 * the app. They are illustrative only — no auth, no API call, no invented
 * customer data — but they show the real shape of each screen rather than a
 * paragraph claiming it exists.
 */

const DEMO_PRIORITY = {
  High: "#D64545",
  Medium: "#E8A33D",
  Low: "#0B6358",
};

const DEMO_DRIVERS = [
  { name: "Karim", stops: ["High", "Medium", "Low"], load: 72 },
  { name: "Sofiane", stops: ["Medium", "Low"], load: 54 },
  { name: "Nadia", stops: ["High", "High", "Low"], load: 86 },
];

function DemoShell({ title, note, children }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-edge-light bg-white shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised">
      <div className="flex items-center justify-between gap-2 border-b border-edge-light px-4 py-2.5 dark:border-edge-dark">
        <p className="text-xs font-bold text-slate-900 dark:text-slate-50">{title}</p>
        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
          Aperçu
        </span>
      </div>
      <div className="relative h-[184px] overflow-hidden px-4 py-3">{children}</div>
      <p className="mt-auto border-t border-edge-light px-4 py-2 text-[10px] leading-relaxed text-slate-500 dark:border-edge-dark dark:text-slate-400">
        {note}
      </p>
    </div>
  );
}

function PlanningGridDemo() {
  return (
    <DemoShell
      title="Grille de planning"
      note="Priorité, date limite, capacité et heures légales tiennent sur une seule grille."
    >
      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
        <span>Tue 02 Dec · 7 stops</span>
        <span className="text-brand-600 dark:text-brand-300">Plan généré</span>
      </div>

      <div className="mt-2 space-y-2">
        {DEMO_DRIVERS.map((driver, rowIndex) => (
          <div
            key={driver.name}
            className="rounded-lg border border-slate-100 bg-slate-50/70 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <div className="flex items-center gap-2">
              <span className="w-12 shrink-0 truncate text-[10px] font-bold text-slate-700 dark:text-slate-200">
                {driver.name}
              </span>
              <div className="flex flex-1 gap-1">
                {driver.stops.map((priority, index) => (
                  <motion.span
                    key={`${driver.name}-${index}`}
                    initial={{ scale: 0.5, opacity: 0 }}
                    whileInView={{ scale: 1, opacity: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.08 * (rowIndex + index), duration: 0.25 }}
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ background: DEMO_PRIORITY[priority] }}
                    title={`${priority} priority`}
                  />
                ))}
              </div>
              <span className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">
                {driver.load}%
              </span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${driver.load}%` }} />
            </div>
          </div>
        ))}
      </div>
    </DemoShell>
  );
}

function MiniMapDemo({ reduce }) {
  const route = "M18 104 L54 84 L88 92 L122 58 L158 44 L196 22";
  return (
    <DemoShell
      title="Carte live (simulée)"
      note="Chaque camion rejoue le plan sur une horloge accélérée ; la pastille dit clairement que la position est simulée."
    >
      <svg viewBox="0 0 214 128" className="h-full w-full" role="img" aria-label="Route simulée">
        <defs>
          <pattern id="demo-grid" width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M18 0H0V18" fill="none" stroke="#64748b" strokeOpacity="0.12" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="214" height="128" fill="url(#demo-grid)" />
        <path
          d={route}
          fill="none"
          stroke="#0B6358"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="1 7"
          opacity="0.55"
        />
        {[[54, 84], [88, 92], [122, 58], [158, 44], [196, 22]].map(([x, y], index) => (
          <circle key={index} cx={x} cy={y} r="3.4" fill="#fff" stroke="#0B6358" strokeWidth="1.8" />
        ))}
        <circle cx="18" cy="104" r="4.5" fill="#0B6358" />
        <motion.circle
          r="5"
          fill="#D64545"
          stroke="#fff"
          strokeWidth="1.5"
          initial={{ cx: 18, cy: 104 }}
          animate={reduce ? { cx: 122, cy: 58 } : { cx: [18, 54, 88, 122, 158, 196], cy: [104, 84, 92, 58, 44, 22] }}
          transition={reduce ? { duration: 0 } : { duration: 9, repeat: Infinity, ease: "linear" }}
        />
      </svg>
      <div className="absolute right-3 top-2 flex items-center gap-1.5 rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-bold text-slate-600 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900/90 dark:text-slate-300 dark:ring-slate-700">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-alert-500 motion-reduce:animate-none" />
        truck 2 · en route
      </div>
    </DemoShell>
  );
}

const COMPLIANCE_STEPS = [
  { label: "Conduite continue", value: "3 h 52", detail: "sur 4 h autorisées", tone: "warn" },
  { label: "Seuil dépassé", value: "4 h 06", detail: "pause obligatoire", tone: "alert" },
  { label: "Pause en cours", value: "45 min", detail: "repos légal", tone: "brand" },
  { label: "Repos validé", value: "0 h", detail: "prêt à repartir", tone: "ok" },
];

const COMPLIANCE_TONES = {
  warn: "border-accent-200 bg-accent-50 text-accent-800 dark:border-accent-800 dark:bg-accent-900/25 dark:text-accent-300",
  alert: "border-alert-200 bg-alert-50 text-alert-800 dark:border-alert-900 dark:bg-alert-950/40 dark:text-alert-300",
  brand: "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300",
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
};

const COMPLIANCE_DOT = {
  warn: "bg-accent-500",
  alert: "bg-alert-500",
  brand: "bg-brand-500",
  ok: "bg-emerald-500",
};

function ComplianceLoopDemo({ reduce }) {
  const [step, setStep] = useState(1);

  useEffect(() => {
    if (reduce) return undefined;
    const id = setInterval(() => {
      setStep((current) => (current + 1) % COMPLIANCE_STEPS.length);
    }, 2600);
    return () => clearInterval(id);
  }, [reduce]);

  const current = COMPLIANCE_STEPS[step];
  const progress = [96, 100, 55, 0][step];

  return (
    <DemoShell
      title="Conformité en boucle"
      note="Repos de 9 h, 4 h de conduite continue, interdiction de nuit : la règle se déclenche avant le départ."
    >
      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
        <span>Règle · 4 h de conduite continue</span>
        <span>Karim</span>
      </div>

      <div
        className={`mt-2 rounded-xl border px-3 py-2.5 transition ${COMPLIANCE_TONES[current.tone]}`}
        key={step}
      >
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            {current.tone === "alert" && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-alert-400 opacity-70 motion-reduce:animate-none" />
            )}
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${COMPLIANCE_DOT[current.tone]}`} />
          </span>
          <p className="text-xs font-bold">{current.label}</p>
          <span className="ml-auto text-sm font-black tabular-nums">{current.value}</span>
        </div>
        <p className="mt-0.5 pl-[18px] text-[10px] opacity-80">{current.detail}</p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/60 dark:bg-black/20">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              current.tone === "alert" ? "bg-alert-500" : "bg-brand-600"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <ol className="mt-2.5 flex items-center gap-1">
        {COMPLIANCE_STEPS.map((entry, index) => (
          <li
            key={entry.label}
            className={`h-1 flex-1 rounded-full ${
              index <= step ? "bg-brand-600" : "bg-slate-200 dark:bg-slate-700"
            }`}
          />
        ))}
      </ol>
      <p className="mt-1.5 text-[10px] text-slate-400">Journal de statut · pas d'inférence GPS</p>
    </DemoShell>
  );
}

const DEMO_STOPS = [
  { sequence: 1, wilaya: "Alger", eta: "09:10", done: true },
  { sequence: 2, wilaya: "Blida", eta: "10:05", done: true },
  { sequence: 3, wilaya: "Médéa", eta: "11:20", issue: true },
  { sequence: 4, wilaya: "Bouira", eta: "13:40" },
];

function IssueSequenceDemo() {
  return (
    <DemoShell
      title="Aléa & remplaçant"
      note="Une panne signalée depuis le téléphone propose un remplaçant et recalcule la journée."
    >
      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
        <span>Tournée de Karim · 4 arrêts</span>
        <span className="text-accent-700 dark:text-accent-400">1 aléa</span>
      </div>

      <ol className="mt-2 space-y-1">
        {DEMO_STOPS.map((stop) => (
          <li
            key={stop.sequence}
            className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-[10px] ${
              stop.issue
                ? "border-alert-200 bg-alert-50/80 dark:border-alert-900 dark:bg-alert-950/25"
                : "border-slate-100 dark:border-slate-800"
            }`}
          >
            <span
              className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-bold ${
                stop.done
                  ? "bg-brand-600 text-white"
                  : stop.issue
                    ? "bg-alert-500 text-white"
                    : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {stop.done ? <CheckIcon className="h-2.5 w-2.5" /> : stop.sequence}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">{stop.wilaya}</span>
            <span className="ml-auto font-mono text-slate-500 dark:text-slate-400">{stop.eta}</span>
            {stop.issue && (
              <span className="rounded bg-alert-500 px-1 py-0.5 text-[8px] font-bold uppercase text-white">
                panne
              </span>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50/80 px-2 py-1.5 text-[10px] dark:border-brand-900 dark:bg-brand-950/30">
        <WrenchIcon className="h-3 w-3 shrink-0 text-brand-600 dark:text-brand-300" />
        <span className="font-semibold text-brand-800 dark:text-brand-200">
          Remplaçant : Sofiane
        </span>
        <span className="text-brand-700/80 dark:text-brand-300/80">· 2 h libres · même transporteur</span>
      </div>
    </DemoShell>
  );
}


function SectionHeading({ eyebrow, title, children }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
        {eyebrow}
      </p>
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink-800 sm:text-3xl dark:text-white">
        {title}
      </h2>
      {children && (
        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{children}</p>
      )}
    </div>
  );
}

export default function Landing() {
  const { isAuthenticated, role } = useAuth();
  const [demoOpen, setDemoOpen] = useState(false);
  const reduce = useReducedMotion();
  const appHref = HOME_BY_ROLE[role] || "/login";

  const openDemo = () => setDemoOpen(true);

  return (
    <div className="min-h-screen bg-surface-light text-slate-800 dark:bg-surface-dark dark:text-slate-200">
      {/* ------------------------------------------------------------- header */}
      <header className="sticky top-0 z-30 border-b border-edge-light/80 bg-surface-light/85 backdrop-blur dark:border-edge-dark/80 dark:bg-surface-dark/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0" aria-label="Orkestr — accueil">
            <Logo />
          </Link>
          <nav className="ml-4 hidden items-center gap-5 text-xs font-semibold text-slate-600 md:flex dark:text-slate-300">
            <a className="transition hover:text-brand-700 dark:hover:text-brand-300" href="#produit">
              Produit
            </a>
            <a className="transition hover:text-brand-700 dark:hover:text-brand-300" href="#conformite">
              Conformité
            </a>
            <a className="transition hover:text-brand-700 dark:hover:text-brand-300" href="#tarifs">
              Tarifs
            </a>
            <a className="transition hover:text-brand-700 dark:hover:text-brand-300" href="#faq">
              FAQ
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button
              as={Link}
              to={isAuthenticated ? appHref : "/login"}
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
            >
              {isAuthenticated ? "Ouvrir l'application" : "Se connecter"}
            </Button>
            <Button size="sm" onClick={openDemo}>
              <span className="hidden sm:inline">Demander une démo</span>
              <span className="sm:hidden">Démo</span>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* --------------------------------------------------------------- hero */}
        <section className="relative overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 -z-10 opacity-70"
            style={{
              background:
                "radial-gradient(60% 50% at 15% 10%, rgba(11,99,88,0.10), transparent 70%), radial-gradient(45% 45% at 90% 20%, rgba(232,163,61,0.12), transparent 70%)",
            }}
          />
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr,0.95fr] lg:pb-24 lg:pt-20">
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0 : 0.5, ease: "easeOut" }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">
                  <SparkIcon className="h-3 w-3" /> MVP étudiant · ESI-SBA
                </Badge>
                <Badge tone="neutral">Planning · conformité · récompenses</Badge>
              </div>

              <h1 className="mt-4 font-display text-4xl font-bold leading-[1.08] tracking-tight text-ink-900 sm:text-5xl dark:text-white">
                La journée est planifiée.
                <span className="block text-brand-600 dark:text-brand-300">
                  Les règles sont respectées.
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
                Orkestr affecte les commandes aux chauffeurs, ordonne les tournées multi-arrêts,
                contrôle les limites légales et les inspections avant le départ, puis rejoue la
                journée sur une carte de démonstration.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button size="lg" onClick={openDemo}>
                  Demander une démo <ArrowRightIcon className="h-4 w-4" />
                </Button>
                <Button as={Link} to={isAuthenticated ? appHref : "/login"} variant="secondary" size="lg">
                  {isAuthenticated ? "Ouvrir l'application" : "Voir l'application"}
                </Button>
              </div>

              <p className="mt-4 flex max-w-xl items-start gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" />
                Les positions sur la carte sont simulées à partir du plan. Aucun boîtier GPS n'est
                utilisé et aucune télémétrie réelle n'est présentée.
              </p>
            </motion.div>

            <motion.div
              initial={reduce ? false : { opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0 : 0.55, delay: reduce ? 0 : 0.1, ease: "easeOut" }}
            >
              <HeroMap reduce={reduce} />
            </motion.div>
          </div>
        </section>

        {/* ----------------------------------------------------------- problems */}
        <motion.section className="border-y border-edge-light bg-white/60 py-14 dark:border-edge-dark dark:bg-surface-dark-raised/40" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading eyebrow="Le problème" title="Trois décisions prises trop tard">
              Un planning de livraison n'est pas seulement un ordre de passage. C'est un ensemble de
              contraintes qui se contredisent souvent.
            </SectionHeading>
            <div className="mt-8 grid gap-3 md:grid-cols-3">
              {PROBLEMS.map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-edge-light bg-white p-5 shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-alert-50 text-alert-600 dark:bg-alert-950/50 dark:text-alert-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-50">{title}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* ---------------------------------------------------------- how it works */}
        <motion.section id="produit" className="py-16" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading eyebrow="Comment ça marche" title="Du tableur à une journée expliquée">
              Quatre étapes, un seul jeu de données. La même logique alimente le tableau de bord,
              l'application chauffeur et la carte de démonstration.
            </SectionHeading>
            <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => (
                <div key={step.n} className="relative rounded-2xl border border-edge-light bg-white p-5 shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised">
                  <p className="font-mono text-xs font-bold text-brand-600 dark:text-brand-300">{step.n}</p>
                  <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-50">{step.title}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* -------------------------------------------------------- mini demos */}
        <motion.section id="apercu" className="border-y border-edge-light bg-white/60 py-16 dark:border-edge-dark dark:bg-surface-dark-raised/40" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading eyebrow="Aperçu" title="Quatre écrans, quatre démos réelles">
              Des versions compactes des mêmes composants que l'application — pas des captures
              marketing. Le planning, la carte, la conformité et les aléas chauffeur, en un coup
              d'œil.
            </SectionHeading>
            <div className="mt-9 grid gap-3 md:grid-cols-2">
              <PlanningGridDemo />
              <MiniMapDemo reduce={reduce} />
              <ComplianceLoopDemo reduce={reduce} />
              <IssueSequenceDemo />
            </div>
            <p className="mt-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
              Données illustratives. Les positions de la carte sont simulées et étiquetées comme
              telles dans l'application.
            </p>
          </div>
        </motion.section>

        {/* ---------------------------------------------------------- compliance */}
        <motion.section id="conformite" className="py-16" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-[0.95fr,1.05fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
                Conformité
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink-800 sm:text-3xl dark:text-white">
                Les règles sont dans le moteur, pas dans un post-it.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Le contrôle de conformité est un module pur, séparé du serveur et de l'horloge. Il
                distingue deux sources : ce que le plan permet de calculer, et ce que le chauffeur
                déclare dans son journal de statut.
              </p>
              <div className="mt-5 space-y-2">
                {RULES.map((rule) => (
                  <div key={rule.label} className="flex items-start gap-2.5 rounded-xl border border-edge-light bg-white px-3.5 py-2.5 dark:border-edge-dark dark:bg-surface-dark-raised">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                      <CheckIcon className="h-3 w-3" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{rule.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{rule.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-edge-light bg-white p-5 shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised">
              <div className="flex items-center justify-between gap-2 border-b border-edge-light pb-3 dark:border-edge-dark">
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-alert-50 text-alert-600 dark:bg-alert-950/50 dark:text-alert-400">
                    <AlertIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-50">Flux d'alertes</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Exemples de démonstration</p>
                  </div>
                </div>
                <Badge tone="neutral">démo</Badge>
              </div>

              <div className="mt-3 space-y-2">
                <div className="rounded-xl border border-alert-200 bg-alert-50/70 p-3 dark:border-alert-900 dark:bg-alert-950/30">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-alert-800 dark:text-alert-300">
                    <ClockIcon className="h-3.5 w-3.5" /> Conduite continue — 4 h 30 sans pause
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-alert-700/90 dark:text-alert-300/80">
                    Mehdi Amrani a conduit de 06:00 à 10:30 sans la pause de 30 minutes requise.
                    L'alerte est levée depuis le journal de statut, pas depuis un trace GPS.
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <Badge tone="danger">élevée</Badge>
                    <Badge tone="neutral">journal de statut</Badge>
                  </div>
                </div>

                <div className="rounded-xl border border-alert-200 bg-alert-50/70 p-3 dark:border-alert-900 dark:bg-alert-950/30">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-alert-800 dark:text-alert-300">
                    <ClockIcon className="h-3.5 w-3.5" /> Conduite de nuit après 20 h
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-alert-700/90 dark:text-alert-300/80">
                    Amine Belkacem conduisait encore à 20:40, dans la fenêtre interdite
                    20:00–05:00. Reprise autorisée à 05:00.
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <Badge tone="danger">critique</Badge>
                    <Badge tone="neutral">journal de statut</Badge>
                  </div>
                </div>

                <div className="rounded-xl border border-accent-200 bg-accent-50/70 p-3 dark:border-accent-800 dark:bg-accent-900/20">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-accent-800 dark:text-accent-300">
                    <MapPinIcon className="h-3.5 w-3.5" /> Déviation et vitesse — données scriptées
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-accent-700/90 dark:text-accent-300/80">
                    Sofiane Boukhalfa : 3,4 km hors de la Rocade Sud à 10:10. Karim Zeroual :
                    92 km/h sur la RN5 en zone 80 à 11:20. Ces deux événements sont pré-écrits pour
                    la démo, pas calculés depuis un trace GPS.
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <Badge tone="warning">scripté</Badge>
                    <Badge tone="neutral">démonstration</Badge>
                  </div>
                </div>
              </div>

              <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-400">
                <InfoIcon className="mt-0.5 h-3 w-3 shrink-0" />
                Ces lignes reprennent le jeu de démonstration seedé (noms, heures et distances
                inclus), pas une flotte réelle. Les événements de vitesse et de déviation sont
                explicitement étiquetés comme scriptés.
              </p>
            </div>
          </div>
        </motion.section>

        {/* --------------------------------------------------------------- pricing */}
        <motion.section id="tarifs" className="border-y border-edge-light bg-white/60 py-16 dark:border-edge-dark dark:bg-surface-dark-raised/40" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading eyebrow="Prix de lancement" title="Une grille simple, encore à valider">
              Tarifs de lancement en dinars algériens. Ils sont volontairement bas pour obtenir des
              retours terrain, pas pour maximiser le revenu.
            </SectionHeading>

            <div className="mt-8 grid gap-3 lg:grid-cols-3">
              <div className="rounded-2xl border border-edge-light bg-white p-5 shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised">
                <div className="flex items-center gap-2">
                  <WalletIcon className="h-4 w-4 text-brand-600 dark:text-brand-300" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Essentiel</p>
                </div>
                <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink-900 dark:text-white">
                  9 900 <span className="text-sm font-semibold text-slate-500">DA / mois</span>
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Jusqu'à 5 chauffeurs</p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {[
                    "Planning et tournées multi-arrêts",
                    "Carte de démonstration simulée",
                    "Alertes de conformité",
                    "Inspections véhicule",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" />
                      {item}
                    </li>
                  ))}
                </ul>
                <Button variant="secondary" className="mt-5 w-full" onClick={openDemo}>
                  Choisir Essentiel
                </Button>
              </div>

              <div className="relative rounded-2xl border-2 border-brand-600 bg-white p-5 shadow-lift dark:border-brand-500 dark:bg-surface-dark-raised">
                <div className="absolute -top-2.5 left-5">
                  <Badge tone="brand">Recommandé</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <TrophyIcon className="h-4 w-4 text-accent-600 dark:text-accent-400" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Croissance</p>
                </div>
                <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink-900 dark:text-white">
                  2 500 <span className="text-sm font-semibold text-slate-500">DA / chauffeur / mois</span>
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  15 chauffeurs ≈ 37 500 DA / mois
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {[
                    "Tout Essentiel",
                    "Récompenses et classement mensuel",
                    "Transporteurs et réaffectation",
                    "Rappels d'expiration des documents",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" />
                      {item}
                    </li>
                  ))}
                </ul>
                <Button className="mt-5 w-full" onClick={openDemo}>
                  Demander une démo
                </Button>
              </div>

              <div className="rounded-2xl border border-edge-light bg-white p-5 shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised">
                <div className="flex items-center gap-2">
                  <UsersIcon className="h-4 w-4 text-brand-600 dark:text-brand-300" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Entreprise</p>
                </div>
                <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink-900 dark:text-white">
                  Sur devis
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  À partir d'environ 2 000 DA / chauffeur / mois + mise en place
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {[
                    "Tout Croissance",
                    "Accompagnement de mise en place",
                    "Hébergement et stockage à définir",
                    "Conditions adaptées au volume",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" />
                      {item}
                    </li>
                  ))}
                </ul>
                <Button variant="secondary" className="mt-5 w-full" onClick={openDemo}>
                  Parler du projet
                </Button>
              </div>
            </div>

            <div className="mt-4 flex flex-col items-center gap-2 text-center">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Tarifs de lancement, sujets à ajustement selon les retours terrain.
              </p>
              <p className="max-w-2xl text-[10px] leading-relaxed text-slate-400 dark:text-slate-500">
                Prix indicatifs en DA pour ce MVP étudiant. Ils ne constituent pas une offre
                commerciale ferme. Aucun paiement ni abonnement n'est traité par l'application.
              </p>
            </div>
          </div>
        </motion.section>

        {/* ------------------------------------------------------- chat + FAQ */}
        <motion.section id="faq" className="py-16" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:px-6 lg:grid-cols-[1fr,1.1fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
                Questions fréquentes
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink-800 sm:text-3xl dark:text-white">
                Les réponses courtes, sans détour.
              </h2>
              <div className="mt-5 space-y-2">
                <details className="group rounded-xl border border-edge-light bg-white px-4 py-3 dark:border-edge-dark dark:bg-surface-dark-raised">
                  <summary className="cursor-pointer list-none text-xs font-semibold text-slate-800 marker:hidden dark:text-slate-100">
                    Est-ce que la carte utilise un vrai GPS ?
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Non. Le plan est rejoué sur une horloge accélérée. En production, il faudrait
                    une application mobile ou un boîtier télématique, avec le consentement du
                    chauffeur.
                  </p>
                </details>
                <details className="group rounded-xl border border-edge-light bg-white px-4 py-3 dark:border-edge-dark dark:bg-surface-dark-raised">
                  <summary className="cursor-pointer list-none text-xs font-semibold text-slate-800 marker:hidden dark:text-slate-100">
                    Le chatbot utilise-t-il une IA ?
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Non, pas dans cette phase. C'est un moteur de règles avec des réponses écrites.
                    Un passage à un LLM via un proxy serveur est prévu en phase 4, pas implémenté.
                  </p>
                </details>
                <details className="group rounded-xl border border-edge-light bg-white px-4 py-3 dark:border-edge-dark dark:bg-surface-dark-raised">
                  <summary className="cursor-pointer list-none text-xs font-semibold text-slate-800 marker:hidden dark:text-slate-100">
                    Les primes sont-elles réellement payées ?
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Non. L'application enregistre le palier atteint. Elle ne calcule pas de paie et
                    n'effectue aucun virement.
                  </p>
                </details>
              </div>
            </div>
            <ChatTeaser onOpen={() => window.dispatchEvent(new Event("orkestr:open-chat"))} />
          </div>
        </motion.section>

        {/* ---------------------------------------------------------------- CTA */}
        <motion.section className="pb-16" {...(reduce ? {} : fadeUp)}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="relative overflow-hidden rounded-2xl bg-brand-600 px-6 py-10 text-white shadow-lift sm:px-10">
              <div
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                  background:
                    "radial-gradient(50% 80% at 90% 10%, rgba(232,163,61,0.5), transparent 65%)",
                }}
              />
              <div className="relative flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-100">
                    Prochaine étape
                  </p>
                  <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                    Voyez votre propre journée dans Orkestr.
                  </h2>
                  <p className="mt-2 max-w-xl text-sm text-brand-50/90">
                    Une démo guidée de 20 minutes, sans engagement. Vos coordonnées sont enregistrées
                    dans l'application, rien de plus.
                  </p>
                </div>
                <Button size="lg" variant="inverse" className="shrink-0" onClick={openDemo}>
                  Demander une démo <ArrowRightIcon className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </motion.section>
      </main>

      {/* --------------------------------------------------------------- footer */}
      <footer className="border-t border-edge-light bg-white/70 py-10 dark:border-edge-dark dark:bg-surface-dark-raised/60">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:px-6 md:grid-cols-[1.2fr,1fr,1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Planification de flotte, conformité et récompenses. Projet étudiant ESI-SBA, construit
              avec des données de démonstration.
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Produit
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <li><a className="hover:text-brand-700 dark:hover:text-brand-300" href="#produit">Fonctionnalités</a></li>
              <li><a className="hover:text-brand-700 dark:hover:text-brand-300" href="#conformite">Conformité</a></li>
              <li><a className="hover:text-brand-700 dark:hover:text-brand-300" href="#tarifs">Tarifs</a></li>
              <li><Link className="hover:text-brand-700 dark:hover:text-brand-300" to="/login">Se connecter</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Transparence
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <li className="flex items-start gap-1.5">
                <InfoIcon className="mt-0.5 h-3 w-3 shrink-0" /> Positions simulées, pas de GPS réel
              </li>
              <li className="flex items-start gap-1.5">
                <MessageCircleIcon className="mt-0.5 h-3 w-3 shrink-0" /> Chatbot à règles, pas un LLM
              </li>
              <li className="flex items-start gap-1.5">
                <WalletIcon className="mt-0.5 h-3 w-3 shrink-0" /> Récompenses informatives
              </li>
              <li className="flex items-start gap-1.5">
                <TruckIcon className="mt-0.5 h-3 w-3 shrink-0" /> Stockage JSON, pas une base de production
              </li>
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-6xl flex-col gap-1 border-t border-edge-light px-4 pt-4 text-[10px] text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-edge-dark">
          <p>© {new Date().getFullYear()} Orkestr — projet étudiant. Aucune offre commerciale ferme.</p>
          <p>Prix de lancement · données de démonstration · pas de paiement traité</p>
        </div>
      </footer>

      <ChatWidget onRequestDemo={openDemo} />
      <DemoRequestModal open={demoOpen} onClose={() => setDemoOpen(false)} source="landing" />
    </div>
  );
}
