/**
 * Verifica il flusso di creazione pagine: conversioni template→blocchi,
 * template personalizzati legacy e migrazione delle note strutturate.
 * Eseguito da `npm run verify:pages`.
 */
import {
  baseTypeToBlocks,
  toEditablePageTemplate,
  toEditableQuickTemplate,
  toEditableBlocks,
} from "../src/lib/templateToBlocks";
import { migrateOldData } from "../src/components/NotesView";
import { loadAllTemplates } from "../src/lib/templates";

let fails = 0;
const check = (label: string, cond: boolean, extra?: unknown) => {
  if (!cond) {
    fails++;
    console.log("FAIL:", label, extra ?? "");
  } else {
    console.log("ok  :", label);
  }
};
const types = (blocks: any[]) => (blocks || []).map((b) => b.type);

const task = { id: "t1", title: "Fare", status: "todo", priority: "Alta" };
const goal = {
  id: "g1",
  title: "Obiettivo",
  level: 0,
  completed: false,
  subGoals: [{ id: "g2", title: "Sotto", level: 1, completed: false, subGoals: [] }],
};
const schedule = { tasks: [], dailyMeta: {} };

/* ── Tipi base ── */
const baseTasks = baseTypeToBlocks("tasks");
check(
  "base tasks: tasks-embed + riga finale",
  types(baseTasks).join(",") === "tasks-embed,text" &&
    baseTasks[baseTasks.length - 1].content === "",
  types(baseTasks),
);
check(
  "base goals: goals-embed + riga finale",
  types(baseTypeToBlocks("goals")).join(",") === "goals-embed,text",
);
check(
  "base calendar: planner-embed + riga finale",
  types(baseTypeToBlocks("calendar")).join(",") === "planner-embed,text",
);

/* ── toEditableBlocks: tasks / goals / calendar / note markdown / blocchi ── */
const tb = toEditableBlocks("tasks", [task], "Progetto");
check(
  "tasks → h1,text,tasks-embed,text",
  types(tb.blocks).join(",") === "h1,text,tasks-embed,text",
  types(tb.blocks),
);
check(
  "tasks embed contiene la voce normalizzata",
  tb.blocks[2].items.length === 1 && tb.blocks[2].items[0].title === "Fare",
);

const gb = toEditableBlocks("goals", [goal], "Obiettivi");
check(
  "goals → h1,text,goals-embed,text",
  types(gb.blocks).join(",") === "h1,text,goals-embed,text",
  types(gb.blocks),
);
check(
  "goals embed contiene il sotto-obiettivo",
  gb.blocks[2].goals[0].subGoals[0].title === "Sotto",
);

const cb = toEditableBlocks("calendar", schedule, "Settimana");
check(
  "calendar → h1,text,planner-embed,text",
  types(cb.blocks).join(",") === "h1,text,planner-embed,text",
  types(cb.blocks),
);
check(
  "planner embed schedule valido",
  Array.isArray(cb.blocks[2].schedule.tasks) && !!cb.blocks[2].schedule.dailyMeta,
);

const markdown = "# Titolo\n\n## Agenda\n- Punto uno\n- [ ] Task 1\n1. Primo\n---\nTesto semplice";
const nb = toEditableBlocks(
  "notes",
  { text: markdown, tags: ["lavoro"] },
  "Riunione",
);
check(
  "markdown → h1,h2,bullet,checkbox,numbered,divider,text,text(finale vuota)",
  types(nb.blocks).join(",") === "h1,h2,bullet,checkbox,numbered,divider,text,text",
  types(nb.blocks),
);
check(
  "markdown: testi e stato checkbox corretti",
  nb.blocks[0].content === "Titolo" &&
    nb.blocks[3].content === "Task 1" &&
    nb.blocks[3].checked === false &&
    nb.blocks[4].type === "numbered" &&
    nb.tags.join(",") === "lavoro",
  nb.blocks,
);

const sourceBlocks = {
  blocks: [
    { id: "x1", type: "h1", content: "Titolo" },
    { id: "x2", type: "text", content: "Testo" },
    { id: "x3", type: "text", content: "" },
  ],
  tags: ["t"],
};
const eb = toEditableBlocks("empty", sourceBlocks, "Pagina");
check(
  "blocchi già presenti: clonati e id rigenerati",
  eb.blocks.length === 3 &&
    eb.blocks.every((b: any) => b.id !== "x1" && b.id !== "x2" && b.id !== "x3") &&
    sourceBlocks.blocks[0].id === "x1",
);
check("blocchi già presenti: tags preservati", eb.tags.join(",") === "t");

