import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';

type ModalKind = 'alert' | 'confirm' | 'prompt';
interface ModalSpec {
  id: string;
  kind: ModalKind;
  title?: string;
  message: React.ReactNode;
  defaultValue?: string;
  placeholder?: string;
  okText?: string;
  cancelText?: string;
  danger?: boolean;
  resolve: (value: unknown) => void;
}

interface ModalApi {
  alert: (message: React.ReactNode, opts?: Partial<Omit<ModalSpec, 'id' | 'kind' | 'message' | 'resolve'>>) => Promise<void>;
  confirm: (message: React.ReactNode, opts?: Partial<Omit<ModalSpec, 'id' | 'kind' | 'message' | 'resolve'>>) => Promise<boolean>;
  prompt: (message: React.ReactNode, defaultValue?: string, opts?: Partial<Omit<ModalSpec, 'id' | 'kind' | 'message' | 'resolve' | 'defaultValue'>>) => Promise<string | null>;
}

const ModalContext = createContext<ModalApi | null>(null);

let bridge: ModalApi | null = null;
/** Use anywhere outside React tree (e.g. inside non-component closures). */
export const modal: ModalApi = {
  alert: (m, o) => bridge?.alert(m, o) ?? Promise.resolve(),
  confirm: (m, o) => bridge?.confirm(m, o) ?? Promise.resolve(false),
  prompt: (m, d, o) => bridge?.prompt(m, d, o) ?? Promise.resolve(null),
};

export const useModal = () => {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error('useModal must be used inside <ModalProvider>');
  return ctx;
};

export const ModalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [stack, setStack] = useState<ModalSpec[]>([]);

  const push = useCallback(<T,>(spec: Omit<ModalSpec, 'id' | 'resolve'>): Promise<T> =>
    new Promise<T>((resolve) => {
      const id = crypto.randomUUID();
      setStack((s) => [...s, { ...spec, id, resolve: resolve as (v: unknown) => void }]);
    }), []);

  const close = useCallback((id: string, value: unknown) => {
    setStack((s) => {
      const t = s.find((x) => x.id === id);
      t?.resolve(value);
      return s.filter((x) => x.id !== id);
    });
  }, []);

  const api: ModalApi = {
    alert: (message, opts) => push<void>({ kind: 'alert', message, ...opts }),
    confirm: (message, opts) => push<boolean>({ kind: 'confirm', message, ...opts }),
    prompt: (message, defaultValue, opts) => push<string | null>({ kind: 'prompt', message, defaultValue, ...opts }),
  };
  bridge = api;

  return (
    <ModalContext.Provider value={api}>
      {children}
      {stack.map((m) => (
        <ModalDialog key={m.id} spec={m} onClose={(v) => close(m.id, v)} />
      ))}
    </ModalContext.Provider>
  );
};

const ModalDialog: React.FC<{ spec: ModalSpec; onClose: (v: unknown) => void }> = ({ spec, onClose }) => {
  const [value, setValue] = useState(spec.defaultValue ?? '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose(spec.kind === 'alert' ? undefined : spec.kind === 'confirm' ? false : null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onOk = () => {
    if (spec.kind === 'prompt') onClose(value);
    else if (spec.kind === 'confirm') onClose(true);
    else onClose(undefined);
  };

  const onCancel = () => {
    if (spec.kind === 'confirm') onClose(false);
    else if (spec.kind === 'prompt') onClose(null);
    else onClose(undefined);
  };

  return (
    <div className="dasbos-modal-overlay" role="dialog" aria-modal="true">
      <div className="dasbos-modal" onMouseDown={(e) => e.stopPropagation()}>
        {spec.title && <div className="dasbos-modal-title">{spec.title}</div>}
        <div className="dasbos-modal-body">{spec.message}</div>
        {spec.kind === 'prompt' && (
          <input
            ref={inputRef}
            type="text"
            value={value}
            placeholder={spec.placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') onOk(); }}
            className="dasbos-modal-input"
          />
        )}
        <div className="dasbos-modal-actions">
          {spec.kind !== 'alert' && (
            <button className="dasbos-modal-btn" onClick={onCancel}>
              {spec.cancelText ?? '取消'}
            </button>
          )}
          <button className={`dasbos-modal-btn primary${spec.danger ? ' danger' : ''}`} onClick={onOk}>
            {spec.okText ?? '确定'}
          </button>
        </div>
      </div>
    </div>
  );
};
