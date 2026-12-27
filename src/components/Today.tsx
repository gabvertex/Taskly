"use client";

import { useState, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { ArrowRight, Check, Circle, Plus, CalendarDays, Sparkles, Sun, X } from "lucide-react";
import { useLanguage } from "../lib/LanguageContext";
import { historyList, previewBackup, type Revision } from "../lib/recovery";
import { apiFetch, localKey } from "../lib/api";
import { parseNaturalDate, softDeleteTaskLocal } from "../lib/taskModel";
import { localDay, dayOffset, rankedTasks, itemPriority, type FeedTask } from "../lib/taskFeed";
import CalendarView from "./CalendarView";

type Update = Dispatch<SetStateAction<FeedTask[]>>;
type Props = { tasks: FeedTask[]; update: Update };
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm font-semibold hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 text-white text-sm font-semibold px-4 py-2 hover:bg-cyan-800 disabled:opacity-50";
const field = "min-w-0 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-cyan-500 dark:bg-gray-900 dark:border-gray-700 dark:text-white";

function makeTask(title: string, deadline: string): FeedTask {
  return { id: crypto.randomUUID(), title, deadline, priority: "medium", status: "todo", subtasks: [], createdAt: new Date().toISOString() };
}

function QuickForm({ update, close, note }: { update: Update; close?: () => void; note?: (value: string) => void }) {
  const en = useLanguage().language === "en";
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const parsed = parseNaturalDate(value);
  return <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
    event.preventDefault();
    if (!value.trim()) return;
    if (note) note(value.trim());
    else update(prev => [makeTask(parsed.title || value.trim(), parsed.deadline || localDay()), ...prev]);
    setValue("");
    input.current?.focus();
    close?.();
  }}>
    <input ref={input} autoFocus={!!close} className={field + " flex-1 w-32"} value={value}
      onChange={event => setValue(event.target.value)} maxLength={500}
      aria-label={note ? (en ? "Idea" : "Idea") : (en ? "New task" : "Nuova attività")}
      placeholder={note ? (en ? "Write an idea…" : "Scrivi un’idea…") : en ? "Add a task, e.g. Review tomorrow" : "Aggiungi un’attività, es. Ripassare domani"} />
    {!note && parsed.deadline && <span className="text-xs font-medium text-cyan-700 dark:text-cyan-300">{parsed.deadline}</span>}
    <button className={primary} disabled={!value.trim()}><Plus size={16}/>{en ? "Add" : "Aggiungi"}</button>
  </form>;
}

export function Capture({ update, addNote }: { update: Update; addNote: (value: string) => void }) {
  const en = useLanguage().language === "en";
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(() => new URLSearchParams(location.search).has("capture"));
  const [idea, setIdea] = useState(false);
  const title = en ? "Quick capture" : "Aggiunta rapida";
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  return <>
    <button className="shrink-0 p-1.5 rounded-lg bg-cyan-700 text-white" aria-label={title} title={title + " · Ctrl/⌘+Shift+K"} onClick={() => setOpen(true)}><Plus size={16}/></button>
    {open && <dialog ref={dialog} onClose={() => setOpen(false)} aria-label={title}
      className="m-auto w-[min(94vw,540px)] rounded-2xl bg-white dark:bg-gray-900 dark:text-white p-5 shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between mb-4"><h2 className="font-bold">{title}</h2>
        <button aria-label={en ? "Close" : "Chiudi"} onClick={() => dialog.current?.close()}><X size={18}/></button></div>
      <div className="flex gap-2 mb-3">
        <button className={idea ? button : primary} onClick={() => setIdea(false)}>{en ? "Task" : "Attività"}</button>
        <button className={idea ? primary : button} onClick={() => setIdea(true)}>{en ? "New note" : "Nuova nota"}</button>
      </div>
      <QuickForm update={update} close={() => dialog.current?.close()} note={idea ? addNote : undefined}/>
      <p className="mt-3 text-xs text-gray-500">{idea ? (en ? "Saved as an editable page." : "Salvata come pagina modificabile.") :
        (en ? "Defaults to today. Try tomorrow or Friday." : "Scadenza predefinita oggi. Prova anche domani o venerdì.")}</p>
    </dialog>}
  </>;
}

