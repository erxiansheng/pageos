import React, { useCallback, useState, useRef, useEffect } from 'react';
import type { AppProps } from '@/types/app.types';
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
  { id: 'default:github', title: 'GitHub', url: 'https://github.com' },
  { id: 'default:bing', title: 'Bing', url: 'https://www.bing.com' },
];

function mergeDefaultBookmarks(saved: Bookmark[]): Bookmark[] {
  const existing = new Set(saved.map((item) => item.url));
  return [...saved, ...DEFAULT_BOOKMARKS.filter((item) => !existing.has(item.url))];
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
  var form=event.target; if(!form||!form.action)return;
  event.preventDefault(); parent.postMessage({__pageosBrowserNavigate:form.action},'*');
},true);
})();</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head([^>]*)>/i, `<head$1>${base}${bridge}`);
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

export const Browser: React.FC<AppProps> = (_props) => {
  const [url, setUrl] = useState(HOME_URL);
  const [inputUrl, setInputUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => loadBookmarks());
  const [showBmPanel, setShowBmPanel] = useState(false);
  const [compatMode, setCompatMode] = useState(false);
  const [proxyHtml, setProxyHtml] = useState('');
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => { saveBookmarks(bookmarks); }, [bookmarks]);

  const loadProxy = useCallback(async (target: string) => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/browser/proxy?url=${encodeURIComponent(target)}`, { credentials: 'include' });
      if (!res.ok) throw new Error('proxy failed');
      const data = await res.json();
      if (!data.ok) throw new Error(data.error ?? 'proxy failed');
      const finalUrl = data.url || target;
      setProxyHtml(makeProxyDoc(String(data.html ?? ''), finalUrl));
      setUrl(finalUrl);
      setInputUrl(finalUrl);
    } catch {
      setProxyHtml('');
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.source === iframeRef.current?.contentWindow && event.data?.__pageosBrowserNavigate) navigate(String(event.data.__pageosBrowserNavigate));
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  });

  const navigate = (target: string) => {
    let u = target.trim();
    if (!u) return;
    if (!u.startsWith('http://') && !u.startsWith('https://')) {
      if (/^[\w.-]+\.[a-z]{2,}/i.test(u)) {
        u = 'https://' + u;
      } else {
        u = `https://www.baidu.com/s?wd=${encodeURIComponent(u)}`;
      }
    }
    setUrl(u);
    setInputUrl(u);
    setLoading(true);
    setError(false);
    if (compatMode) loadProxy(u);
    else setProxyHtml('');
  };

  const isBookmarked = bookmarks.some(b => b.url === url);

  const toggleBookmark = () => {
    if (isBookmarked) {
      setBookmarks(prev => prev.filter(b => b.url !== url));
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
        <button onClick={() => { try { iframeRef.current?.contentWindow?.history.back(); } catch { /* ignore cross-origin history */ } }}
          title="后退"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ArrowLeft size={16} />
        </button>
        <button onClick={() => { try { iframeRef.current?.contentWindow?.history.forward(); } catch { /* ignore cross-origin history */ } }}
          title="前进"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ArrowRight size={16} />
        </button>
        <button onClick={() => { setLoading(true); setError(false); if (compatMode) loadProxy(url); else iframeRef.current?.contentWindow?.location.reload(); }}
          title="刷新"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <RefreshCw size={14} />
        </button>
        <button onClick={() => { setUrl(HOME_URL); setInputUrl(''); setProxyHtml(''); setError(false); }}
          title="主页"
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <Home size={16} />
        </button>
        <button onClick={() => { const next = !compatMode; setCompatMode(next); setError(false); if (!next) { setProxyHtml(''); setLoading(true); } else if (url !== HOME_URL) loadProxy(url); }}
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
          title={isBookmarked ? '取消收藏' : '添加收藏'}
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: isBookmarked ? '#f7a800' : 'var(--win-text)' }}>
          {isBookmarked ? <Star size={14} fill="#f7a800" /> : <StarOff size={14} />}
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
              <button onClick={() => removeBookmark(b.id)} title="删除" style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#c42b1c' }}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Warning banner */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
        background: 'rgba(247,168,0,0.1)', borderBottom: '1px solid rgba(247,168,0,0.3)',
        fontSize: 11, color: '#b37a00', flexShrink: 0,
      }}>
        <AlertTriangle size={12} />
        {compatMode ? '兼容模式会通过 PageOS 代理渲染页面，能访问更多禁止 iframe 嵌入的网站。' : '直连模式下部分网站可能因 X-Frame-Options/CSP 限制无法嵌入显示。'}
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
      ) : compatMode ? (
        <iframe
          ref={iframeRef}
          srcDoc={proxyHtml || '<!doctype html><html><body></body></html>'}
          style={{ flex: 1, border: 'none', width: '100%', background: 'white' }}
          onLoad={() => setLoading(false)}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          title="兼容浏览器"
        />
      ) : (
        <iframe
          ref={iframeRef}
          src={url}
          style={{ flex: 1, border: 'none', width: '100%' }}
          tabIndex={0}
          onLoad={() => setLoading(false)}
          onMouseDown={() => iframeRef.current?.focus()}
          onError={() => { setError(true); setLoading(false); }}
          sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-pointer-lock allow-fullscreen"
          allow="fullscreen; gamepad; autoplay; pointer-lock"
          allowFullScreen
          title="内嵌浏览器"
        />
      )}
    </div>
  );
};
