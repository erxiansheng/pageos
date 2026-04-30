import React, { useRef, useState } from 'react';
import type { AppProps } from '@/types/app.types';
import { ExternalLink, Maximize2, RefreshCw } from 'lucide-react';

interface WebPortalProps {
  title: string;
  url: string;
  accent: string;
}

const iframePermissions = 'fullscreen; gamepad; autoplay; pointer-lock';
const iframeSandbox = 'allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-pointer-lock allow-fullscreen';

const WebPortal: React.FC<WebPortalProps> = ({ title, url, accent }) => {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);

  const focusFrame = () => frameRef.current?.focus();

  return (
    <div ref={shellRef} style={{ height: '100%', display: 'flex', flexDirection: 'column', background: '#05070b', color: 'white' }}>
      <div style={{ height: 42, display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px', borderBottom: '1px solid rgba(255,255,255,0.12)', background: 'rgba(5,7,11,0.96)', flexShrink: 0 }}>
        <div style={{ width: 8, height: 8, borderRadius: 999, background: accent, boxShadow: `0 0 18px ${accent}` }} />
        <strong style={{ fontSize: 13, letterSpacing: 0, flex: 1 }}>{title}</strong>
        {loading && <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>加载中...</span>}
        <button className="app-toolbar-btn" onClick={() => { setLoading(true); setReloadKey((current) => current + 1); }} title="刷新">
          <RefreshCw size={14} />
        </button>
        <button className="app-toolbar-btn" onClick={() => shellRef.current?.requestFullscreen?.()} title="全屏">
          <Maximize2 size={14} />
        </button>
        <button className="app-toolbar-btn" onClick={() => window.open(url, '_blank')} title="在系统浏览器中打开">
          <ExternalLink size={14} />
        </button>
      </div>
      <iframe
        key={reloadKey}
        ref={frameRef}
        src={url}
        title={title}
        tabIndex={0}
        allow={iframePermissions}
        allowFullScreen
        sandbox={iframeSandbox}
        onLoad={() => setLoading(false)}
        onMouseDown={focusFrame}
        style={{ flex: 1, width: '100%', border: 'none', background: '#000' }}
      />
    </div>
  );
};

export const ArcadeHall: React.FC<AppProps> = () => <WebPortal title="街机游戏厅" url="https://jj.dasb.cn/" accent="#f59e0b" />;
export const CS16: React.FC<AppProps> = () => <WebPortal title="CS1.6" url="https://cs.dasb.cn/" accent="#22c55e" />;
export const StarHunter: React.FC<AppProps> = () => <WebPortal title="星际猎手" url="https://xj.dasb.cn/" accent="#38bdf8" />;