export function SyncStatus({ status, resolve }: { status: string; resolve: () => void }) {
  const en = useLanguage().language === "en";
  const message = {
    conflict: en ? "Changed on another device. Keep both versions and cancel conflicting deletions." : "Modifica su un altro dispositivo. Conserva entrambe le versioni e annulla le eliminazioni in conflitto.",
    offline: en ? "Offline. Changes are queued on this device." : "Offline. Modifiche in attesa su questo dispositivo.",
    error: en ? "Not synced yet. Retrying automatically." : "Sincronizzazione in attesa. Riprovo automaticamente.",
    full: en ? "Local storage unavailable. Keep this tab open and export your data." : "Memoria locale non disponibile. Tieni aperta la scheda ed esporta i dati.",
  }[status];
  if (!message) return null;
  return <div role="alert" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] w-max max-w-[94vw] px-4 py-3 bg-amber-100 text-amber-950 shadow-lg rounded-xl text-sm">
    {message} {status === "conflict" && <button className={primary} onClick={resolve}>{en ? "Keep both" : "Conserva entrambe"}</button>}
  </div>;
}

export function Agenda({ tasks, update }: Props) {
  const en = useLanguage().language === "en";
  const scheduled = tasks.filter(task => task.deadline).map(task => ({
    id: task.id, title: task.title, priority: itemPriority[task.priority], date: task.deadline,
    completed: task.status === "done", recurrence: task.recurrence || "",
  }));
  function save(next) {
    const changes = new Map<string, any>(next.tasks.map(event => [event.id, event]));
    const before = new Map(scheduled.map(t => [t.id, t]));
    const added = next.tasks.filter(event => !before.has(event.id)).map(event => ({
      ...makeTask(event.title, event.date), recurrence: event.recurrence,
      priority: event.priority === "Alta" ? "high" : event.priority === "Bassa" ? "low" : "medium",
    }));
    update(prev => [...added, ...prev.map(task => {
      const old = before.get(task.id);
      if (!old) return task;
      const event = changes.get(task.id);
      if (!event || event.deleted) return softDeleteTaskLocal(task);
      if (event === old) return task;
      return { ...task, deadline: event.date, recurrence: event.recurrence,
        ...(old.completed !== event.completed ? { status: event.completed ? "done" : "todo",
          completedAt: event.completed ? new Date().toISOString() : undefined } : {}) };
    })]);
  }
  return <section className="text-gray-900 dark:text-gray-100">
    <h1 className="text-2xl font-bold mb-4">{en ? "Calendar" : "Calendario"}</h1>
    <CalendarView unified title="" tasks={scheduled} setTasks={save} page={undefined} onRename={undefined} onIconChange={undefined}/>
  </section>;
}

