import { useEffect, useState } from 'react';
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, RefreshCw, Sun } from 'lucide-react';
import { fsApi } from '@/api/fs.api';
import { appIcon } from '@/apps/registry';
import { useOpenApp } from '@/hooks/useOpenApp';
import { fsBus } from '@/lib/fsBus';
import { useFSStore } from '@/store/fs.store';
import { DesktopCalendar } from './DesktopCalendar';

const weatherKey = 'pageos:weather:shanghai';
const weatherUrl = 'https://api.open-meteo.com/v1/forecast?latitude=31.23&longitude=121.47&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FShanghai&forecast_days=1';

type Weather = { temperature: number; code: number; maximum: number; minimum: number; checkedAt: number };

function readWeather(): Weather | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(weatherKey) ?? 'null');
    if (saved && ['temperature', 'code', 'maximum', 'minimum', 'checkedAt'].every(key => Number.isFinite(saved[key]))) return saved;
  } catch { /* weather remains available for manual refresh */ }
}

function conditions(code: number) {
  if (code === 0) return { label: '晴', Icon: Sun };
  if (code <= 3) return { label: '多云', Icon: Cloud };
  if (code <= 48) return { label: '雾', Icon: CloudFog };
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) return { label: '雪', Icon: CloudSnow };
  if (code >= 95) return { label: '雷雨', Icon: CloudLightning };
  return { label: '有雨', Icon: CloudRain };
}

function DesktopWeather() {
  const [weather, setWeather] = useState(readWeather);
  const [refreshing, setRefreshing] = useState(false);
  const [cached, setCached] = useState(true);
  const [failed, setFailed] = useState(false);
  const current = weather && conditions(weather.code);
  const label = refreshing ? '更新中…' : failed ? '更新失败' : weather ? (cached ? '上次天气' : current?.label) : '点击更新天气';

  async function refresh() {
    setRefreshing(true);
    setFailed(false);
    try {
      const result = await fetch(weatherUrl, { signal: AbortSignal.timeout(10_000), credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!result.ok) throw new Error('Weather request failed');
      const data = await result.json();
      const temperature = data.current?.temperature_2m;
      const code = data.current?.weather_code;
      const maximum = data.daily?.temperature_2m_max?.[0];
      const minimum = data.daily?.temperature_2m_min?.[0];
      if (![temperature, code, maximum, minimum].every(Number.isFinite)) throw new Error('Incomplete weather response');
      const next = { temperature, code, maximum, minimum, checkedAt: Date.now() };
      setWeather(next);
      setCached(false);
      try { localStorage.setItem(weatherKey, JSON.stringify(next)); } catch { /* current data can still be viewed */ }
    } catch {
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <section className="desktop-weather" aria-label="上海天气">
      <div className="desktop-weather-head"><strong>上海市</strong><button disabled={refreshing} aria-label="联网更新上海天气" title="通过 Open-Meteo 更新天气" onClick={() => void refresh()}><RefreshCw size={14} /></button></div>
      <div className="desktop-temperature">{weather ? `${Math.round(weather.temperature)}°` : '—°'}</div>
      <div className="desktop-weather-condition" aria-live="polite" title={weather ? new Date(weather.checkedAt).toLocaleString() : undefined}>{current ? <current.Icon size={15} /> : <Cloud size={15} />}<span>{label}</span></div>
      <footer>{weather && <span>高 {Math.round(weather.maximum)}° · 低 {Math.round(weather.minimum)}°</span>}<a href="https://open-meteo.com/" target="_blank" rel="noreferrer" title="天气数据来自 Open-Meteo">Open-Meteo</a></footer>
    </section>
  );
}

function DesktopPhotos() {
  const openApp = useOpenApp();
  const [photo, setPhoto] = useState<{ uuid: string; name: string; mimeType: string; content: string }>();
  useEffect(() => {
    let version = 0;
    const refresh = () => {
      const request = ++version;
      void fsApi.list('/Pictures').then(async files => {
        const image = files.filter(file => file.type === 'file' && file.mimeType.startsWith('image/')).sort((a, b) => b.modifiedAt - a.modifiedAt)[0];
        const content = image && await fsApi.read(image.uuid);
        if (request === version) {
          setPhoto(image && content?.startsWith('data:image/') ? { ...image, content } : undefined);
        }
      }).catch(() => { if (request === version) setPhoto(undefined); });
    };
    refresh();
    const unsubscribeChanges = fsBus.on(path => { if (path === '/Pictures' || path === '*') refresh(); });
    const unsubscribeCache = useFSStore.subscribe((state, previous) => {
      if (state.cache['/Pictures'] !== previous.cache['/Pictures']) refresh();
    });
    return () => { version++; unsubscribeChanges(); unsubscribeCache(); };
  }, []);

  return (
    <button className="desktop-photos" aria-label={photo ? `打开照片 ${photo.name}` : '打开图片文件夹'}
      onClick={() => photo ? openApp('image-viewer', { initialFile: photo }) : openApp('file-explorer', { initialPath: '/Pictures' })}>
      {photo ? <><img className="desktop-photo-preview" src={photo.content} alt="" /><span className="desktop-photo-name">{photo.name}</span></> :
        <>{appIcon('image-viewer')}<span>打开本机照片</span></>}
    </button>
  );
}

export function DesktopWidgets() {
  return (
    <div className="desktop-widgets" aria-label="桌面小组件">
      <DesktopCalendar compact />
      <DesktopWeather />
      <DesktopPhotos />
    </div>
  );
}
