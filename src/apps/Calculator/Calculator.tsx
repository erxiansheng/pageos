import React, { useState } from 'react';
import type { AppProps } from '@/types/app.types';

type CalcMode = 'standard' | 'scientific';

const BUTTONS_STD = [
  ['%', 'CE', 'C', '⌫'],
  ['1/x', 'x²', '√x', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['+/-', '0', '.', '='],
];

const SCI_ROW = ['sin', 'cos', 'tan', 'π', 'e', 'log', 'ln', 'xʸ', '(', ')'];

export const Calculator: React.FC<AppProps> = (_props) => {
  const [display, setDisplay] = useState('0');
  const [expr, setExpr] = useState('');
  const [mode, setMode] = useState<CalcMode>('standard');
  const [waitingOperand, setWaitingOperand] = useState(false);

  const handleButton = (btn: string) => {
    if (btn === 'C' || btn === 'CE') { setDisplay('0'); setExpr(''); setWaitingOperand(false); return; }
    if (btn === '⌫') {
      setDisplay(d => d.length > 1 ? d.slice(0, -1) : '0');
      return;
    }
    if (btn === '=') {
      try {
        let e = expr + display;
        e = e.replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, String(Math.PI)).replace(/e(?!\d)/g, String(Math.E));
        // eslint-disable-next-line no-new-func
        const result = new Function('return ' + e)();
        setDisplay(String(parseFloat(result.toFixed(12))));
        setExpr('');
        setWaitingOperand(true);
      } catch { setDisplay('错误'); setExpr(''); }
      return;
    }
    if (['+', '-', '÷', '×'].includes(btn)) {
      setExpr(expr + display + btn);
      setWaitingOperand(true);
      return;
    }
    if (btn === '+/-') { setDisplay(d => d.startsWith('-') ? d.slice(1) : '-' + d); return; }
    if (btn === '%') { setDisplay(d => String(parseFloat(d) / 100)); return; }
    if (btn === '1/x') { setDisplay(d => String(1 / parseFloat(d))); return; }
    if (btn === 'x²') { setDisplay(d => String(parseFloat(d) ** 2)); return; }
    if (btn === '√x') { setDisplay(d => String(Math.sqrt(parseFloat(d)))); return; }
    if (btn === 'sin') { setDisplay(d => String(Math.sin((parseFloat(d) * Math.PI) / 180).toFixed(10))); return; }
    if (btn === 'cos') { setDisplay(d => String(Math.cos((parseFloat(d) * Math.PI) / 180).toFixed(10))); return; }
    if (btn === 'tan') { setDisplay(d => String(Math.tan((parseFloat(d) * Math.PI) / 180).toFixed(10))); return; }
    if (btn === 'log') { setDisplay(d => String(Math.log10(parseFloat(d)).toFixed(10))); return; }
    if (btn === 'ln') { setDisplay(d => String(Math.log(parseFloat(d)).toFixed(10))); return; }
    if (btn === 'π') { setDisplay(String(Math.PI)); setWaitingOperand(true); return; }
    if (btn === 'e') { setDisplay(String(Math.E)); setWaitingOperand(true); return; }
    if (btn === 'xʸ') { setExpr(expr + display + '^'); setWaitingOperand(true); return; }
    if (btn === '(' || btn === ')') { setExpr(e => e + (display !== '0' && !waitingOperand ? display : '') + btn); setDisplay('0'); setWaitingOperand(true); return; }

    // Digit / decimal
    if (display === '0' || waitingOperand) {
      setDisplay(btn === '.' ? '0.' : btn);
      setWaitingOperand(false);
    } else {
      if (btn === '.' && display.includes('.')) return;
      setDisplay(d => d + btn);
    }
  };

  const btnStyle = (btn: string): React.CSSProperties => {
    const isOp = ['+', '-', '÷', '×', '=', 'xʸ'].includes(btn);
    const isFn = ['C', 'CE', '⌫', '%', '1/x', 'x²', '√x'].includes(btn);
    return {
      padding: '14px 0',
      borderRadius: 6,
      border: 'none',
      cursor: 'pointer',
      fontSize: 16,
      fontWeight: 400,
      background: isOp ? (btn === '=' ? 'var(--win-accent)' : 'rgba(0,120,212,0.12)')
        : isFn ? 'rgba(128,128,128,0.12)'
        : 'rgba(255,255,255,0.05)',
      color: isOp ? (btn === '=' ? 'white' : 'var(--win-accent)') : 'var(--win-text)',
      transition: 'background 0.1s',
    };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 12, gap: 6, background: 'var(--win-surface)', color: 'var(--win-text)' }}>
      {/* Mode switch */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
        {(['standard', 'scientific'] as CalcMode[]).map((m) => (
          <button key={m} onClick={() => setMode(m)}
            style={{ padding: '3px 12px', borderRadius: 20, border: 'none', cursor: 'pointer', fontSize: 12,
              background: mode === m ? 'var(--win-accent)' : 'rgba(128,128,128,0.1)',
              color: mode === m ? 'white' : 'var(--win-text)' }}>
            {m === 'standard' ? '标准' : '科学'}
          </button>
        ))}
      </div>

      {/* Expression */}
      <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--win-text-secondary)', minHeight: 18, paddingRight: 4 }}>
        {expr || '\u00a0'}
      </div>

      {/* Display */}
      <div style={{
        textAlign: 'right', fontSize: Math.min(36, 36 - Math.max(0, display.length - 10) * 2),
        fontWeight: 300, padding: '4px', lineHeight: 1.2, wordBreak: 'break-all',
      }}>
        {display}
      </div>

      {/* Scientific extra row */}
      {mode === 'scientific' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
          {SCI_ROW.slice(0, 5).map((b) => (
            <button key={b} onClick={() => handleButton(b)}
              style={{ ...btnStyle(b), padding: '8px 0', fontSize: 12 }}>
              {b}
            </button>
          ))}
          {SCI_ROW.slice(5).map((b) => (
            <button key={b} onClick={() => handleButton(b)}
              style={{ ...btnStyle(b), padding: '8px 0', fontSize: 12 }}>
              {b}
            </button>
          ))}
        </div>
      )}

      {/* Standard buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, flex: 1 }}>
        {BUTTONS_STD.flat().map((btn) => (
          <button
            key={btn}
            onClick={() => handleButton(btn)}
            style={btnStyle(btn)}
            onMouseEnter={(e) => { e.currentTarget.style.filter = 'brightness(0.88)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.filter = ''; }}
          >
            {btn}
          </button>
        ))}
      </div>
    </div>
  );
};
