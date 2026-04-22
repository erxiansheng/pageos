import React from 'react';

/** Stylized SVG icons used across the OS for a more refined look. */

export const VSCodeIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="vsg" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#0DBCFF" />
        <stop offset="1" stopColor="#0078D7" />
      </linearGradient>
    </defs>
    <path fill="url(#vsg)"
      d="M70.9 6.5 30.6 47.8 13.8 35.1 6.4 39.9v20.2l7.4 4.8 16.8-12.7L70.9 93.5l22.7-10V16.5L70.9 6.5zM70.9 28.4v43.2L41 50l29.9-21.6z" />
  </svg>
);

export const TerminalIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="tg" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0" stopColor="#1f2937" />
        <stop offset="1" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <rect x="3" y="8" width="58" height="48" rx="6" fill="url(#tg)" stroke="#374151" strokeWidth="1.5" />
    <rect x="3" y="8" width="58" height="10" rx="6" fill="#111827" />
    <circle cx="11" cy="13" r="1.8" fill="#ef4444" />
    <circle cx="17" cy="13" r="1.8" fill="#f59e0b" />
    <circle cx="23" cy="13" r="1.8" fill="#10b981" />
    <path d="M10 30 l8 6 -8 6" stroke="#22c55e" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="22" y="40" width="20" height="2.6" rx="1.3" fill="#22c55e" />
  </svg>
);

export const NotesIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="ng" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#fde68a" />
        <stop offset="1" stopColor="#f59e0b" />
      </linearGradient>
    </defs>
    <path d="M10 8 h36 a4 4 0 0 1 4 4 v40 l-12 12 H14 a4 4 0 0 1 -4 -4 z" fill="url(#ng)" stroke="#b45309" strokeWidth="1" />
    <path d="M50 52 l-12 12 v-8 a4 4 0 0 1 4 -4 z" fill="#fbbf24" stroke="#b45309" strokeWidth="1" />
    <line x1="18" y1="22" x2="42" y2="22" stroke="#92400e" strokeWidth="2" strokeLinecap="round" />
    <line x1="18" y1="30" x2="42" y2="30" stroke="#92400e" strokeWidth="2" strokeLinecap="round" />
    <line x1="18" y1="38" x2="34" y2="38" stroke="#92400e" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const MusicIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="mg" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#ef4444" />
        <stop offset="1" stopColor="#7f1d1d" />
      </radialGradient>
    </defs>
    <circle cx="32" cy="32" r="28" fill="url(#mg)" stroke="#b91c1c" strokeWidth="1.5" />
    <circle cx="32" cy="32" r="6" fill="#fef2f2" />
    <circle cx="32" cy="32" r="2" fill="#7f1d1d" />
    <path d="M28 24 Q40 22 42 32" stroke="white" strokeOpacity="0.45" strokeWidth="1.4" fill="none" />
    <path d="M22 36 Q24 28 32 26" stroke="white" strokeOpacity="0.35" strokeWidth="1.2" fill="none" />
  </svg>
);
