import { validateProjectModel } from "../file-safety";
import { download } from "../store";
import { commandButton } from "./ui";
export interface EngineContext {
  host: HTMLElement;
  content: string;
  changed: () => void;
  notice: (message: string) => void;
}
export interface Engine {
  serialize: () => string;
  importFile: (file: File) => Promise<void>;
  exportFile: (name: string, format?: string) => Promise<void>;
  command?: (name: string) => void;
  shortcuts: string;
  dispose: () => void;
}
export type Mount = (ctx: EngineContext) => Promise<Engine>;
export function nameWith(name: string, ext: string) {
  return (
    name.replace(/\.(docx|xlsx|xmind|pdf|png|jpe?g|webp|psd|dasb|json)$/i, "") +
    "." +
    ext
  );
}
export function tools(
  host: HTMLElement,
  items: [string, string][],
  run: (cmd: string) => void,
) {
  const bar = document.createElement("div");
  bar.className = "engine-toolbar";
  for (const [cmd, title] of items) {
    const b = commandButton(cmd, title, run);
    bar.append(b);
  }
  host.append(bar);
  return bar;
}
export async function choose(accept: string) {
  return new Promise<File | undefined>((resolve) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = accept;
    i.onchange = () => resolve(i.files?.[0]);
    i.oncancel = () => resolve(undefined);
    i.click();
  });
}
export async function dataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
export function base64(bytes: Uint8Array) {
  let s = "";
  for (let n = 0; n < bytes.length; n += 32768)
    s += String.fromCharCode(...bytes.subarray(n, n + 32768));
  return btoa(s);
}
export function unbase64(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
export function project(content: string, name: string, kind: string) {
  download(
    JSON.stringify({ format: "dasb-project", version: 1, kind, content }),
    nameWith(name, "dasb"),
    "application/json",
  );
}
export async function readProject(file: File, kind: string) {
  const d = JSON.parse(await file.text());
  if (
    d.format !== "dasb-project" ||
    d.version !== 1 ||
    d.kind !== kind ||
    typeof d.content !== "string"
  )
    throw new Error("项目格式或工具类型不匹配");
  validateProjectModel(JSON.parse(d.content));
  return d.content as string;
}
export function editableTarget(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  return !!t.closest('input,textarea,[contenteditable="true"],.cm-editor');
}
