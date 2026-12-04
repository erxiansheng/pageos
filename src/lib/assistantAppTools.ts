import { useWindowStore } from '@/store/window.store';

export type AppTool = (input: unknown, signal: AbortSignal) => Promise<unknown>;
const mounted = new Map<string, Record<string, AppTool>>();
const listeners = new Set<() => void>();

export function registerAppTools(windowId: string, tools: Record<string, AppTool>) {
  mounted.set(windowId, tools);
  listeners.forEach(listener => listener());
  return () => { if (mounted.get(windowId) === tools) mounted.delete(windowId); };
}

export async function appTool(windowId: string, name: string, input: unknown, signal: AbortSignal) {
  signal.throwIfAborted();
  const tool = await new Promise<AppTool>((resolve, reject) => {
    const stop = () => {
      listeners.delete(check);
      stopWatching();
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    };
    const check = () => {
      if (!useWindowStore.getState().windows.some(window => window.id === windowId && !window.isClosing)) {
        stop();
        reject(new Error('应用窗口已关闭'));
      } else {
        const fn = mounted.get(windowId)?.[name];
        if (fn) { stop(); resolve(fn); }
      }
    };
    const abort = () => { stop(); reject(signal.reason); };
    const stopWatching = useWindowStore.subscribe(check);
    const timer = setTimeout(() => { stop(); reject(new Error('应用未报告就绪，或不支持该操作')); }, 60_000);
    listeners.add(check);
    signal.addEventListener('abort', abort, { once: true });
    check();
  });
  signal.throwIfAborted();
  return tool(input, signal);
}
