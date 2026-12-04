import React, { useCallback, useState, useRef, useEffect } from 'react';
import type { AppProps } from '@/types/app.types';
import { WebsiteFrame } from './WebsiteFrame';
import { Globe, RefreshCw, ArrowLeft, ArrowRight, Home, AlertTriangle, Star, StarOff, X, ExternalLink, ShieldCheck } from 'lucide-react';

interface Bookmark {
  id: string;
  title: string;
  url: string;
}

const BOOKMARKS_KEY = 'pageos:browser:bookmarks';
const HOME_URL = 'about:blank';
const DEFAULT_BOOKMARKS: Bookmark[] = [
  { id: 'default:blog', title: 'Blog', url: 'https://blog.dasb.cn/' },
  { id: 'default:cs', title: 'CS1.6', url: 'https://cs.dasb.cn/' },
  { id: 'default:xj', title: '星际猎手', url: 'https://xj.dasb.cn/' },
  { id: 'default:jj', title: '街机游戏厅', url: 'https://jj.dasb.cn/' },
  { id: 'default:baidu', title: '百度', url: 'https://www.baidu.com' },
  { id: 'default:bilibili', title: '哔哩哔哩', url: 'https://www.bilibili.com/' },
  { id: 'default:github', title: 'GitHub', url: 'https://github.com' },
  { id: 'default:bing', title: 'Bing', url: 'https://www.bing.com' },
];

