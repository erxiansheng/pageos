import { useRef, useCallback } from 'react';

interface DragOptions {
  onMove: (dx: number, dy: number) => void;
  onEnd?: () => void;
}

export function useDrag({ onMove, onEnd }: DragOptions) {
  const lastPos = useRef<{ x: number; y: number } | null>(null);

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      lastPos.current = { x: e.clientX, y: e.clientY };

      const handleMove = (ev: MouseEvent) => {
        if (!lastPos.current) return;
        const dx = ev.clientX - lastPos.current.x;
        const dy = ev.clientY - lastPos.current.y;
        lastPos.current = { x: ev.clientX, y: ev.clientY };
        onMove(dx, dy);
      };

      const handleUp = () => {
        lastPos.current = null;
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
        onEnd?.();
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    },
    [onMove, onEnd]
  );

  return { onMouseDown };
}
