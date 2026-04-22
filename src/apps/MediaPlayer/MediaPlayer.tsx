import React, { useRef, useState, useEffect, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Repeat, Shuffle,
  Upload, Music, Trash2, ListMusic,
} from 'lucide-react';

interface PlaylistItem {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  isVideo: boolean;
  /** Object URL or data URL — needs revocation on remove if blob: */
  cleanup?: () => void;
}

export const MediaPlayer: React.FC<AppProps> = ({ initialFile }) => {
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
  const [showPlaylist, setShowPlaylist] = useState(false);

  const current = playlist[currentIdx];
  const isVideo = current?.isVideo ?? false;

  // Cleanup blob URLs on unmount
  useEffect(() => () => {
    playlist.forEach(p => p.cleanup?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload media when current changes
  useEffect(() => {
    if (current && mediaRef.current) {
      mediaRef.current.src = current.url;
      mediaRef.current.load();
      if (playing) {
        mediaRef.current.play().catch(() => setPlaying(false));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx]);

  const handleUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const items: PlaylistItem[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('audio/') && !file.type.startsWith('video/')) continue;
      const url = URL.createObjectURL(file);
      items.push({
        id: crypto.randomUUID(),
        name: file.name,
        url,
        mimeType: file.type,
        isVideo: file.type.startsWith('video/'),
        cleanup: () => URL.revokeObjectURL(url),
      });
    }
    if (items.length === 0) {
      alert('请选择音频或视频文件');
      return;
    }
    setPlaylist(prev => {
      const wasEmpty = prev.length === 0;
      const next = [...prev, ...items];
      if (wasEmpty) setCurrentIdx(0);
      return next;
    });
  };

  const removeItem = (id: string) => {
    setPlaylist(prev => {
      const idx = prev.findIndex(p => p.id === id);
      if (idx < 0) return prev;
      prev[idx].cleanup?.();
      const next = prev.filter(p => p.id !== id);
      if (idx <= currentIdx && currentIdx > 0) {
        setCurrentIdx(currentIdx - 1);
      } else if (next.length === 0) {
        setCurrentIdx(0);
        setPlaying(false);
      }
      return next;
    });
  };

  const togglePlay = () => {
    if (!mediaRef.current || !current) return;
    if (playing) { mediaRef.current.pause(); setPlaying(false); }
    else { mediaRef.current.play(); setPlaying(true); }
  };

  const playNext = useCallback(() => {
    if (playlist.length === 0) return;
    if (shuffle) {
      const next = Math.floor(Math.random() * playlist.length);
      setCurrentIdx(next);
    } else {
      const next = currentIdx + 1;
      if (next >= playlist.length) {
        if (repeat === 'all') setCurrentIdx(0);
        else setPlaying(false);
      } else {
        setCurrentIdx(next);
      }
    }
  }, [playlist.length, currentIdx, shuffle, repeat]);

  const playPrev = () => {
    if (playlist.length === 0) return;
    if (mediaRef.current && mediaRef.current.currentTime > 3) {
      mediaRef.current.currentTime = 0;
      return;
    }
    setCurrentIdx(idx => (idx === 0 ? playlist.length - 1 : idx - 1));
  };

  const onEnded = () => {
    if (repeat === 'one' && mediaRef.current) {
      mediaRef.current.currentTime = 0;
      mediaRef.current.play();
      return;
    }
    playNext();
  };

  const fmt = (s: number) => {
    if (!isFinite(s)) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const cycleRepeat = () => {
    setRepeat(r => r === 'none' ? 'all' : r === 'all' ? 'one' : 'none');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#111', color: 'white' }}>
      {/* Top toolbar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px',
        background: 'rgba(0,0,0,0.6)', borderBottom: '1px solid rgba(255,255,255,0.08)',
      }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,video/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => handleUpload(e.target.files)}
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: '#1db954', border: 'none', color: 'white',
            padding: '4px 10px', borderRadius: 4, cursor: 'pointer', fontSize: 12,
          }}
        >
          <Upload size={12} /> 上传本地音乐/视频
        </button>
        <button
          onClick={() => setShowPlaylist(v => !v)}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: showPlaylist ? 'rgba(29,185,84,0.3)' : 'rgba(255,255,255,0.1)',
            border: 'none', color: 'white',
            padding: '4px 10px', borderRadius: 4, cursor: 'pointer', fontSize: 12,
          }}
        >
          <ListMusic size={12} /> 播放列表 ({playlist.length})
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, opacity: 0.7 }}>
          {current ? `正在播放：${current.name}` : '未播放'}
        </span>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Media area */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
          {!current ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, color: 'rgba(255,255,255,0.6)' }}>
              <Music size={64} strokeWidth={1} />
              <span>暂无媒体，请上传音乐或视频</span>
              <button
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: '#1db954', border: 'none', color: 'white',
                  padding: '8px 20px', borderRadius: 20, cursor: 'pointer', fontSize: 13,
                }}
              >
                <Upload size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
                选择文件
              </button>
            </div>
          ) : isVideo ? (
            <video
              ref={mediaRef as React.RefObject<HTMLVideoElement>}
              style={{ maxWidth: '100%', maxHeight: '100%' }}
              onTimeUpdate={() => setCurrentTime(mediaRef.current!.currentTime)}
              onDurationChange={() => setDuration(mediaRef.current!.duration)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={onEnded}
            />
          ) : (
            <>
              <audio
                ref={mediaRef as React.RefObject<HTMLAudioElement>}
                onTimeUpdate={() => setCurrentTime(mediaRef.current!.currentTime)}
                onDurationChange={() => setDuration(mediaRef.current!.duration)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={onEnded}
              />
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
                <div style={{
                  width: 160, height: 160, borderRadius: 80,
                  background: 'linear-gradient(135deg, #1db954, #1565c0)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 64, boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                  animation: playing ? 'spin 8s linear infinite' : 'none',
                }}>🎵</div>
                <div style={{ textAlign: 'center', maxWidth: 320 }}>
                  <div style={{ fontSize: 18, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{current.name}</div>
                </div>
              </div>
              <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
            </>
          )}
        </div>

        {/* Playlist sidebar */}
        {showPlaylist && (
          <div style={{
            width: 260, background: '#181818',
            borderLeft: '1px solid rgba(255,255,255,0.08)',
            display: 'flex', flexDirection: 'column',
          }}>
            <div style={{ padding: '8px 10px', fontSize: 12, fontWeight: 600, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              播放列表 · {playlist.length} 项
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {playlist.length === 0 && (
                <div style={{ padding: 16, fontSize: 12, color: 'rgba(255,255,255,0.5)', textAlign: 'center' }}>
                  列表为空
                </div>
              )}
              {playlist.map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => { setCurrentIdx(idx); setPlaying(true); }}
                  style={{
                    padding: '8px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                    background: idx === currentIdx ? 'rgba(29,185,84,0.15)' : 'transparent',
                    borderLeft: idx === currentIdx ? '3px solid #1db954' : '3px solid transparent',
                    fontSize: 12,
                  }}
                  onMouseEnter={(e) => { if (idx !== currentIdx) e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
                  onMouseLeave={(e) => { if (idx !== currentIdx) e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ width: 16, textAlign: 'center', opacity: 0.6 }}>{item.isVideo ? '🎬' : '🎵'}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); removeItem(item.id); }}
                    title="移除"
                    style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', padding: 2 }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      <div style={{ padding: '12px 20px', background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)' }}>
        <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, opacity: 0.7, minWidth: 36 }}>{fmt(currentTime)}</span>
          <input
            type="range" min={0} max={duration || 100} value={currentTime} step={0.1}
            onChange={(e) => {
              const t = parseFloat(e.target.value);
              setCurrentTime(t);
              if (mediaRef.current) mediaRef.current.currentTime = t;
            }}
            style={{ flex: 1, accentColor: '#1db954' }}
            disabled={!current}
          />
          <span style={{ fontSize: 11, opacity: 0.7, minWidth: 36 }}>{fmt(duration)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
          <button
            onClick={() => setShuffle(s => !s)}
            title="随机"
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: shuffle ? '#1db954' : 'rgba(255,255,255,0.6)' }}
          >
            <Shuffle size={18} />
          </button>
          <button onClick={playPrev} disabled={!current}
            style={{ background: 'transparent', border: 'none', cursor: current ? 'pointer' : 'not-allowed', color: 'white', opacity: current ? 1 : 0.3 }}>
            <SkipBack size={20} />
          </button>
          <button
            onClick={togglePlay}
            disabled={!current}
            style={{
              width: 48, height: 48, borderRadius: 24,
              background: 'white', border: 'none',
              cursor: current ? 'pointer' : 'not-allowed', opacity: current ? 1 : 0.3,
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'black',
            }}
          >
            {playing ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}
          </button>
          <button onClick={playNext} disabled={!current}
            style={{ background: 'transparent', border: 'none', cursor: current ? 'pointer' : 'not-allowed', color: 'white', opacity: current ? 1 : 0.3 }}>
            <SkipForward size={20} />
          </button>
          <button onClick={cycleRepeat}
            title={`重复：${repeat === 'none' ? '关闭' : repeat === 'all' ? '全部' : '单曲'}`}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: repeat !== 'none' ? '#1db954' : 'rgba(255,255,255,0.6)', position: 'relative' }}>
            <Repeat size={18} />
            {repeat === 'one' && (
              <span style={{ position: 'absolute', top: -2, right: -4, fontSize: 9, fontWeight: 700 }}>1</span>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
          <button onClick={() => { setMuted(!muted); if (mediaRef.current) mediaRef.current.muted = !muted; }}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white' }}>
            {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range" min={0} max={1} value={volume} step={0.01}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setVolume(v);
              if (mediaRef.current) { mediaRef.current.volume = v; }
            }}
            style={{ width: 80, accentColor: 'white' }}
          />
        </div>
      </div>
    </div>
  );
};
