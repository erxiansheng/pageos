import "./dialogs.css";
import {
  createElement,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Type,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Table2,
  Image,
  Link,
  Unlink,
  Trash2,
  Copy,
  Plus,
  Minus,
  ZoomIn,
  ZoomOut,
  Maximize,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Move,
  Paintbrush,
  Eraser,
  Square,
  Circle,
  Layers,
  Group,
  Ungroup,
  Crop,
  FlipHorizontal,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Search,
  Printer,
  PanelLeft,
  FilePlus2,
  Scissors,
  Highlighter,
  IndentIncrease,
  IndentDecrease,
  FileText,
  Settings2,
  Palette,
  ArrowUp,
  ArrowDown,
  Check,
  X,
  CircleHelp,
  Superscript,
  Subscript,
  Hand,
  Pipette,
  Scan,
  Network,
  SquareDashed,
  Lasso,
  WandSparkles,
  StickyNote,
  ArrowUpToLine,
  ArrowDownToLine,
} from "lucide";
const glyphs: Record<string, any> = {
  undo: Undo2,
  BACK: Undo2,
  redo: Redo2,
  FORWARD: Redo2,
  bold: Bold,
  italic: Italic,
  underline: Underline,
  strike: Strikethrough,
  text: Type,
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  paragraph: FileText,
  bullet: List,
  ordered: ListOrdered,
  quote: Quote,
  left: AlignLeft,
  center: AlignCenter,
  right: AlignRight,
  justify: AlignJustify,
  table: Table2,
  image: Image,
  "open-image": Image,
  link: Link,
  unlink: Unlink,
  delete: Trash2,
  deleteTable: Trash2,
  duplicate: Copy,
  "add-page": FilePlus2,
  addRow: Plus,
  addColumn: Plus,
  "zoom-in": ZoomIn,
  "zoom-out": ZoomOut,
  fit: Maximize,
  rotate: RotateCw,
  prev: ChevronLeft,
  next: ChevronRight,
  "move-prev": ChevronLeft,
  "move-next": ChevronRight,
  select: Move,
  brush: Paintbrush,
  eraser: Eraser,
  rect: Square,
  circle: Circle,
  group: Group,
  ungroup: Ungroup,
  crop: Crop,
  flip: FlipHorizontal,
  eye: Eye,
  hidden: EyeOff,
  lock: Lock,
  unlock: LockOpen,
  search: Search,
  print: Printer,
  outline: PanelLeft,
  pageBreak: FilePlus2,
  cut: Scissors,
  highlight: Highlighter,
  indent: IndentIncrease,
  outdent: IndentDecrease,
  resize: Maximize,
  grayscale: Palette,
  invert: Palette,
  "clear-filter": X,
  clear: Eraser,
  front: ArrowUp,
  back: ArrowDown,
  merge: Layers,
  split: Scissors,
  form: FileText,
  apply: Check,
  settings: Settings2,
  help: CircleHelp,
};
export function icon(name: string) {
  Object.assign(glyphs, {
    superscript: Superscript,
    subscript: Subscript,
    hand: Hand,
    eyedropper: Pipette,
    zoom: ZoomIn,
    ellipse: Circle,
    line: Minus,
    "mask-rect": SquareDashed,
    "mask-circle": Circle,
    "mask-invert": FlipHorizontal,
    "mask-remove": X,
    "selection-rect": SquareDashed,
    "selection-ellipse": Circle,
    "selection-lasso": Lasso,
    "selection-wand": WandSparkles,
    "selection-invert": FlipHorizontal,
    "selection-feather": Paintbrush,
    "selection-expand": Plus,
    "selection-contract": Minus,
    "pixel-deselect": X,
    "pixel-mask-selection": SquareDashed,
    "pixel-mask-paint": Paintbrush,
    "pixel-mask-invert": FlipHorizontal,
    "pixel-mask-remove": Trash2,
    "pixel-mask-toggle": Eye,
    "pixel-mask-apply": Check,
    "original-text": Type,
    top: ArrowUpToLine,
    bottom: ArrowDownToLine,
    "merge-layers": Layers,
    flatten: Layers,
    actual: Scan,
    INSERT_CHILD_NODE: Network,
    INSERT_NODE: Plus,
    INSERT_PARENT_NODE: Network,
    REMOVE_NODE: Trash2,
    ADD_GENERALIZATION: Group,
    ADD_OUTER_FRAME: SquareDashed,
    relation: Link,
    EXPAND_ALL: Maximize,
    UNEXPAND_ALL: Minus,
    note: StickyNote,
    layout: Network,
  });
  const svg = createElement(glyphs[name] || Plus, {
    width: 17,
    height: 17,
    "aria-hidden": "true",
    "stroke-width": 1.65,
  });
  svg.classList.add("engine-icon");
  return svg;
}
export function commandButton(
  cmd: string,
  label: string,
  run: (cmd: string) => void,
  compact = false,
) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.command = cmd;
  b.title = label;
  b.setAttribute("aria-label", label);
  b.append(icon(cmd));
  if (!compact)
    b.append(
      Object.assign(document.createElement("span"), { textContent: label }),
    );
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = () => run(cmd);
  return b;
}
export type RibbonTab = {
  label: string;
  groups: { label: string; items: [string, string][] }[];
};
export function ribbon(
  host: HTMLElement,
  tabs: RibbonTab[],
  run: (cmd: string) => void,
) {
  const root = document.createElement("div");
  root.className = "editor-ribbon";
  const nav = document.createElement("div");
  nav.className = "ribbon-tabs";
  nav.setAttribute("role", "tablist");
  const body = document.createElement("div");
  body.className = "ribbon-body engine-toolbar";
  const panels: HTMLElement[] = [];
  tabs.forEach((tab, i) => {
    const button = document.createElement("button");
    button.textContent = tab.label;
    button.setAttribute("role", "tab");
    button.id = `ribbon-tab-${i}`;
    const panel = document.createElement("div");
    panel.className = "ribbon-panel";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    panel.id = `ribbon-panel-${i}`;
    button.setAttribute("aria-controls", panel.id);
    tab.groups.forEach((group) => {
      const section = document.createElement("div");
      section.className = "ribbon-group";
      const items = document.createElement("div");
      items.className = "ribbon-items";
      group.items.forEach(([id, text]) =>
        items.append(
          commandButton(
            id,
            text,
            run,
            [
              "undo",
              "redo",
              "bold",
              "italic",
              "underline",
              "strike",
              "superscript",
              "subscript",
              "bullet",
              "ordered",
              "quote",
              "left",
              "center",
              "right",
              "justify",
              "indent",
              "outdent",
            ].includes(id),
          ),
        ),
      );
      section.append(
        items,
        Object.assign(document.createElement("small"), {
          textContent: group.label,
        }),
      );
      panel.append(section);
    });
    button.onclick = () => select(i);
    nav.append(button);
    panels.push(panel);
    body.append(panel);
  });
  const select = (index: number) => {
    [...nav.children].forEach((b, i) => {
      b.setAttribute("aria-selected", String(i === index));
      (b as HTMLButtonElement).tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((p, i) => (p.hidden = i !== index));
  };
  nav.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const active = [...nav.children].findIndex(
      (b) => b.getAttribute("aria-selected") === "true",
    );
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? tabs.length - 1
          : (active + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) %
            tabs.length;
    select(next);
    (nav.children[next] as HTMLElement).focus();
  };
  root.append(body);
  const header = host.closest(".workspace")?.querySelector(":scope > header");
  if (header) header.insertBefore(nav, header.querySelector("#notice"));
  else root.prepend(nav);
  host.append(root);
  select(0);
  return { root, panels, select };
}
export function field(
  label: string,
  control: HTMLInputElement | HTMLSelectElement,
) {
  if (!control.hasAttribute("aria-label"))
    control.setAttribute("aria-label", label);
  const wrap = document.createElement("label");
  wrap.append(document.createTextNode(label), control);
  return wrap;
}
export function dropdown(
  label: string,
  options: [string, string][],
  change: (value: string) => void,
) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  options.forEach(([value, text]) => select.add(new Option(text, value)));
  select.onchange = () => change(select.value);
  return select;
}
export type DialogField = {
  key: string;
  label: string;
  value: string;
  type?: "text" | "number" | "checkbox" | "select";
  options?: string[];
};
export function formDialog(
  host: HTMLElement,
  title: string,
  fields: DialogField[],
  description?: string,
): Promise<Record<string, string> | undefined> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "editor-dialog";
    const form = document.createElement("form");
    form.append(
      Object.assign(document.createElement("h2"), { textContent: title }),
    );
    if (description)
      form.append(
        Object.assign(document.createElement("p"), {
          className: "dialog-description",
          textContent: description,
        }),
      );
    const controls = new Map<string, HTMLInputElement | HTMLSelectElement>();
    for (const item of fields) {
      let control: HTMLInputElement | HTMLSelectElement;
      if (item.type === "select") {
        control = document.createElement("select");
        for (const option of item.options || [])
          control.add(new Option(option, option));
        control.value = item.value;
      } else {
        control = document.createElement("input");
        control.type = item.type || "text";
        control.value = item.value;
        if (item.type === "checkbox") control.checked = item.value === "true";
        if (item.type === "number") control.step = "any";
      }
      controls.set(item.key, control);
      form.append(field(item.label, control));
    }
    const actions = document.createElement("div");
    actions.className = "editor-dialog-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "取消";
    cancel.onclick = () => dialog.close();
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "应用";
    actions.append(cancel, submit);
    form.append(actions);
    dialog.append(form);
    host.append(dialog);
    let result: Record<string, string> | undefined;
    form.onsubmit = (e) => {
      e.preventDefault();
      result = Object.fromEntries(
        [...controls].map(([key, input]) => [
          key,
          input instanceof HTMLInputElement && input.type === "checkbox"
            ? String(input.checked)
            : input.value,
        ]),
      );
      dialog.close();
    };
    dialog.onclose = () => {
      resolve(result);
      dialog.remove();
    };
    dialog.showModal();
  });
}
