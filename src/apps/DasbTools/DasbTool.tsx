import { useCallback, useEffect, useRef, useState } from 'react';
import { fsApi } from '@/api/fs.api';
import { fsBus } from '@/lib/fsBus';
import { blobToDataUrl, contentToArrayBuffer } from '@/lib/officeFiles';
import { useSystemStore } from '@/store/system.store';
import { registerAppTools } from '@/lib/assistantAppTools';
import type { AppProps } from '@/types/app.types';

const nativePaths: Record<string, string[]> = {
  '/tools/mindmap/': ['/editors/mindmap/', '/images/'],
  '/tools/image/': ['/editors/image/', '/images/', '/fonts/'],
  '/tools/markdown/': ['/vendor/vditor/', '/fonts/'],
  '/tools/pdf/': ['/pdf/', '/pdf-assets/', '/fonts/'],
  '/tools/api/': ['/api/'],
};

function cachePaths(route: string, office?: 'word' | 'sheet') {
  const common = ['/native-bootstrap.js', '/ui-locale.js', '/editor-loading.js', '/locales/'];
  if (office) return [...common, '/office/'];
  if (!route.startsWith('/community/')) return [...common, route, '/assets/', ...nativePaths[route] ?? []];
  return [...common, route, '/community/assets/', '/community/lab/',
    '/community-cache.js', '/community-shell.js', ...(route === '/community/speech/' ? ['/community/models/'] : [])];
}

function isToolLocation(route: string, office: Props['office'], url: URL) {
  const prefixes = office ? ['/office/dasb-office.html'] : [route, ...nativePaths[route] ?? []];
  return url.origin === location.origin && prefixes.some(prefix =>
    url.pathname === prefix || prefix.endsWith('/') && url.pathname.startsWith(prefix));
}

function lastToolLocation(route: string, office?: Props['office']) {
  try {
    const saved = localStorage.getItem('dasbos:tool:' + route);
    if (saved && isToolLocation(route, office, new URL(saved, location.origin))) return saved;
  } catch { /* The tool can still start on its default route. */ }
  return null;
}

function requestCache(route: string, office: Props['office'], onStatus: (status: string) => void) {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) { onStatus('离线缓存正在准备，请稍后重试'); return () => {}; }
  const channel = new MessageChannel();
  let timeout = 0;
  const close = () => { clearTimeout(timeout); channel.port1.close(); };
  const restartTimeout = () => {
    clearTimeout(timeout);
    timeout = window.setTimeout(() => { close(); onStatus('缓存过程已中断，请重试'); }, 120_000);
  };
  onStatus('正在缓存资源…');
  restartTimeout();
  channel.port1.onmessage = event => {
    const { loaded, total, done, error } = event.data;
    if (done || error) { close(); onStatus(error || '已缓存，可断网使用'); }
    else if (total) { restartTimeout(); onStatus(`正在缓存 ${Math.floor(100 * loaded / total)}%`); }
  };
  controller.postMessage({ type: 'dasbos:cache-tool', prefixes: cachePaths(route, office), route }, [channel.port2]);
  return close;
}

type Props = AppProps & { title: string; route: string; office?: 'word' | 'sheet' };