function mergeDefaultBookmarks(saved: Bookmark[]): Bookmark[] {
  const existing = new Set(saved.map((item) => item.id));
  return [...saved, ...DEFAULT_BOOKMARKS.filter((item) => !existing.has(item.id) && !saved.some(bookmark => bookmark.url === item.url))];
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function makeProxyDoc(html: string, baseUrl: string): string {
  const base = `<base href="${escapeAttr(baseUrl)}">`;
  const bridge = `<script>(function(){
document.addEventListener('click',function(event){
  var link=event.target&&event.target.closest&&event.target.closest('a[href]');
  if(!link||link.target==='_blank'||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault(); parent.postMessage({__pageosBrowserNavigate:link.href},'*');
},true);
document.addEventListener('submit',function(event){
  var form=event.target; if(!form||!form.action||form.method!=='get')return;
  var destination=new URL(form.action);
  destination.search=new URLSearchParams(new FormData(form,event.submitter)).toString();
  event.preventDefault(); parent.postMessage({__pageosBrowserNavigate:destination.href},'*');
},true);
})();</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head([^>]*)>/i, (_, attributes) => `<head${attributes}>${base}${bridge}`);
  return `<!doctype html><html><head>${base}${bridge}</head><body>${html}</body></html>`;
}

function loadBookmarks(): Bookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (raw) return mergeDefaultBookmarks(JSON.parse(raw));
  } catch { /* ignore */ }
  return DEFAULT_BOOKMARKS;
}

function saveBookmarks(bm: Bookmark[]) {
  try { localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bm)); } catch { /* ignore */ }
}

export const Browser: React.FC<AppProps> = () => {
  const [history, setHistory] = useState({ urls: [HOME_URL], index: 0 });
  const url = history.urls[history.index];
  const [frameKey, setFrameKey] = useState(0);
  const [inputUrl, setInputUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => loadBookmarks());
  const [showBmPanel, setShowBmPanel] = useState(false);
  const [compatMode, setCompatMode] = useState(false);
  const [proxyHtml, setProxyHtml] = useState('');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const proxyRequest = useRef<AbortController | null>(null);

  useEffect(() => { saveBookmarks(bookmarks); }, [bookmarks]);

  const loadProxy = useCallback(async (target: string) => {
    const controller = new AbortController();
    proxyRequest.current = controller;
    try {
      const res = await fetch(`/api/browser/proxy?url=${encodeURIComponent(target)}`, { credentials: 'include', signal: controller.signal });
      if (!res.ok) throw new Error('proxy failed');
      const data = await res.json();
      if (!data.ok || data.status >= 400) throw new Error(data.error ?? 'proxy failed');
      if (controller.signal.aborted) return;
      const finalUrl = data.url || target;
      setProxyHtml(makeProxyDoc(String(data.html ?? ''), finalUrl));
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => () => proxyRequest.current?.abort(), []);

  const load = useCallback((target: string, compatible: boolean) => {
    proxyRequest.current?.abort();
    setProxyHtml('');
    setError(false);
    setFrameKey(current => current + 1);
    setLoading(target !== HOME_URL);
    if (compatible && target !== HOME_URL) void loadProxy(target);
  }, [loadProxy]);

  const visit = useCallback((target: string) => {
    setHistory(current => current.urls[current.index] === target ? current : {
      urls: [...current.urls.slice(0, current.index + 1), target],
      index: current.index + 1,
    });
    setInputUrl(target === HOME_URL ? '' : target);
    load(target, compatMode);
  }, [compatMode, load]);

  const navigate = useCallback((target: string) => {
    const text = target.trim();
    if (!text) return;
    const candidate = /^https?:\/\//i.test(text) ? text
      : /^[\w.-]+\.[a-z]{2,}(?=[/:?#]|$)/i.test(text) && !/\s/.test(text) ? `https://${text}`
      : `https://www.baidu.com/s?wd=${encodeURIComponent(text)}`;
    try {
      visit(new URL(candidate).href);
    } catch {
      setLoading(false);
      setError(true);
    }
  }, [visit]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const target = event.data?.__pageosBrowserNavigate;
      if (compatMode && event.source === iframeRef.current?.contentWindow &&
        typeof target === 'string' && /^https?:\/\//i.test(target)) navigate(target);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [compatMode, navigate]);

  const moveHistory = (step: number) => {
    const index = history.index + step;
    const target = history.urls[index];
    if (!target) return;
    setHistory({ ...history, index });
    setInputUrl(target === HOME_URL ? '' : target);
    load(target, compatMode);
  };

  const isBookmarked = (bookmark: Bookmark) => {
    try { return new URL(bookmark.url).href === url; }
    catch { return false; }
  };
  const bookmarked = bookmarks.some(isBookmarked);

  const toggleBookmark = () => {
    if (bookmarked) {
      setBookmarks(prev => prev.filter(b => !isBookmarked(b)));
    } else {
      const title = (() => {
        try { return new URL(url).hostname.replace(/^www\./, ''); }
        catch { return url; }
      })();
      setBookmarks(prev => [...prev, { id: crypto.randomUUID(), title, url }]);
    }
  };

  const removeBookmark = (id: string) => {
    setBookmarks(prev => prev.filter(b => b.id !== id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Navigation bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px',
        borderBottom: '1px solid var(--win-surface-stroke)',
        background: 'rgba(0,0,0,0.02)', flexShrink: 0,
      }}>
        <button onClick={() => moveHistory(-1)} disabled={history.index === 0}
          title="后退"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ArrowLeft size={16} />
        </button>
        <button onClick={() => moveHistory(1)} disabled={history.index >= history.urls.length - 1}
          title="前进"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ArrowRight size={16} />
        </button>
        <button onClick={() => load(url, compatMode)} disabled={url === HOME_URL}
          title="刷新"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <RefreshCw size={14} />
        </button>
        <button onClick={() => visit(HOME_URL)}
          title="主页"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <Home size={16} />
        </button>
        <button onClick={() => { setCompatMode(!compatMode); load(url, !compatMode); }}
          title={compatMode ? '当前为兼容模式：通过 PageOS 代理渲染页面' : '当前为直连模式：使用 iframe 直接访问'}
          style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: compatMode ? 'rgba(22,163,74,0.14)' : 'transparent', border: '1px solid var(--win-surface-stroke)', cursor: 'pointer', color: 'var(--win-text)', borderRadius: 5, fontSize: 12 }}>
          <ShieldCheck size={13} />{compatMode ? '兼容' : '直连'}
        </button>

        <form
          style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6,
            background: 'rgba(128,128,128,0.1)', borderRadius: 20, padding: '4px 12px',
            border: '1px solid var(--win-surface-stroke)'
          }}
          onSubmit={(e) => { e.preventDefault(); navigate(inputUrl); }}
        >
          <Globe size={12} style={{ opacity: 0.5, flexShrink: 0 }} />
          <input
            type="text"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            placeholder="搜索或输入网址"
            style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: 13, color: 'var(--win-text)' }}
          />
        </form>
        <button onClick={toggleBookmark} disabled={url === HOME_URL}
          title={bookmarked ? '取消收藏' : '添加收藏'}
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: bookmarked ? '#f7a800' : 'var(--win-text)' }}>
          {bookmarked ? <Star size={14} fill="#f7a800" /> : <StarOff size={14} />}
        </button>
        <button onClick={() => setShowBmPanel(v => !v)}
          title="收藏夹"
          style={{ padding: '4px 8px', background: showBmPanel ? 'rgba(0,120,212,0.15)' : 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)', borderRadius: 4, fontSize: 12 }}>
          ★ 收藏夹
        </button>
        <button onClick={() => window.open(url, '_blank', 'noopener')} disabled={url === HOME_URL}
          title="在系统浏览器中打开"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ExternalLink size={14} />
        </button>
      </div>

      {/* Bookmarks bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', overflowX: 'auto',
        borderBottom: '1px solid var(--win-surface-stroke)', background: 'rgba(0,0,0,0.015)',
        flexShrink: 0, fontSize: 12,
      }}>
        {bookmarks.length === 0 && (
          <span style={{ color: 'var(--win-text-secondary)', padding: '2px 6px' }}>暂无收藏</span>
        )}
        {bookmarks.map(b => (
          <button
            key={b.id}
            onClick={() => navigate(b.url)}
            title={b.url}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '3px 8px', background: 'transparent', border: 'none', borderRadius: 4,
              cursor: 'pointer', color: 'var(--win-text)', fontSize: 12,
              whiteSpace: 'nowrap', flexShrink: 0,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(0,0,0,0.05)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <Globe size={11} style={{ opacity: 0.6 }} />
            {b.title}
          </button>
        ))}
      </div>

      {/* Bookmarks management panel */}
      {showBmPanel && (
        <div style={{
          padding: '8px 12px', background: 'var(--win-surface-2)',
          borderBottom: '1px solid var(--win-surface-stroke)', maxHeight: 200, overflowY: 'auto',
        }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--win-text)' }}>管理收藏夹</div>
          {bookmarks.map(b => (
            <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0', fontSize: 12 }}>
              <Globe size={12} style={{ opacity: 0.5 }} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--win-text)' }}>
                {b.title} <span style={{ color: 'var(--win-text-secondary)' }}>— {b.url}</span>
              </span>
              <button onClick={() => removeBookmark(b.id)} title="删除" style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-danger-text)' }}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Warning banner */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
        background: 'var(--win-warning-bg)', borderBottom: '1px solid rgba(247,168,0,0.3)',
        fontSize: 11, color: 'var(--win-warning-text)', flexShrink: 0,
      }}>
        <AlertTriangle size={12} />
        {compatMode ? '兼容模式需要登录 PageOS。' : '如果网站限制嵌入，请用右上角的按钮在新标签页打开。'}
      </div>

      {/* Loading indicator */}
      {loading && (
        <div style={{ height: 2, background: 'var(--win-accent)', animation: 'progress 1s linear infinite' }} />
      )}

      {/* iframe */}
      {url === HOME_URL ? (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: 'var(--win-text-secondary)' }}>输入网址或打开收藏访问网页</div>
      ) : error ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--win-text-secondary)' }}>
          <span style={{ fontSize: 40 }}>🚫</span>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 500, marginBottom: 4 }}>无法加载此页面</div>
            <div style={{ fontSize: 12 }}>该网站可能禁止了嵌入显示</div>
          </div>
          <button onClick={() => window.open(url, '_blank', 'noopener')} disabled={url === HOME_URL} className="btn-accent">
            在新标签页中打开
          </button>
        </div>
      ) : compatMode ? (proxyHtml && (
        <iframe
          key={frameKey}
          ref={iframeRef}
          srcDoc={proxyHtml}
          style={{ flex: 1, border: 'none', width: '100%', background: 'white' }}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          title="兼容浏览器"
        />
      )) : (
        <WebsiteFrame
          key={frameKey}
          src={url}
          style={{ flex: 1, border: 'none', width: '100%' }}
          tabIndex={0}
          onLoad={() => setLoading(false)}
          onError={() => { setError(true); setLoading(false); }}
          title="内嵌浏览器"
        />
      )}
    </div>
  );
};
