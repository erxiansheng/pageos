import { createJSONEditor, Mode, isTextContent, type Content } from "vanilla-jsoneditor";
import { parse, stringify } from "lossless-json";
import { createElement, Braces, Minimize2, Copy, Settings2, Check, FileCode2 } from "lucide";
import { download } from "../store";
import type { Mount } from "./shared";

export const mount: Mount = async ({ host, content, changed, notice }) => {
  host.classList.add("full-json");
  host.innerHTML = `<div class="json-commandbar"><div class="json-brand"><span class="json-symbol">{ }</span><div><strong>JSON 工作台</strong><small>格式化 · 校验 · 结构预览</small></div></div><div class="json-commands"></div></div><div class="json-columns"><section class="json-pane json-source"><header><span>JSON 源码</span><small>可直接粘贴或拖入文件</small></header><div class="json-mount" aria-label="JSON 源码编辑器"></div></section><section class="json-pane json-structure"><header><span>结构预览</span><div class="json-view-tabs" role="group" aria-label="预览模式"><button data-mode="tree" aria-pressed="true">树视图</button><button data-mode="table" aria-pressed="false">表格</button></div></header><div class="json-mount" aria-label="JSON 结构编辑器"></div></section></div><footer class="json-statusbar"><span class="json-valid" role="status" aria-live="polite"></span><span class="json-metrics"></span></footer>`;
  let text = content || "{}", syncing = false, advanced = false;
  const sourceTarget = host.querySelector<HTMLElement>('.json-source .json-mount')!;
  const treeTarget = host.querySelector<HTMLElement>('.json-structure .json-mount')!;
  const status = host.querySelector<HTMLElement>('.json-valid')!;
  const metrics = host.querySelector<HTMLElement>('.json-metrics')!;
  const toText = (value: Content) => isTextContent(value) ? value.text : stringify(value.json, undefined, 2) || "null";
  const parser = { parse, stringify: (value: unknown, replacer?: any, space?: string | number) => stringify(value, replacer, space) || "null" };
  const validate = () => {
    metrics.textContent = `${text.length.toLocaleString()} 字符 · ${text.split('\n').length.toLocaleString()} 行`;
    try {
      const value = parse(text);
      const summary = Array.isArray(value) ? `数组 · ${value.length} 项` : value !== null && typeof value === 'object' ? `对象 · ${Object.keys(value).length} 个属性` : '基础值';
      status.classList.remove('invalid');status.replaceChildren(createElement(Check),document.createTextNode('JSON 有效'));
      status.title = summary;host.querySelector('.json-structure')!.removeAttribute('data-stale');
      return true;
    } catch (error) {
      status.classList.add('invalid');status.textContent = '格式有误 · 结构预览暂未更新';status.title = (error as Error).message;
      host.querySelector('.json-structure')!.setAttribute('data-stale','true');return false;
    }
  };
  const initialValid = validate();
  const source = createJSONEditor({ target: sourceTarget, props: {
    content: { text }, mode: Mode.text, parser, mainMenuBar: false, navigationBar: false,
    onChange: (next: Content) => {
      const nextText = toText(next);if(syncing || nextText === text)return;
      text = nextText;syncing = true;
      try { if(validate())preview.update({text}); } finally { syncing = false; }
      changed();
    }, onError: (error:Error) => notice(error.message),
  } });
  const preview = createJSONEditor({ target: treeTarget, props: {
    content: { text: initialValid ? text : '{}' }, mode: Mode.tree, parser, mainMenuBar: false,
    onChange: (next: Content) => {
      if(syncing)return;const nextText=toText(next);if(nextText===text)return;
      text=nextText;syncing=true;
      try { source.update({text});validate(); } finally { syncing=false; }
      changed();
    }, onError: (error:Error) => notice(error.message),
  } });
  const setText = (value:string) => {
    text=value;syncing=true;
    try { source.update({text});if(validate())preview.update({text}); } finally { syncing=false; }
    changed();
  };
  const run = async (command:string) => {
    try {
      if(command==='format'||command==='compact')setText(stringify(parse(text),undefined,command==='format'?2:undefined)||'null');
      else if(command==='copy'){await navigator.clipboard.writeText(text);notice('JSON 已复制');}
      else if(command==='advanced'){
        advanced=!advanced;source.updateProps({mainMenuBar:advanced});preview.updateProps({mainMenuBar:advanced});
        host.querySelector('[data-json-action="advanced"]')?.setAttribute('aria-pressed',String(advanced));
      }
    }catch(error){notice((error as Error).message);}
  };
  for(const [id,label,icon] of [['format','格式化',Braces],['compact','压缩',Minimize2],['copy','复制',Copy],['advanced','更多工具',Settings2]] as const){
    const button=document.createElement('button');button.type='button';button.dataset.jsonAction=id;
    button.append(createElement(icon),document.createTextNode(label));
    if(id==='format')button.className='json-primary';
    if(id==='advanced')button.setAttribute('aria-pressed','false');
    button.onclick=()=>void run(id);host.querySelector('.json-commands')!.append(button);
  }
  host.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button=>button.onclick=()=>{
    preview.updateProps({mode:button.dataset.mode==='tree'?Mode.tree:Mode.table});
    host.querySelectorAll('[data-mode]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  });
  host.querySelector('.json-source header > span')!.prepend(createElement(FileCode2));
  const shortcut=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.shiftKey&&event.key.toLowerCase()==='f'){event.preventDefault();void run('format');}};
  host.addEventListener('keydown',shortcut);
  return {
    serialize: () => toText(source.get()),
    importFile: async file => setText(await file.text()),
    exportFile: async name => download(toText(source.get()), /\.json$/i.test(name) ? name : name + '.json', 'application/json'),
    command: name => { void run(name); },
    shortcuts: 'Ctrl/Cmd+Shift+F 格式化 · Ctrl/Cmd+F 搜索 · Ctrl/Cmd+H 替换 · Ctrl/Cmd+Z 撤销 · Ctrl/Cmd+Shift+Z 重做 · Ctrl/Cmd+S 保存。更多工具中提供原生排序、查询、转换和修复功能。',
    dispose: () => { host.removeEventListener('keydown',shortcut);void source.destroy();void preview.destroy(); },
  };
};