type Proposal = { id?: string; title: string; date: string; original?: string; selected: boolean };
function Plan({ tasks, update, pages, day }: Props & { pages: any[]; day: string }) {
  const { language } = useLanguage();
  const en = language === "en";
  const [meeting] = useState(() => new URLSearchParams(location.search).has("meeting") ? sessionStorage.getItem(localKey("plan_meeting")) : null);
  const [notes, setNotes] = useState(meeting || "");
  useEffect(() => { if (meeting) sessionStorage.removeItem(localKey("plan_meeting")); }, [meeting]);
  const [items, setItems] = useState<Proposal[]>([]);
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const candidates = tasks.filter(t => !t.deadline || t.deadline <= day).slice(0, 20);
  const sources = pages.filter(p => !p.deleted && !p.locked && Array.isArray(p.data?.blocks) &&
    !p.data.blocks.some(b => String(b?.content || "").startsWith("E2EE_")) && p.data.blocks.some(b => typeof b?.content === "string" && b.content.trim()));
  const overdue = candidates.filter(t => t.deadline && t.deadline < day);
  function scheduleLocally(list: FeedTask[]) {
    setNotice("");
    setSummary(en ? "Local schedule, up to three tasks per day." : "Piano locale, fino a tre attività al giorno.");
    setItems(list.map((t, i) => ({
      title: t.title, id: t.id, original: t.deadline,
      date: dayOffset(day, Math.floor(i / 3)), selected: true,
    })));
  }
  function splitNotes() {
    setNotice("");
    const lines = notes.split(/\r?\n/).map(s => s.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")).filter(Boolean);
    setSummary(en ? "One task per line, up to 20 lines. Select the tasks to add." : "Un’attività per riga, fino a 20 righe. Seleziona quelle da aggiungere.");
    setItems(lines.slice(0, 20).map(line => {
      const parsed = parseNaturalDate(line);
      return { title: parsed.title || line, date: parsed.deadline || day, selected: false };
    }));
  }
  function editNotes(value: string) {
    setNotes(value);
    setItems([]); setSummary(""); setNotice("");
  }
  async function suggest() {
    setBusy(true);
    setItems([]);
    setNotice("");
    setSummary("");
    const planning = !notes.trim();
    try {
      const result = await apiFetch("/ai/plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, lang: language, mode: planning ? "plan" : "extract",
          ...(planning ? { tasks: candidates.map(({ title, deadline, priority }) => ({ title, deadline, priority })) } : { text: notes }) }),
      });
      if (result.status === 401) return setNotice(en ? "Sign in to use AI." : "Accedi per usare l’AI.");
      if (result.status === 429) return setNotice(en ? "Daily AI limit reached." : "Crediti AI esauriti. Riprova più tardi.");
      if (!result.ok) throw new Error();
      const plan = await result.json();
      setItems(plan.tasks.map(p => {
        const original = planning ? candidates[p.index] : undefined;
        return { id: original?.id, title: original?.title ?? p.title, original: original?.deadline, date: p.date, selected: true };
      }));
      setSummary(plan.summary);
    } catch { setNotice(en ? "AI unavailable. Your tasks are unchanged." : "AI non disponibile. Le attività sono rimaste invariate."); }
    finally { setBusy(false); }
  }
  const selected = items.filter(p => p.selected && p.date && p.title.trim());
  function apply() {
    const changes = new Map(selected.filter(p => p.id).map(p => [p.id, p]));
    const added = selected.filter(p => !p.id).map(p => makeTask(p.title.trim(), p.date));
    if (selected.some(p => p.id && !tasks.some(t => t.id === p.id && t.deadline === p.original))) {
      setNotice(en ? "Tasks changed. Generate a new plan." : "Le attività sono cambiate. Genera un nuovo piano.");
      return;
    }
    update(prev => [...added, ...prev.map(t => {
      const change = changes.get(t.id);
      return change ? { ...t, deadline: change.date } : t;
    })]);
    setItems([]); setSummary(""); setNotice(en ? "Plan applied." : "Piano applicato.");
  }
  return <details open={meeting ? true : undefined} className="rounded-2xl border border-cyan-200 dark:border-cyan-900 p-4 bg-cyan-50/40 dark:bg-cyan-950/20">
    <summary className="cursor-pointer font-semibold text-sm text-cyan-800 dark:text-cyan-300"><Sparkles size={16} className="inline mr-2"/>{en ? "Plan with AI" : "Pianifica con l’AI"}</summary>
    <div className="grid gap-3 mt-4">
      <select disabled={busy} className={field + " w-full"} aria-label={en ? "Source" : "Origine"} value="" onChange={e => {
        const page = sources.find(p => String(p.id) === e.target.value);
        if (page) editNotes(page.data.blocks.map(b => b?.content || "").join("\n").slice(0,12000));
      }}><option value="">{en ? "Use a note…" : "Usa una nota…"}</option>
        {sources.map(page => <option key={page.id} value={page.id}>{page.label}</option>)}</select>
      <textarea className={field} rows={4} value={notes} disabled={busy} onChange={e => editNotes(e.target.value)} maxLength={12000}
        placeholder={en ? "Paste notes or a meeting transcript. Leave blank to plan your tasks." : "Incolla appunti o la trascrizione di una riunione. Lascia vuoto per pianificare le attività."}/>
      <p className="text-xs text-gray-600 dark:text-gray-400">{notes.trim()
        ? (en ? "Only AI extraction sends this text to the provider." : "Solo l’estrazione con AI invia questo testo al servizio esterno.")
        : (en ? "An AI plan shares task titles, priorities and dates" : "Il piano con AI invia titoli, priorità e date delle attività aperte") + " (" + candidates.length + ")"}</p>
      <div className="flex flex-wrap gap-2">
        <button className={primary} onClick={suggest} disabled={busy || (!notes.trim() && !candidates.length)}>{busy ? "…" : notes.trim() ? (en ? "Summarize and extract with AI" : "Riassumi ed estrai con AI") : (en ? "Suggest an AI plan" : "Proponi con AI")}</button>
        {notes.trim() ? <button disabled={busy} className={button} onClick={splitNotes}>
          {en ? "Split by line without AI" : "Dividi per riga senza AI"}
        </button> : <>
          {!!candidates.length && <button disabled={busy} className={button} onClick={() => scheduleLocally(candidates)}>
            {en ? "Plan without AI" : "Pianifica senza AI"}
          </button>}
          {!!overdue.length && overdue.length < candidates.length && <button disabled={busy} className={button} onClick={() => scheduleLocally(overdue)}>
            {en ? "Reschedule overdue" : "Ripianifica scadute"}
          </button>}
        </>}
      </div>
      {summary && <p className="whitespace-pre-wrap text-sm">{summary}</p>}
      {items.map((p,i) => {
        const edit = (patch: Partial<Proposal>) => setItems(prev => prev.map((v,j) => i === j ? { ...v, ...patch } : v));
        return <div key={i} className="flex flex-wrap gap-2 items-center">
          <input type="checkbox" checked={p.selected} onChange={() => edit({ selected: !p.selected })} aria-label={p.title}/>
          {p.id ? <span className="text-sm flex-1 break-words">{p.title}{p.original && " · " + p.original}</span> : <input className={field + " flex-1"} aria-label={en ? "Title" : "Titolo"} value={p.title} onChange={e => edit({ title: e.target.value })}/>}
          <input type="date" className={field} aria-label={en ? "Due date" : "Scadenza"} value={p.date} onChange={e => edit({ date: e.target.value })}/>
        </div>;
      })}
      {!!items.length && <div className="flex gap-2"><button className={primary} onClick={apply} disabled={!selected.length}>{en ? "Apply" : "Applica"} ({selected.length})</button>
        <button className={button} onClick={() => { setItems([]); setSummary(""); }}>{en ? "Discard" : "Scarta"}</button></div>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </div>
  </details>;
}

