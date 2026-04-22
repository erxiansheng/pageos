import React, { useEffect, useState } from 'react';

interface Props {
  onComplete: () => void;
}

export const BootScreen: React.FC<Props> = ({ onComplete }) => {
  const [phase, setPhase] = useState<'logo' | 'spinner' | 'fadeout'>('logo');

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('spinner'), 800);
    const t2 = setTimeout(() => setPhase('fadeout'), 2800);
    const t3 = setTimeout(() => onComplete(), 3300);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [onComplete]);

  return (
    <div
      style={{
        position: 'fixed', inset: 0,
        background: '#000',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        zIndex: 99999,
        opacity: phase === 'fadeout' ? 0 : 1,
        transition: 'opacity 0.5s ease',
      }}
    >
      {/* Windows Logo */}
      <div style={{ marginBottom: 64 }}>
        <svg width="80" height="80" viewBox="0 0 48 48" fill="none">
          <rect x="0"  y="0"  width="22" height="22" rx="2" fill="#0078D4"/>
          <rect x="26" y="0"  width="22" height="22" rx="2" fill="#0078D4"/>
          <rect x="0"  y="26" width="22" height="22" rx="2" fill="#0078D4"/>
          <rect x="26" y="26" width="22" height="22" rx="2" fill="#0078D4"/>
        </svg>
      </div>

      {/* Win11-style spinning dots */}
      {phase !== 'logo' && (
        <div style={{ display: 'flex', gap: 8 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: 'white',
                animation: `boot-dot 1.4s ease-in-out ${i * 0.16}s infinite`,
              }}
            />
          ))}
        </div>
      )}

      <style>{`
        @keyframes boot-dot {
          0%, 80%, 100% { opacity: 0.2; transform: scale(0.8); }
          40% { opacity: 1; transform: scale(1.15); }
        }
      `}</style>
    </div>
  );
};
