import React, { useState } from 'react';
import type { AppProps } from '@/types/app.types';
import { Code2, RefreshCw, ExternalLink } from 'lucide-react';

/**
 * VS Code Web. Loads vscode.dev (Microsoft's official browser-based editor) in an iframe.
 * Note: vscode.dev requires HTTPS and may not work fully inside iframe due to its CSP,
 * so we provide a fallback "open in new tab" button.
 */
export const VSCode: React.FC<AppProps> = () => {
  const [src, setSrc] = useState('https://vscode.dev/');
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#1e1e1e' }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
        background: '#252526', borderBottom: '1px solid #333', flexShrink: 0,
      }}>
        <Code2 size={14} color="#0078d4" />
        <span style={{ color: '#ccc', fontSize: 12, flex: 1 }}>VS Code Web — {src}</span>
        <button
          onClick={() => setReloadKey(k => k + 1)}
          title="刷新"
          style={{ background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', padding: 4 }}
        >
          <RefreshCw size={13} />
        </button>
        <button
          onClick={() => window.open(src, '_blank')}
          title="在新标签页中打开"
          style={{ background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', padding: 4 }}
        >
          <ExternalLink size={13} />
        </button>
        <select
          value={src}
          onChange={(e) => setSrc(e.target.value)}
          style={{
            background: '#3c3c3c', color: '#ccc', border: '1px solid #555',
            borderRadius: 4, fontSize: 11, padding: '2px 4px',
          }}
        >
          <option value="https://vscode.dev/">vscode.dev</option>
          <option value="https://github.dev/">github.dev</option>
        </select>
      </div>
      <iframe
        key={reloadKey}
        src={src}
        style={{ flex: 1, border: 'none', width: '100%', background: '#1e1e1e' }}
        sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
        allow="clipboard-read; clipboard-write"
        title="VS Code Web"
      />
    </div>
  );
};