/* ── toEditablePageTemplate / toEditableQuickTemplate ── */
for (const [type, data] of [
  ["tasks", [task]],
  ["goals", [goal]],
  ["calendar", schedule],
  ["notes", { text: "# Ciao\n- uno", tags: [] }],
  ["braindump", [{ id: "i1", title: "Idea", content: "Idea" }]],
] as const) {
  const tpl = toEditablePageTemplate({ type, data, title: "Tpl" } as any);
  check(
    `toEditablePageTemplate(${type}) → empty con blocchi`,
    tpl.type === "empty" && Array.isArray((tpl.data as any).blocks) &&
      (tpl.data as any).blocks.length >= 1,
    { type: tpl.type, data: tpl.data },
  );
}
const alreadyEmpty = {
  type: "empty",
  data: { blocks: [{ id: "a", type: "text", content: "ciao" }], tags: [] },
  title: "E",
};
const emptyTpl = toEditablePageTemplate(alreadyEmpty as any);
check(
  "toEditablePageTemplate(empty) resta invariato",
  emptyTpl.type === "empty" &&
    (emptyTpl.data as any).blocks[0].content === "ciao",
);
const quick = toEditableQuickTemplate({
  type: "tasks",
  initialData: [task],
  label: "Quick",
} as any);
check(
  "toEditableQuickTemplate → empty + sourceType + blocchi",
  quick.type === "empty" &&
    (quick as any).sourceType === "tasks" &&
    types((quick.initialData as any).blocks).join(",") ===
      "h1,text,tasks-embed,text",
);

/* ── migrateOldData: note legacy markdown → blocchi h1/h2/h3 ── */
const migrated = migrateOldData({
  text: "# Titolo\n## Sezione\n- Punto\n1. Primo\n- [x] Fatto\n---\nParagrafo",
  tags: ["a"],
});
check(
  "migrateOldData markdown → h1,h2,bullet,numbered,checkbox,divider,text",
  types(migrated.blocks).join(",") === "h1,h2,bullet,numbered,checkbox,divider,text",
  types(migrated.blocks),
);
check(
  "migrateOldData: nessun blocco 'heading' non valido",
  !migrated.blocks.some((b: any) => b.type === "heading"),
);
check(
  "migrateOldData: checkbox flaggata e tags preservati",
  migrated.blocks[4].checked === true && migrated.tags.join(",") === "a",
);
const legacyHeading = migrateOldData({
  blocks: [
    { id: "1", type: "heading", level: 2, content: "Vecchio" },
    { id: "2", type: "text", content: "ok" },
  ],
  tags: [],
});
check(
  "migrateOldData normalizza blocchi 'heading' legacy in h2",
  legacyHeading.blocks[0].type === "h2" &&
    !legacyHeading.blocks.some((b: any) => b.type === "heading"),
  types(legacyHeading.blocks),
);
const migratedArray = migrateOldData({ blocks: [] });
check(
  "migrateOldData con blocks vuoto garantisce una riga di testo",
  types(migratedArray.blocks).join(",") === "text",
);

/* ── loadAllTemplates: template personalizzati legacy normalizzati ── */
const legacyCustoms = [
  {
    id: "legacy-goals",
    title: "Legacy Goals",
    category: "Personale",
    description: "x",
    icon: "target",
    iconColor: "text-pink-500",
    type: "notes",
    isCustom: true,
    data: [goal],
  },
  {
    id: "legacy-notes",
    title: "Legacy Note",
    category: "Lavoro",
    description: "x",
    icon: "file-text",
    iconColor: "text-purple-500",
    type: "notes",
    isCustom: true,
    data: { text: "# Ciao\n- uno", tags: [] },
  },
];
(globalThis as any).window = {};
(globalThis as any).localStorage = {
  getItem: (k: string) =>
    k === "taskly_custom_templates_v1" ? JSON.stringify(legacyCustoms) : null,
};
const all = loadAllTemplates();
const legacyGoals = all.find((t) => t.id === "legacy-goals");
const legacyNotes = all.find((t) => t.id === "legacy-notes");
check(
  "loadAllTemplates: template legacy goals → empty con goals-embed",
  !!legacyGoals &&
    legacyGoals.type === "empty" &&
    types((legacyGoals.data as any).blocks).includes("goals-embed"),
  legacyGoals,
);
check(
  "loadAllTemplates: template notes con text resta notes",
  !!legacyNotes &&
    legacyNotes.type === "notes" &&
    typeof (legacyNotes.data as any).text === "string",
  legacyNotes,
);

console.log(fails === 0 ? "\nPAGE CREATION OK" : `\n${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
