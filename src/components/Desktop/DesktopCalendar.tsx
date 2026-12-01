import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function DesktopCalendar({ compact = false }: { compact?: boolean }) {
  const [today, setToday] = useState(() => new Date());
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const month = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const first = compact ? month.getDay() : (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return (
    <section className={`desktop-calendar${compact ? ' compact' : ''}`} aria-label="日历">
      <div className="desktop-calendar-head">
        <button className="calendar-current" onClick={() => setOffset(0)} title="返回今天">
          {new Intl.DateTimeFormat('zh-CN', { year: compact ? undefined : 'numeric', month: 'long' }).format(month)}
        </button>
        <button aria-label="上个月" onClick={() => setOffset(value => value - 1)}><ChevronLeft size={14} /></button>
        <button aria-label="下个月" onClick={() => setOffset(value => value + 1)}><ChevronRight size={14} /></button>
      </div>
      <div className="desktop-calendar-days">
        {(compact ? '日一二三四五六' : '一二三四五六日').split('').map(day => <span key={day} className="calendar-weekday">{day}</span>)}
        {Array.from({ length: first + days }, (_, index) => {
          const day = index - first + 1;
          return <span key={index} aria-current={offset === 0 && day === today.getDate() ? 'date' : undefined}>{day > 0 ? day : ''}</span>;
        })}
      </div>
    </section>
  );
}
