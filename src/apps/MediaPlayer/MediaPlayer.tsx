import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import type { AppProps } from '@/types/app.types';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Repeat, Repeat1, Shuffle,
  Music, Heart, ListMusic, Search,
} from 'lucide-react';
import { fsApi } from '@/api/fs.api';
import type { FSMeta } from '@/types/fs.types';

interface PlaylistItem {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  isVideo: boolean;
  uuid?: string;
}

type Section = 'discover' | 'fav' | 'local';

const ACCENT = '#ff3b68';
const PANEL_BG = 'var(--win-control-bg)';
const SIDEBAR_BG = 'var(--win-surface-2)';

export const MediaPlayer: React.FC<AppProps> = ({ initialFile }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaEl = (): (HTMLAudioElement | HTMLVideoElement | null) =>
    (current?.isVideo ? videoRef.current : audioRef.current);

  const [section, setSection] = useState<Section>('local');
  const [search, setSearch] = useState('');
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem('pageos:music:favs') ?? '[]')); }
    catch { return new Set(); }
  });
  const [musicLib, setMusicLib] = useState<FSMeta[]>([]);
  const [libLoading, setLibLoading] = useState(false);

  const [playlist, setPlaylist] = useState<PlaylistItem[]>(() => {
    if (initialFile?.content) {
      const src = initialFile.content.startsWith('data:')
        ? initialFile.content
        : `data:${initialFile.mimeType ?? 'application/octet-stream'};base64,${initialFile.content.replace(/^data:[^,]+,/, '')}`;
      return [{
        id: 'initial',
        name: initialFile.name ?? '未命名',
        url: src,
        mimeType: initialFile.mimeType ?? 'audio/mpeg',
        isVideo: (initialFile.mimeType ?? '').startsWith('video/'),
      }];
    }
    return [];
  });
  const [currentIdx, setCurrentIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'none' | 'one' | 'all'>('none');

  const current = playlist[currentIdx];
  const isVideo = current?.isVideo ?? false;

  useEffect(() => {
    setLibLoading(true);
    fsApi.list('/Music').then(items => {
      setMusicLib(items.filter(i => i.type === 'file' && (i.mimeType.startsWith('audio/') || i.mimeType.startsWith('video/'))));
      setLibLoading(false);
    });
  }, []);

  useEffect(() => {
    localStorage.setItem('pageos:music:favs', JSON.stringify(Array.from(favorites)));
  }, [favorites]);

  useEffect(() => {
    const el = mediaEl();
    if (current && el) {
      el.src = current.url;
      el.load();
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx, current?.isVideo]);

  useEffect(() => {
    const el = mediaEl();
    if (el) {
      el.volume = volume;
      el.muted = muted;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume, muted, current?.isVideo]);

  const playFromLib = async (meta: FSMeta) => {
    const content = await fsApi.read(meta.uuid);
    if (!content) return;
    const url = content.startsWith('data:') ? content : `data:${meta.mimeType};base64,${content}`;
    const item: PlaylistItem = {
      id: meta.uuid, uuid: meta.uuid, name: meta.name, url,
      mimeType: meta.mimeType, isVideo: meta.mimeType.startsWith('video/'),
    };
    setPlaylist(prev => {
      const existing = prev.findIndex(p => p.id === meta.uuid);
      if (existing >= 0) { setCurrentIdx(existing); return prev; }
      const next = [...prev, item];
      setCurrentIdx(next.length - 1);
      return next;
    });
  };

  const togglePlay = () => {
    const el = mediaEl();
    if (!el || !current) return;
    if (playing) { el.pause(); setPlaying(false); }
    else { el.play(); setPlaying(true); }
  };

  const playNext = useCallback(() => {
    if (playlist.length === 0) return;
    if (shuffle) setCurrentIdx(Math.floor(Math.random() * playlist.length));
    else {
      const next = currentIdx + 1;
      if (next >= playlist.length) { if (repeat === 'all') setCurrentIdx(0); else setPlaying(false); }
      else setCurrentIdx(next);
    }
  }, [playlist.length, currentIdx, shuffle, repeat]);

  const playPrev = () => {
    if (playlist.length === 0) return;
    const el = mediaEl();
    if (el && el.currentTime > 3) { el.currentTime = 0; return; }
    setCurrentIdx(idx => (idx === 0 ? playlist.length - 1 : idx - 1));
  };

  const onEnded = () => {
    const el = mediaEl();
    if (repeat === 'one' && el) { el.currentTime = 0; el.play(); return; }
    playNext();
  };

  const fmt = (s: number) => {
    if (!isFinite(s)) return '00:00';
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const toggleFav = (id: string) => {
    setFavorites(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  };

  const cycleRepeat = () => setRepeat(r => r === 'none' ? 'all' : r === 'all' ? 'one' : 'none');

  const filtered = useMemo(() => {
    let list: { id: string; name: string; meta?: FSMeta }[] = [];
    if (section === 'local') list = musicLib.map(m => ({ id: m.uuid, name: m.name, meta: m }));
    else if (section === 'fav') list = musicLib.filter(m => favorites.has(m.uuid)).map(m => ({ id: m.uuid, name: m.name, meta: m }));
    else list = playlist.map(p => ({ id: p.id, name: p.name }));
    if (search) list = list.filter(i => i.name.toLowerCase().includes(search.toLowerCase()));
    return list;
  }, [section, musicLib, favorites, playlist, search]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: PANEL_BG, color: 'var(--win-text)', fontSize: 13 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'linear-gradient(90deg, #111827 0%, #1f2937 58%, #2b1722 100%)', color: 'white', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <Music size={18} />
        <span style={{ fontWeight: 600, fontSize: 14 }}>云音乐</span>
        <div style={{ display: 'flex', alignItems: 'center', maxWidth: 280, marginLeft: 12,
          background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 14, padding: '4px 10px' }}>
          <Search size={12} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索歌曲"
            style={{ background: 'transparent', border: 'none', outline: 'none', color: 'white', marginLeft: 6, fontSize: 12 }} />
        </div>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, opacity: 0.85 }}>媒体来源：文件管理器 /Music</span>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <div style={{ width: 190, background: SIDEBAR_BG, padding: 10, display: 'flex', flexDirection: 'column', gap: 3, borderRight: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ fontSize: 10, color: 'var(--win-text-secondary)', padding: '6px 10px 4px' }}>推荐</div>
          <SideItem label="发现音乐" icon={<Music size={14} />} active={section === 'discover'} onClick={() => setSection('discover')} />
          <div style={{ fontSize: 10, color: 'var(--win-text-secondary)', padding: '12px 10px 4px' }}>我的音乐</div>
          <SideItem label={`本地音乐 (${musicLib.length})`} icon={<ListMusic size={14} />} active={section === 'local'} onClick={() => setSection('local')} />
          <SideItem label={`我喜欢 (${favorites.size})`} icon={<Heart size={14} />} active={section === 'fav'} onClick={() => setSection('fav')} />
          <div style={{ fontSize: 10, color: 'var(--win-text-secondary)', padding: '12px 10px 4px' }}>当前播放</div>
          <SideItem label={`播放队列 (${playlist.length})`} icon={<ListMusic size={14} />} active={false} onClick={() => {}} />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--win-control-bg)' }}>
          <div style={{ padding: '16px 22px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)', background: 'var(--win-surface-2)' }}>
            <div style={{ fontSize: 18, fontWeight: 600, color: 'white' }}>
              {section === 'discover' ? '发现音乐' : section === 'fav' ? '我喜欢的音乐' : '本地音乐'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--win-text-secondary)', marginTop: 4 }}>
              {section === 'discover' ? '请在文件管理器上传歌曲到 /Music 文件夹，然后从「本地音乐」播放' : `共 ${filtered.length} 首`}
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {libLoading && section !== 'discover' && (<div style={{ textAlign: 'center', padding: 24, color: 'var(--win-text-secondary)' }}>加载中…</div>)}
            {!libLoading && filtered.length === 0 && (
              <div style={{ textAlign: 'center', padding: 40, color: 'var(--win-text-secondary)' }}>{section === 'discover' ? '暂无推荐内容' : '列表为空'}</div>
            )}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <tbody>
                {filtered.map((row, idx) => {
                  const isCurrent = !!current && (current.uuid === row.id || current.id === row.id);
                  return (
                    <tr key={row.id}
                      onClick={() => {
                        if (row.meta) { playFromLib(row.meta); return; }
                        const i = playlist.findIndex(p => p.id === row.id);
                        if (i >= 0) {
                          if (i === currentIdx) togglePlay();
                          else setCurrentIdx(i);
                        }
                      }}
                      style={{ cursor: 'pointer', background: isCurrent ? 'rgba(255,59,104,0.16)' : (idx % 2 ? 'rgba(255,255,255,0.025)' : 'transparent'), transition: 'background 0.12s ease' }}>
                      <td style={{ padding: '6px 10px', width: 32, color: 'var(--win-text-secondary)', textAlign: 'center' }}>{(idx + 1).toString().padStart(2, '0')}</td>
                      <td style={{ padding: '6px 4px', width: 24 }}>
                        <Heart size={12}
                          fill={favorites.has(row.id) ? ACCENT : 'none'}
                          color={favorites.has(row.id) ? ACCENT : 'var(--win-text-secondary)'}
                          onClick={(e) => { e.stopPropagation(); toggleFav(row.id); }}
                          style={{ cursor: 'pointer' }} />
                      </td>
                      <td style={{ padding: '7px 10px', color: isCurrent ? 'var(--win-danger-text)' : 'var(--win-text)' }}>{row.name}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Always-mounted audio so currentIdx changes drive playback even before the cover panel renders */}
        <audio ref={audioRef} style={{ display: 'none' }}
          onTimeUpdate={() => { const el = audioRef.current; if (el && !current?.isVideo) setCurrentTime(el.currentTime); }}
          onDurationChange={() => { const el = audioRef.current; if (el && !current?.isVideo) setDuration(el.duration); }}
          onPlay={() => { if (!current?.isVideo) setPlaying(true); }}
          onPause={() => { if (!current?.isVideo) setPlaying(false); }}
          onEnded={() => { if (!current?.isVideo) onEnded(); }} />

        {current && (
          <div style={{ width: 252, background: 'var(--win-control-bg)', padding: 18, borderLeft: '1px solid rgba(255,255,255,0.06)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            {isVideo ? (
              <video ref={videoRef} style={{ width: '100%', borderRadius: 6 }}
                onTimeUpdate={() => setCurrentTime(videoRef.current!.currentTime)}
                onDurationChange={() => setDuration(videoRef.current!.duration)}
                onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={onEnded} />
            ) : (
              <>
                <div style={{ width: 184, height: 184, borderRadius: '50%',
                  background: `radial-gradient(circle at 50% 50%, #4b5563 0%, #20222a 66%, #08090d 100%)`,
                  border: '12px solid #0a0a0a', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 14px 34px rgba(0,0,0,0.58), 0 0 0 1px rgba(255,255,255,0.05)', animation: playing ? 'mp-spin 12s linear infinite' : 'none' }}>
                  <div style={{ width: 44, height: 44, borderRadius: '50%', background: ACCENT,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 18 }}>♪</div>
                </div>
                <style>{`@keyframes mp-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
              </>
            )}
            <div style={{ textAlign: 'center', width: '100%' }}>
              <div style={{ fontSize: 13, color: 'white', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{current.name}</div>
              <div style={{ fontSize: 10, color: 'var(--win-text-secondary)', marginTop: 4 }}>本地媒体</div>
            </div>
          </div>
        )}
      </div>

      <div style={{ padding: '10px 16px', background: 'var(--win-control-bg)', borderTop: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 -8px 24px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 10, color: 'var(--win-text-secondary)', minWidth: 40, textAlign: 'right' }}>{fmt(currentTime)}</span>
          <input type="range" min={0} max={duration || 100} value={currentTime} step={0.1}
            onChange={(e) => { const t = parseFloat(e.target.value); setCurrentTime(t); const el = mediaEl(); if (el) el.currentTime = t; }}
            style={{ flex: 1, accentColor: ACCENT }} disabled={!current} />
          <span style={{ fontSize: 10, color: 'var(--win-text-secondary)', minWidth: 40 }}>{fmt(duration)}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 200, fontSize: 12, color: 'var(--win-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {current?.name ?? '尚未选择歌曲'}
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
            <button onClick={() => setShuffle(s => !s)} title="随机播放" className="app-icon-btn"
              style={{ color: shuffle ? ACCENT : 'var(--win-text-secondary)' }}>
              <Shuffle size={16} />
            </button>
            <button onClick={playPrev} disabled={!current} className="app-icon-btn" style={{ color: 'var(--win-text)' }}>
              <SkipBack size={20} />
            </button>
            <button onClick={togglePlay} disabled={!current} style={{
              width: 38, height: 38, borderRadius: 19, background: ACCENT, border: 'none', color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: current ? 'pointer' : 'not-allowed', opacity: current ? 1 : 0.5,
              transition: 'transform 0.08s, filter 0.12s',
            }}
            onMouseEnter={(e) => { if (current) (e.currentTarget as HTMLButtonElement).style.filter = 'brightness(1.1)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.filter = ''; }}>
              {playing ? <Pause size={16} /> : <Play size={16} style={{ marginLeft: 1 }} />}
            </button>
            <button onClick={playNext} disabled={!current} className="app-icon-btn" style={{ color: 'var(--win-text)' }}>
              <SkipForward size={20} />
            </button>
            <button onClick={cycleRepeat} title={`重复：${repeat}`} className="app-icon-btn"
              style={{ color: repeat !== 'none' ? ACCENT : 'var(--win-text-secondary)' }}>
              {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
            </button>
          </div>
          <div style={{ width: 200, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
            <button onClick={() => setMuted(m => !m)} className="app-icon-btn" style={{ color: 'var(--win-text-secondary)' }}>
              {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume}
              onChange={(e) => { setVolume(parseFloat(e.target.value)); setMuted(false); }}
              style={{ width: 90, accentColor: ACCENT }} />
          </div>
        </div>
      </div>
    </div>
  );
};

const SideItem: React.FC<{ label: string; icon: React.ReactNode; active: boolean; onClick: () => void }> = ({ label, icon, active, onClick }) => (
  <button onClick={onClick} style={{
    display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 6,
    background: active ? 'rgba(255,59,104,0.18)' : 'transparent', color: 'var(--win-text)',
    border: 'none', cursor: 'pointer', fontSize: 12, textAlign: 'left',
    transition: 'background 0.12s, color 0.12s',
  }}
  onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.08)'; }}
  onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
  >{icon}<span>{label}</span></button>
);
