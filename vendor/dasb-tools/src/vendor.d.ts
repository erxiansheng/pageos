declare module "simple-mind-map/src/plugins/*" {
  const plugin: any;
  export default plugin;
}
declare module "simple-mind-map/src/parse/*" {
  const parser: any;
  export default parser;
}
declare module "x-data-spreadsheet/src/locale/zh-cn" {
  const locale: any;
  export default locale;
}

declare module "markdown-it-task-lists" {
  import type MarkdownIt from "markdown-it";
  const plugin: (md: MarkdownIt, options?: any) => void;
  export default plugin;
}