function Recovery({ update, restorePage }: { update: Update; restorePage: (page: any) => void }) {
  const en = useLanguage().language === "en";
  const [list, setList] = useState<Revision[]>([]);
  const [message, setMessage] = useState("");
  return <details onToggle={e => { if (e.currentTarget.open) { setList(historyList()); setMessage(""); } }}
    className="border-t border-gray-200 dark:border-gray-800 py-4">
    <summary className="cursor-pointer text-sm font-medium">{en ? "History and recovery" : "Cronologia e recupero"}</summary>
    <p className="text-sm my-3">{en ? "Recent versions on this device. Choose a trusted Taskly JSON backup to preview more versions." : "Versioni recenti su questo dispositivo. Scegli un tuo backup JSON di Taskly per vederne l’anteprima."}</p>
    <input className="max-w-full text-xs" type="file" accept=".json" onChange={async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        if (file.size > 20000000) throw new Error();
        const entries = previewBackup(JSON.parse(await file.text()));
        setList(entries); setMessage(en ? "Preview" : "Anteprima");
      } catch { setMessage(en ? "Invalid backup or over 20 MB." : "Backup non valido o superiore a 20 MB."); }
    }}/>
    <div role="status" className="text-sm my-2">{message}</div>
    <div className="max-h-80 overflow-y-auto">{list.map(({ at, record, kind }, index) =>
      <div key={index} className="flex flex-wrap gap-2 items-center justify-between py-2 text-sm">
        <div className="flex-1 min-w-32 truncate">{record.label || record.title || "—"}<br/>
        <span className="text-xs text-gray-500">{new Date(at).toLocaleString(en ? "en-US" : "it-IT")}</span></div>
        <button className={button} onClick={() => {
          const value = { ...record, id: crypto.randomUUID(), deleted: false, deletedAt: undefined, createdAt: new Date().toISOString(), updatedAt: undefined };
          const suffix = en ? " (copy)" : " (copia)";
          if (kind === "pages") restorePage({ ...value, label: (record.label || "") + suffix, parentId: null, sharing: undefined, isTemplate: false });
          else update(prev => [{ ...makeTask(record.title, ""), ...value, sourcePage: undefined, title: record.title + suffix }, ...prev]);
          setMessage(en ? "Copy created" : "Copia creata");
        }}>{en ? "Restore as copy" : "Ripristina come copia"}</button>
      </div>)}</div>
  </details>;
}

