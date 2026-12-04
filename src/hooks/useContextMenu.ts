import { useState, useCallback, useEffect } from 'react';

export interface ContextMenuItem {
  label?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  divider?: boolean;
  disabled?: boolean;
  children?: ContextMenuItem[];
}

export function useContextMenu() {
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    items: ContextMenuItem[];
  } | null>(null);

  const open = useCallback((e: React.MouseEvent, items: ContextMenuItem[], placement: 'pointer' | 'below' = 'pointer') => {
    e.preventDefault();
    e.stopPropagation();
    const anchor = e.currentTarget.getBoundingClientRect();
    const x = placement === 'below' ? anchor.left : e.clientX + 4;
    const y = placement === 'below' ? anchor.bottom + 5 : e.clientY + 4;
    setMenu({ x, y, items });
  }, []);

  const close = useCallback(() => setMenu(null), []);

  useEffect(() => {
    if (!menu) return;
    const handler = () => close();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('mousedown', handler);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('mousedown', handler); window.removeEventListener('keydown', escape); };
  }, [menu, close]);

  return { menu, open, close };
}
