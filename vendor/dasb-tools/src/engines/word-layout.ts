import { Extension, Node, type Editor } from "@tiptap/core";
export const paperSizes = {
  A4: [210, 297],
  Letter: [215.9, 279.4],
  A3: [297, 420],
} as const;
export type PageLayout = {
  paper: keyof typeof paperSizes;
  landscape: boolean;
  margin: number;
  header: string;
  footer: string;
  pageNumbers: boolean;
};
export const defaultLayout: PageLayout = {
  paper: "A4",
  landscape: false,
  margin: 25.4,
  header: "",
  footer: "",
  pageNumbers: false,
};
export function normalizeLayout(raw: Partial<PageLayout> = {}): PageLayout {
  return {
    paper: raw.paper && raw.paper in paperSizes ? raw.paper : "A4",
    landscape: raw.landscape === true,
    margin: Number.isFinite(raw.margin)
      ? Math.max(5, Math.min(70, Number(raw.margin)))
      : 25.4,
    header: String(raw.header || "").slice(0, 500),
    footer: String(raw.footer || "").slice(0, 500),
    pageNumbers: raw.pageNumbers === true,
  };
}
export function pageDimensions(layout: PageLayout) {
  const [w, h] = paperSizes[layout.paper];
  return layout.landscape ? [h, w] : [w, h];
}
const attrs = {
  lineHeight: ["line-height", "1.8"],
  spaceBefore: ["margin-top", "0"],
  spaceAfter: ["margin-bottom", "8pt"],
  firstIndent: ["text-indent", "0"],
  leftIndent: ["margin-left", "0"],
};
export const WordLayout = Extension.create({
  name: "wordLayout",
  addGlobalAttributes() {
    return [
      {
        types: ["doc"],
        attributes: { pageLayout: { default: defaultLayout, rendered: false } },
      },
      {
        types: ["paragraph", "heading"],
        attributes: Object.fromEntries(
          Object.entries(attrs).map(([key, [css, value]]) => [
            key,
            {
              default: value,
              parseHTML: (e: HTMLElement) =>
                e.style.getPropertyValue(css) || value,
              renderHTML: (a: any) => ({ style: `${css}:${a[key]}` }),
            },
          ]),
        ),
      },
      {
        types: ["textStyle"],
        attributes: {
          baseline: {
            default: null,
            parseHTML: (e: HTMLElement) => e.style.verticalAlign || null,
            renderHTML: (a: any) =>
              a.baseline
                ? { style: `vertical-align:${a.baseline};font-size:0.75em` }
                : {},
          },
        },
      },
    ];
  },
});
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: () => [
    "div",
    {
      "data-page-break": "",
      class: "word-page-break",
      style: "break-after:page",
    },
    "分页符",
  ],
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () =>
        this.editor.commands.insertContent([
          { type: this.name },
          { type: "paragraph" },
        ]),
    };
  },
});
export function paragraphStyle(editor: Editor, key: string, value: string) {
  const chain = editor.chain().focus();
  chain
    .updateAttributes("paragraph", { [key]: value })
    .updateAttributes("heading", { [key]: value })
    .run();
}
export function findText(editor: Editor, query: string) {
  const ranges: { from: number; to: number }[] = [];
  if (!query) return ranges;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    let text = "";
    const positions: number[] = [];
    node.descendants((child, offset) => {
      if (child.isText) {
        for (let i = 0; i < (child.text?.length || 0); i++)
          positions.push(pos + 1 + offset + i);
        text += child.text;
      } else if (child.isLeaf) {
        text += "\ufffc";
        positions.push(pos + 1 + offset);
      }
    });
    let at = text.indexOf(query);
    while (at >= 0) {
      ranges.push({
        from: positions[at],
        to: positions[at + query.length - 1] + 1,
      });
      at = text.indexOf(query, at + query.length);
    }
    return false;
  });
  return ranges;
}