export function DasbTool({ title, route, office, initialFile, windowId, assistantFreshSheet, assistantFreshMindMap }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const saved = useRef(initialFile && /\.(docx|xlsx)$/i.test(initialFile.name) ? initialFile.uuid : undefined);
  const queue = useRef(Promise.resolve());
  const cacheCleanup = useRef<() => void>(() => {});
  const binding = useRef<string | undefined>(undefined);
  const [cacheStatus, setCacheStatus] = useState('');
  const [status, setStatus] = useState('');
  const [officeReady, setOfficeReady] = useState(false);
  const [lastLocation] = useState(() => initialFile || assistantFreshSheet || assistantFreshMindMap ? null : lastToolLocation(route, office));

  useEffect(() => {
    if (initialFile || assistantFreshSheet) return;
    const remember = () => {
      try {
        const href = frame.current?.contentWindow?.location.href;
        if (!href) return;
        const url = new URL(href);
        if (isToolLocation(route, office, url)) {
          localStorage.setItem('dasbos:tool:' + route, url.pathname + url.search + url.hash);
        }
      } catch { /* Detached frames or restricted storage do not interrupt editing. */ }
    };
    const timer = window.setInterval(remember, 1000);
    return () => { remember(); clearInterval(timer); };
  }, [route, office, initialFile, assistantFreshSheet]);

  useEffect(() => () => cacheCleanup.current(), []);

  useEffect(() => {
    if (!office) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'dasbos:office-load' && initialFile) {
        void contentToArrayBuffer(initialFile.content).then(buffer => {
          frame.current?.contentWindow?.postMessage({
            type: 'dasbos:office-open',
            file: new File([buffer], initialFile.name, { type: initialFile.mimeType }),
          }, location.origin);
        }).catch(() => setStatus('无法读取本机文档'));
      }
      if (event.data?.type === 'dasbos:office-ready') setOfficeReady(true);
      if (event.data?.type === 'dasbos:office-error') setStatus('保存失败，请重试');
      if (event.data?.type !== 'dasbos:office-save' || !(event.data.file instanceof File)) return;
      const file: File = event.data.file;
      const { documentId, explicit } = event.data;
      queue.current = queue.current.then(async () => {
        if (binding.current && binding.current !== documentId) saved.current = undefined;
        binding.current = documentId;
        if (!saved.current && !explicit) return;
        const contents = await blobToDataUrl(file);
        if (saved.current) {
          if (!await fsApi.write(saved.current, contents)) throw new Error('文件不存在');
        } else {
          const created = await fsApi.upload('/Documents', file.name, contents, file.type);
          if (!created) throw new Error('无法创建文件');
          saved.current = created.uuid;
        }
        fsBus.emit('*');
        setStatus('已保存到 大聪明OS');
      }).catch(() => setStatus('本机保存失败，请重试'));
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [office, initialFile]);

  useEffect(() => {
    if (office !== 'sheet' || !officeReady) return;
    function request(command: string, input: unknown, signal: AbortSignal) {
      signal.throwIfAborted();
      const target = frame.current?.contentWindow;
      if (!target) return Promise.reject(new Error('工作表窗口已关闭'));
      return new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const finish = () => {
          clearTimeout(timeout);
          signal.removeEventListener('abort', abort);
          channel.port1.close();
        };
        const abort = () => {
          channel.port1.postMessage('cancel');
          finish();
          reject(signal.reason);
        };
        const timeout = setTimeout(() => {
          channel.port1.postMessage('cancel');
          finish();
          reject(new Error('等待工作表回复超时'));
        }, 60_000);
        channel.port1.onmessage = event => {
          finish();
          if (event.data?.ok) resolve(event.data);
          else reject(new Error(event.data?.error || '工作表未能完成操作'));
        };
        signal.addEventListener('abort', abort, { once: true });
        try { target.postMessage({ type: 'dasbos:sheet-tool', command, cells: input }, location.origin, [channel.port2]); }
        catch (error) { finish(); reject(error); }
      });
    }
    return registerAppTools(windowId, {
      'sheet.prepare': (input, signal) => request('prepare', input, signal),
      'sheet.read': (input, signal) => request('read', input, signal),
      'sheet.write': (input, signal) => request('write', input, signal),
      'sheet.save': (input, signal) => request('save', input, signal),
      'sheet.bind': async (uuid) => {
        if (typeof uuid !== 'string') throw new Error('无效的文件标识');
        saved.current = uuid;
        setStatus('已保存到 大聪明OS');
      },
    });
  }, [office, officeReady, windowId]);

  useEffect(() => {
    const api = route === '/tools/api/';
    if (!api && !assistantFreshMindMap) return;
    let unregister: (() => void) | undefined;

    function ready(event: MessageEvent) {
      const target = frame.current?.contentWindow;
      if (!target || event.origin !== location.origin || event.source !== target ||
        event.data?.type !== (api ? 'dasbos:api-ready' : 'dasbos:mindmap-ready')) return;
      unregister?.();
      unregister = registerAppTools(windowId, {
        [api ? 'api.set-request-url' : 'mindmap.create']: (input, signal) => new Promise((resolve, reject) => {
          signal.throwIfAborted();
          const channel = new MessageChannel();
          function finish() {
            clearTimeout(timeout);
            signal.removeEventListener('abort', abort);
            channel.port1.close();
          }
          function abort() {
            finish();
            reject(signal.reason);
          }
          const timeout = setTimeout(() => {
            finish();
            reject(new Error(api ? '接口调试未回复，请切换到 HTTP 请求标签后重试。' : '等待思维导图保存超时。'));
          }, 5000);
          channel.port1.onmessage = ({ data }) => {
            finish();
            if (data?.ok) resolve(api ? data.url : data.result);
            else reject(new Error(data?.error || '应用操作未完成。'));
          };
          signal.addEventListener('abort', abort, { once: true });
          try { target.postMessage(api ? { type: 'dasbos:set-request-url', url: input } :
            { type: 'dasbos:mindmap-create', input }, location.origin, [channel.port2]); }
          catch (error) { finish(); reject(error); }
        }),
      });
    }

    window.addEventListener('message', ready);
    return () => {
      window.removeEventListener('message', ready);
      unregister?.();
    };
  }, [route, windowId, assistantFreshMindMap]);

  const theme = useSystemStore(state => state.settings.theme);
  const applyTheme = useCallback(() => {
    // Only 大聪明OS-controlled tool pages consume this attribute.
    const document = frame.current?.contentDocument;
    if (document?.documentElement && isToolLocation(route, office, new URL(document.URL))) {
      document.documentElement.setAttribute('data-dasbos-theme', theme);
    }
  }, [theme, route, office]);
  useEffect(applyTheme, [applyTheme]);

  const src = lastLocation ?? (assistantFreshMindMap ? '/editors/mindmap/?dasbosFresh=1' : office ? '/office/dasb-office.html?' + new URLSearchParams({
    dasbKind: office,
    new: office === 'word' ? 'docx' : 'xlsx',
    dasbos: '1',
    ...(initialFile ? { dasbosFile: '1' } : {}),
  }).toString() : route);

  return (
    <div className="dasb-tool">
      <div className="dasb-tool-bar">
        {office && <button className="app-toolbar-btn" type="button" disabled={!officeReady} onClick={() => {
          setStatus('正在保存…');
          frame.current?.contentWindow?.postMessage({ type: 'dasbos:office-export' }, location.origin);
        }}>保存到 大聪明OS 文档</button>}
        <button className="app-toolbar-btn" type="button" disabled={cacheStatus.startsWith('正在缓存')} onClick={() => {
          cacheCleanup.current();
          cacheCleanup.current = requestCache(route, office, setCacheStatus);
        }}>缓存离线资源</button>
        <span role="status">{status}</span>
        <span role="status">{cacheStatus}</span>
      </div>
      <iframe ref={frame} title={title} src={src} onLoad={applyTheme} allow="fullscreen; clipboard-write"
        sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-popups allow-modals" />
    </div>
  );
}
