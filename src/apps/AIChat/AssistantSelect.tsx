import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

type Option<T> = { value: T; label: string; detail?: string };

export function AssistantSelect<T extends string>({ label, value, options, onSelect, disabled, above }: {
  label: string;
  value?: T;
  options: readonly Option<T>[];
  onSelect: (value: T) => void;
  disabled?: boolean;
  above?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options.find(option => option.value === value);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    (menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ??
      menu.current?.querySelector('button'))?.focus();
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className={`assistant-select${above ? ' above' : ''}`} ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.stopPropagation();
        close();
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      const items = Array.from(menu.current?.querySelectorAll('button') ?? []);
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
        (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }}>
    <button ref={trigger} type="button" className="assistant-select-trigger" disabled={disabled}
      aria-label={label + '：' + (selected?.label ?? '请选择')} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => open ? close() : setOpen(true)}>
      <span>{selected?.label ?? label}</span><ChevronDown size={13} />
    </button>
    {open && <div className="assistant-select-menu" id={id} role="menu" aria-label={label} ref={menu}>
      {options.map(option => <button key={option.value} type="button" role="menuitemradio" aria-checked={option.value === value}
        tabIndex={-1} onClick={() => { close(); onSelect(option.value); }}>
        <span>{option.label}{option.detail && <small>{option.detail}</small>}</span>
        {option.value === value && <Check size={14} />}
      </button>)}
    </div>}
  </div>;
}
