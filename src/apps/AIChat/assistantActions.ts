import { appRegistry } from '@/apps/registry';
import { fsApi } from '@/api/fs.api';
import { fsBus } from '@/lib/fsBus';
import { codeLanguage } from '@/lib/codeFiles';
import type { useOpenApp } from '@/hooks/useOpenApp';
import { useWindowStore } from '@/store/window.store';

type AppAction = { type: 'open' | 'focus' | 'minimize' | 'maximize' | 'close'; app: string };
type CodeAction = { type: 'code'; name: string; code: string; run: boolean };
export type AssistantAction = AppAction | CodeAction;

const appActions = new Set(['open', 'focus', 'minimize', 'maximize', 'close']);

export function explicitAppAction(text: string): AppAction | undefined {
  const match = /^(?:请(?:帮我)?)?(打开|切换到|最小化|最大化|关闭)\s*(.+?)[。！!]?$/u.exec(text);
  if (!match) return;
  const types = { 打开: 'open', 切换到: 'focus', 最小化: 'minimize', 最大化: 'maximize', 关闭: 'close' } as const;
  const name = match[2].trim().toLowerCase();
  const aliases: Record<string, string> = { ps: 'dasb-image', photoshop: 'dasb-image', 'vs code': 'vscode', cs: 'cs16' };
  const app = Object.hasOwn(aliases, name) ? aliases[name] : Object.values(appRegistry).find(app => app.id === name || app.name.toLowerCase() === name)?.id;
  if (app) return { type: types[match[1] as keyof typeof types], app };
}

export function codeRequest(text: string): Omit<CodeAction, 'code'> | undefined {
  const name = text.match(/\b([\w-]+\.(?:py|js))\b/i)?.[1];
  if (!/(?:写|生成|编写|新建|创建|write|generate|create)/i.test(text) ||
    !/(?:代码|脚本|程序|文件|python|javascript|code|script)/i.test(text)) return;
  const python = name ? name.toLowerCase().endsWith('.py') : /(?:python|\.py\b)/i.test(text);
  if (!name && !python && !/(?:javascript|\bjs\b)/i.test(text)) return;
  return { type: 'code', name: name ?? (python ? 'assistant.py' : 'assistant.js'), run: /(?:运行|执行|\brun\b|\bexecute\b)/i.test(text) && !/(?:不要|无需|不用|不必|不需要)\s*(?:自动)?(?:运行|执行)/.test(text) };
}

export function readGeneratedCode(answer: string): string | undefined {
  try {
    const data: unknown = JSON.parse(answer);
    if (data && typeof data === 'object' && 'code' in data && typeof data.code === 'string') return data.code.trim();
  } catch { /* Some remote providers use code fences. */ }
  return answer.match(/`{3}(?:python|py|javascript|js)?\s*\n([\s\S]+?)`{3}/i)?.[1].trim();
}

export function assistantPrompt() {
  const apps = Object.values(appRegistry).map(app => `${app.id}=${app.name}`).join('，');
  return `你是 PageOS 助手，默认用中文。普通问答直接回复。用户要求操作系统时，回复简短说明并在末尾添加一个 pageos 代码块，内容是 JSON 数组。最多六项。只有下列操作可用：
{"type":"open","app":"settings"}（打开已注册应用；type 还可以是 focus、minimize、maximize、close）
{"type":"code","name":"example.py","code":"print(1)","run":true}（新建 Python 或 JavaScript 文件并在代码工作台打开；run 表示用户要求运行）
格式示例：
\`\`\`pageos
[{"type":"open","app":"dasb-image"}]
\`\`\`
用户确认后才会执行。不要声称已经执行。应用列表：${apps}`;
}

export function readActions(answer: string): { text: string; actions: AssistantAction[] } {
  const match = /\x60{3}pageos\s*([\s\S]*?)\x60{3}/i.exec(answer);
  if (!match) return { text: answer, actions: [] };
  try {
    const raw: unknown = JSON.parse(match[1]);
    if (!Array.isArray(raw) || raw.length > 6) throw new Error();
    const actions = raw.map((action): AssistantAction => {
      if (!action || typeof action !== 'object') throw new Error();
      if (appActions.has(action.type) && typeof action.app === 'string' && Object.hasOwn(appRegistry, action.app)) {
        return { type: action.type, app: action.app };
      }
      if (action.type === 'code' && typeof action.name === 'string' && /^[^/\\\p{Cc}]{1,100}\.(?:py|js)$/iu.test(action.name) &&
        typeof action.code === 'string' && action.code.trim() && action.code.length <= 24_000 && typeof action.run === 'boolean') {
        return { type: 'code', name: action.name, code: action.code, run: action.run };
      }
      throw new Error();
    });
    return { text: answer.replace(match[0], '').trim(), actions };
  } catch {
    return { text: answer, actions: [] };
  }
}

const actionLabels = { open: '打开', focus: '切换到', minimize: '最小化', maximize: '最大化', close: '关闭' };

export function describeAction(action: AssistantAction) {
  return action.type === 'code' ? `${action.run ? '创建并运行' : '创建并打开'} ${action.name}` :
    `${actionLabels[action.type]} ${appRegistry[action.app].name}`;
}

export async function applyAssistantAction(action: AssistantAction, openApp: ReturnType<typeof useOpenApp>) {
  if (action.type === 'code') {
    const mimeType = codeLanguage(action.name) === 'python' ? 'text/x-python' : 'text/javascript';
    const file = await fsApi.upload('/Documents', action.name, action.code, mimeType);
    if (!file) throw new Error('无法新建代码文件。');
    fsBus.emit('/Documents');
    openApp('vscode', { initialFile: { uuid: file.uuid, name: file.name, content: action.code, mimeType }, assistantRun: action.run });
    return file.name;
  }
  if (action.type === 'open') {
    openApp(action.app);
    return appRegistry[action.app].name;
  }
  const state = useWindowStore.getState();
  const target = state.windows.filter(win => win.appId === action.app && !win.isClosing).sort((a, b) => b.zIndex - a.zIndex)[0];
  if (!target) throw new Error(`${appRegistry[action.app].name} 还没有打开。`);
  if (action.type === 'focus') {
    if (target.state === 'minimized' || target.isMinimizing) state.restoreWindow(target.id);
    else state.focusWindow(target.id);
  }
  if (action.type === 'minimize') state.minimizeWindow(target.id);
  if (action.type === 'maximize' && target.state !== 'maximized') state.maximizeWindow(target.id);
  if (action.type === 'close') state.closeWindow(target.id);
  return target.title;
}