export function Today({ tasks, update, pages, compact, restorePage }: Props & { pages: any[]; compact?: boolean; restorePage?: (page: any) => void }) {
  const en = useLanguage().language === "en";
  const [day, setDay] = useState(() => localDay());
  useEffect(() => {
    const timer = setInterval(() => setDay(localDay()), 30000);
    return () => clearInterval(timer);
  }, []);
  const open = rankedTasks(tasks, day);
  const due = open.filter(t => t.deadline && t.deadline <= day);
  const urgent = open.filter(t => (!t.deadline || t.deadline > day) && (t.priority === "urgent" || t.priority === "high" || t.status === "in_progress"));
  const upcoming = open.filter(t => t.deadline && t.deadline > day && !urgent.includes(t))
    .sort((a,b) => a.deadline!.localeCompare(b.deadline!));
  const finished = tasks.filter(t => t.status === "done" && (t.deadline === day || (t.completedAt && localDay(new Date(t.completedAt)) === day)));
  const groups: [string, FeedTask[]][] = compact ? [["", [...due,...urgent,...upcoming].slice(0,3)]] : [
    [en ? "Due today and overdue" : "In scadenza e in ritardo", due],
    [en ? "Needs attention" : "In evidenza", urgent],
    [en ? "Upcoming" : "Prossime scadenze", upcoming.slice(0,8)],
    [en ? "To schedule" : "Da pianificare", open.filter(t => !t.deadline && !urgent.includes(t)).slice(0,5)],
    [en ? "Completed" : "Completate", finished],
  ];
  const patch = (id: string, change: Partial<FeedTask>) => update(prev =>
    prev.map(t => t.id === id ? { ...t, ...change, updatedAt: new Date().toISOString() } : t));
  const title = en ? "Today" : "Oggi";
  return <section className={"space-y-4 text-gray-900 dark:text-gray-100 mb-6 " + (compact ? "rounded-2xl border border-gray-200 dark:border-gray-800 p-4 bg-white dark:bg-gray-900" : "")}>
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <h1 className="font-bold text-2xl tracking-tight flex items-center gap-2"><Sun className="text-amber-500" size={23}/>{title}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{new Date(day + "T12:00:00").toLocaleDateString(en ? "en-US" : "it-IT", { weekday: "long", day: "numeric", month: "long" })} · {due.length} {en ? "due" : "da fare"} · {finished.length} {en ? "done" : "completate"}</p>
      </div>
      {compact ? <Link className={button} href="/dashboard?view=today">{en ? "Plan day" : "Pianifica la giornata"} <ArrowRight size={15}/></Link>
        : <div className="flex gap-2"><Link className={button} href="/dashboard?view=mytasks">{en ? "My tasks" : "I miei task"}</Link><Link href="/dashboard?view=calendar" className={button}><CalendarDays size={15}/>{en ? "Calendar" : "Calendario"}</Link></div>}
    </div>
    <QuickForm update={update}/>
    {!compact && <Plan tasks={open} pages={pages} update={update} day={day}/>}
    {!compact && !due.length && <p className="text-gray-500 dark:text-gray-400 text-sm">{en ? "Nothing else due today." : "Nessun’altra scadenza per oggi."}</p>}
    {groups.map(([name, list]) => list.length ? <div key={name}>
      {name && <h2 className="text-sm font-bold mb-2">{name} <span className="text-gray-500 ml-1">{list.length}</span></h2>}
      <div className="divide-y divide-gray-100 dark:divide-gray-800">
        {list.map(t => {
          const done = t.status === "done";
          return <div key={t.id} className="flex flex-wrap gap-2 items-center py-3">
            <button className="p-1 text-cyan-700 dark:text-cyan-400" onClick={() => patch(t.id, { status: done ? "todo" : "done", completedAt: done ? undefined : new Date().toISOString() })}
              aria-label={(done ? en ? "Reopen " : "Riapri " : en ? "Complete " : "Completa ") + t.title}>
              {done ? <Check size={19}/> : <Circle size={19}/>}
            </button>
            <div className="flex-1 min-w-28">
              <p className={"text-sm font-medium break-words " + (done ? "line-through opacity-60" : "")}>{t.title}</p>
              {t.project && <Link className="text-xs text-cyan-700 dark:text-cyan-300 hover:underline" href={"/dashboard?page=" + encodeURIComponent(t.project)}>{t.projectName || (en ? "Open page" : "Apri pagina")}</Link>}
            </div>
            {["urgent","high"].includes(t.priority) && <span className="rounded-full bg-orange-100 text-orange-800 px-2 py-1 text-xs">{t.priority === "urgent" ? en ? "Urgent" : "Urgente" : en ? "High" : "Alta"}</span>}
            {!done && <input type="date" aria-label={(en ? "Due " : "Scadenza ") + t.title}
              className={"rounded-lg p-1 text-xs bg-transparent dark:scheme-dark " + (t.deadline && t.deadline < day ? "text-red-600 dark:text-red-400" : "text-gray-600 dark:text-gray-400")}
              value={t.deadline || ""} onChange={e => patch(t.id, { deadline: e.target.value })}/>}
          </div>;
        })}
      </div>
    </div> : null)}
    {restorePage && <Recovery update={update} restorePage={restorePage}/>}
  </section>;
}
