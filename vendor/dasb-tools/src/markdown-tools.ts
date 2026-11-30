import { EditorView, keymap, type KeyBinding } from "@codemirror/view";
import { Prec } from "@codemirror/state";
import { insertNewlineContinueMarkup, markdownLanguage } from "@codemirror/lang-markdown";

export function wrapSelection(
  view: EditorView,
  before: string,
  after = before,
  placeholder = "文字",
) {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to) || placeholder;
  view.dispatch({
    changes: { from, to, insert: before + selected + after },
    selection: {
      anchor: from + before.length,
      head: from + before.length + selected.length,
    },
    userEvent: "input",
  });
  view.focus();
  return true;
}
export function prefixLines(view: EditorView, prefix: string) {
  const { from, to } = view.state.selection.main;
  const first = view.state.doc.lineAt(from),
    last = view.state.doc.lineAt(to > from ? to - 1 : to);
  const changes = [];
  for (let n = first.number; n <= last.number; n++) {
    const line = view.state.doc.line(n);
    changes.push({ from: line.from, to: line.from, insert: prefix });
  }
  view.dispatch({ changes, userEvent: "input" });
  view.focus();
  return true;
}
export function heading(view: EditorView, level: number) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const old = /^#{1,6}\s*/.exec(line.text)?.[0] || "";
  view.dispatch({
    changes: {
      from: line.from,
      to: line.from + old.length,
      insert: "#".repeat(level) + " ",
    },
    userEvent: "input",
  });
  view.focus();
  return true;
}
export function smartEnter(view: Pick<EditorView, 'state' | 'dispatch'> & { composing?: boolean }) {
  if (view.composing) return false;
  const selection = view.state.selection.main;
  if (!selection.empty) return false;
  const line = view.state.doc.lineAt(selection.head);
  const match = /^(#{1,6})([^#\s].*)$/.exec(line.text);
  // Normalize a heading typed without its separating space, then start a paragraph.
  if (match && selection.head === line.to) {
    let node = markdownLanguage.parser.parse(view.state.doc.toString()).resolveInner(selection.head, -1);
    for (let current: typeof node | null = node; current; current = current.parent)
      if (current.name === 'FencedCode' || current.name === 'CodeBlock') return false;
    const insert = match[1] + " " + match[2] + "\n";
    view.dispatch({
      changes: { from: line.from, to: line.to, insert },
      selection: { anchor: line.from + insert.length },
      userEvent: "input",
    });
    return true;
  }
  return insertNewlineContinueMarkup(view);
}
export function markdownBindings() {
  const bindings: KeyBinding[] = [
    { key: "Enter", run: smartEnter },
    { key: "Mod-b", run: (v) => wrapSelection(v, "**") },
    { key: "Mod-i", run: (v) => wrapSelection(v, "*") },
    {
      key: "Mod-k",
      run: (v) => wrapSelection(v, "[", "](https://example.com)", "链接文字"),
    },
    { key: "Mod-Shift-x", run: (v) => wrapSelection(v, "~~") },
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      key: `Mod-Alt-${n}`,
      run: (v: EditorView) => heading(v, n),
    })),
  ];
  return Prec.highest(keymap.of(bindings));
}
export function editMarkdown(view: EditorView, command: string) {
  switch (command) {
    case "bold":
      return wrapSelection(view, "**");
    case "italic":
      return wrapSelection(view, "*");
    case "strike":
      return wrapSelection(view, "~~");
    case "code":
      return wrapSelection(view, "`");
    case "block":
      return wrapSelection(view, "```\n", "\n```", "代码");
    case "link":
      return wrapSelection(view, "[", "](https://example.com)", "链接文字");
    case "quote":
      return prefixLines(view, "> ");
    case "bullet":
      return prefixLines(view, "- ");
    case "ordered":
      return prefixLines(view, "1. ");
    case "task":
      return prefixLines(view, "- [ ] ");
    case "table":
      return wrapSelection(
        view,
        "\n| 标题 | 内容 |\n| --- | --- |\n| ",
        " |  |\n",
        "单元格",
      );
    case "rule":
      return wrapSelection(view, "\n---\n", "", "");
    default:
      if (command.startsWith("h"))
        return heading(view, Number(command.slice(1)));
      return false;
  }
}
