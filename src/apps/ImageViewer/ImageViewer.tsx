import React, { useState, useRef } from 'react';
import type { AppProps } from '@/types/app.types';
import { ZoomIn, ZoomOut, RotateCw, RotateCcw } from 'lucide-react';

export const ImageViewer: React.FC<AppProps> = ({ initialFile }) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragging = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  if (!initialFile) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--win-text-secondary)', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 48 }}>🖼️</span>
        <span>没有选择图片</span>
      </div>
    );
  }

  const src = initialFile.content?.startsWith('data:')
    ? initialFile.content
    : `data:${initialFile.mimeType};base64,${initialFile.content}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#1a1a1a', color: 'white' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
        borderBottom: '1px solid rgba(255,255,255,0.1)',
        background: 'rgba(0,0,0,0.3)', flexShrink: 0,
      }}>
        <button onClick={() => setZoom(z => Math.max(0.1, z - 0.1))} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white', padding: 4 }}><ZoomOut size={16} /></button>
        <span style={{ fontSize: 12, minWidth: 48, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom(z => Math.min(5, z + 0.1))} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white', padding: 4 }}><ZoomIn size={16} /></button>
        <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.2)', margin: '0 4px' }} />
        <button onClick={() => setRotation(r => r - 90)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white', padding: 4 }}><RotateCcw size={16} /></button>
        <button onClick={() => setRotation(r => r + 90)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white', padding: 4 }}><RotateCw size={16} /></button>
        <div style={{ flex: 1 }} />
        <button onClick={() => { setZoom(1); setRotation(0); setPos({ x: 0, y: 0 }); }}
          style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', cursor: 'pointer', color: 'white', padding: '2px 8px', borderRadius: 4, fontSize: 12 }}>
          重置
        </button>
        <span style={{ fontSize: 11, opacity: 0.6 }}>{initialFile.name}</span>
      </div>

      {/* Image area */}
      <div
        style={{ flex: 1, overflow: 'hidden', position: 'relative', cursor: dragging.current ? 'grabbing' : 'grab' }}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          dragging.current = true;
          lastMouse.current = { x: e.clientX, y: e.clientY };
        }}
        onMouseMove={(e) => {
          if (!dragging.current) return;
          const dx = e.clientX - lastMouse.current.x;
          const dy = e.clientY - lastMouse.current.y;
          lastMouse.current = { x: e.clientX, y: e.clientY };
          setPos(p => ({ x: p.x + dx, y: p.y + dy }));
        }}
        onMouseUp={() => { dragging.current = false; }}
        onMouseLeave={() => { dragging.current = false; }}
        onWheel={(e) => {
          e.preventDefault();
          setZoom(z => Math.max(0.1, Math.min(5, z - e.deltaY * 0.001)));
        }}
      >
        <img
          src={src}
          alt={initialFile.name}
          style={{
            position: 'absolute',
            top: '50%', left: '50%',
            transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            transformOrigin: 'center',
            maxWidth: 'none',
            userSelect: 'none',
            pointerEvents: 'none',
            transition: dragging.current ? 'none' : 'transform 0.1s ease',
          }}
          draggable={false}
        />
      </div>
    </div>
  );
};
