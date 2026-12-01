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
    // adjust position so menu doesn't go off-screen
    const anchor = e.currentTarget.getBoundingClientRect();
    const x = Math.max(4, Math.min(placement === 'below' ? anchor.left : e.clientX, window.innerWidth - 200));
    const y = placement === 'below' ? anchor.bottom + 5 : Math.max(4, Math.min(e.clientY, window.innerHeight - 48 - items.length * 32));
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
