import React, { useState, useRef } from 'react';
import type { AppProps } from '@/types/app.types';
import { Globe, RefreshCw, ArrowLeft, ArrowRight, Home, AlertTriangle } from 'lucide-react';

export const Browser: React.FC<AppProps> = (_props) => {
  const [url, setUrl] = useState('https://www.bing.com');
  const [inputUrl, setInputUrl] = useState('https://www.bing.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const navigate = (target: string) => {
    let u = target.trim();
    if (!u.startsWith('http://') && !u.startsWith('https://')) u = 'https://' + u;
    setUrl(u);
    setInputUrl(u);
    setLoading(true);
    setError(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Navigation bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px',
        borderBottom: '1px solid var(--win-surface-stroke)',
        background: 'rgba(0,0,0,0.02)', flexShrink: 0,
      }}>
        <button onClick={() => iframeRef.current?.contentWindow?.history.back()}
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ArrowLeft size={16} />
        </button>
        <button onClick={() => iframeRef.current?.contentWindow?.history.forward()}
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <ArrowRight size={16} />
        </button>
        <button onClick={() => { setLoading(true); setError(false); iframeRef.current?.contentWindow?.location.reload(); }}
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <RefreshCw size={14} />
        </button>
        <button onClick={() => navigate('https://www.bing.com')}
          style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
          <Home size={16} />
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
            type="url"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: 13, color: 'var(--win-text)' }}
          />
        </form>
      </div>

      {/* Warning banner */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
        background: 'rgba(247,168,0,0.1)', borderBottom: '1px solid rgba(247,168,0,0.3)',
        fontSize: 11, color: '#b37a00', flexShrink: 0,
      }}>
        <AlertTriangle size={12} />
        部分网站由于 X-Frame-Options/CSP 限制可能无法正常显示。推荐打开允许嵌入的网站。
      </div>

      {/* Loading indicator */}
      {loading && (
        <div style={{ height: 2, background: 'var(--win-accent)', animation: 'progress 1s linear infinite' }} />
      )}

      {/* iframe */}
      {error ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--win-text-secondary)' }}>
          <span style={{ fontSize: 40 }}>🚫</span>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 500, marginBottom: 4 }}>无法加载此页面</div>
            <div style={{ fontSize: 12 }}>该网站可能禁止了嵌入显示</div>
          </div>
          <button onClick={() => window.open(url, '_blank')}
            className="btn-accent">
            在新标签页中打开
          </button>
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          src={url}
          style={{ flex: 1, border: 'none', width: '100%' }}
          onLoad={() => setLoading(false)}
          onError={() => { setLoading(false); setError(true); }}
          sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          title="内嵌浏览器"
        />
      )}
    </div>
  );
};
