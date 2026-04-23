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
      <linearGradient id="ng-cover" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#60a5fa" />
        <stop offset="1" stopColor="#2563eb" />
      </linearGradient>
      <linearGradient id="ng-page" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#e0e7ff" />
      </linearGradient>
      <linearGradient id="ng-cloud" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
        <stop offset="1" stopColor="#bfdbfe" stopOpacity="0.95" />
      </linearGradient>
    </defs>
    {/* Page beneath the cover */}
    <rect x="14" y="10" width="40" height="48" rx="4" fill="url(#ng-page)" stroke="#94a3b8" strokeWidth="0.6" />
    {/* Spiral binding rings on the left */}
    {[0, 1, 2, 3, 4].map((i) => (
      <circle key={i} cx="14" cy={16 + i * 9} r="1.6" fill="#1e3a8a" />
    ))}
    {/* Note lines */}
    <line x1="22" y1="22" x2="48" y2="22" stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round" />
    <line x1="22" y1="29" x2="46" y2="29" stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round" />
    <line x1="22" y1="36" x2="42" y2="36" stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round" />
    {/* Cover top band */}
    <path d="M14 10 h40 a4 4 0 0 1 4 4 v6 H10 v-6 a4 4 0 0 1 4 -4 z" fill="url(#ng-cover)" />
    {/* Cloud badge bottom right */}
    <g transform="translate(34 38)">
      <path d="M6 14 a6 6 0 0 1 0 -12 a6 6 0 0 1 11 -1 a4 4 0 0 1 1 13 z"
        fill="url(#ng-cloud)" stroke="#3b82f6" strokeWidth="0.8" />
      <path d="M11 9 l1.6 1.6 l3 -3.2" stroke="#1d4ed8" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>
);

export const WordIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="wd" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#2b7cd3" />
        <stop offset="1" stopColor="#103f73" />
      </linearGradient>
    </defs>
    <rect x="6" y="8" width="52" height="48" rx="6" fill="url(#wd)" />
    <text x="32" y="40" textAnchor="middle" fontFamily="'Segoe UI', sans-serif" fontWeight="700"
      fontSize="22" fill="white">W</text>
    <rect x="6" y="46" width="52" height="10" rx="0 0 6 6" fill="#0a2c52" />
  </svg>
);

export const ExcelIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="xl" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#22a06b" />
        <stop offset="1" stopColor="#0e6b3f" />
      </linearGradient>
    </defs>
    <rect x="6" y="8" width="52" height="48" rx="6" fill="url(#xl)" />
    <text x="32" y="40" textAnchor="middle" fontFamily="'Segoe UI', sans-serif" fontWeight="700"
      fontSize="22" fill="white">X</text>
    <rect x="6" y="46" width="52" height="10" fill="#0a4a2c" />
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
