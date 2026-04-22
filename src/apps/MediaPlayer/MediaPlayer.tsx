import React, { useRef, useState, useEffect } from 'react';
import type { AppProps } from '@/types/app.types';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Repeat, Shuffle,
} from 'lucide-react';

export const MediaPlayer: React.FC<AppProps> = ({ initialFile }) => {
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  const isVideo = initialFile?.mimeType?.startsWith('video/');
  const src = initialFile?.content?.startsWith('data:')
    ? initialFile.content
    : initialFile?.content
      ? `data:${initialFile.mimeType};base64,${initialFile.content.replace(/^data:[^,]+,/, '')}`
      : undefined;

  useEffect(() => {
    if (src && mediaRef.current) {
      mediaRef.current.src = src;
      mediaRef.current.load();
    }
  }, [src]);

  const togglePlay = () => {
    if (!mediaRef.current) return;
    if (playing) { mediaRef.current.pause(); setPlaying(false); }
    else { mediaRef.current.play(); setPlaying(true); }
  };

  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  if (!initialFile) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--win-text-secondary)', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 48 }}>🎵</span>
        <span>未选择媒体文件</span>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#111', color: 'white' }}>
      {/* Video/cover area */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
        {isVideo ? (
          <video
            ref={mediaRef as React.RefObject<HTMLVideoElement>}
            style={{ maxWidth: '100%', maxHeight: '100%' }}
            onTimeUpdate={() => setCurrentTime(mediaRef.current!.currentTime)}
            onDurationChange={() => setDuration(mediaRef.current!.duration)}
            onEnded={() => setPlaying(false)}
          />
        ) : (
          <>
            <audio
              ref={mediaRef as React.RefObject<HTMLAudioElement>}
              onTimeUpdate={() => setCurrentTime(mediaRef.current!.currentTime)}
              onDurationChange={() => setDuration(mediaRef.current!.duration)}
              onEnded={() => setPlaying(false)}
            />
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
              <div style={{
                width: 160, height: 160, borderRadius: 80,
                background: 'linear-gradient(135deg, #1db954, #1565c0)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 64, boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                animation: playing ? 'spin 8s linear infinite' : 'none',
              }}>🎵</div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 500 }}>{initialFile.name}</div>
              </div>
            </div>
            <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
          </>
        )}
      </div>

      {/* Controls */}
      <div style={{ padding: '12px 20px', background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)' }}>
        {/* Progress bar */}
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
          />
          <span style={{ fontSize: 11, opacity: 0.7, minWidth: 36 }}>{fmt(duration)}</span>
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
          <button style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.6)' }}>
            <Shuffle size={18} />
          </button>
          <button onClick={() => { if (mediaRef.current) { mediaRef.current.currentTime = 0; } }}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white' }}>
            <SkipBack size={20} />
          </button>
          <button
            onClick={togglePlay}
            style={{
              width: 48, height: 48, borderRadius: 24,
              background: 'white', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'black',
            }}
          >
            {playing ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}
          </button>
          <button style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'white' }}>
            <SkipForward size={20} />
          </button>
          <button style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.6)' }}>
            <Repeat size={18} />
          </button>
        </div>

        {/* Volume */}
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
