import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';

interface TermLine {
  type: 'cmd' | 'out' | 'err';
  text: string;
}

const BANNER = [
  'PageOS Terminal v1.0',
  'Type "help" for a list of commands.',
  '',
];

export const Terminal: React.FC<AppProps> = (_props) => {
  const [lines, setLines] = useState<TermLine[]>(BANNER.map(t => ({ type: 'out', text: t })));
  const [input, setInput] = useState('');
  const [cwd, setCwd] = useState('/');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView(); }, [lines]);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const appendOut = useCallback((text: string) => {
    setLines(l => [...l, { type: 'out', text }]);
  }, []);

  const appendErr = useCallback((text: string) => {
    setLines(l => [...l, { type: 'err', text }]);
  }, []);

  const resolvePath = useCallback((path: string, base: string): string => {
    if (path.startsWith('/')) return path.replace(/\/+$/, '') || '/';
    const parts = base.split('/').filter(Boolean);
    for (const p of path.split('/')) {
      if (p === '..') parts.pop();
      else if (p && p !== '.') parts.push(p);
    }
    return '/' + parts.join('/');
  }, []);

  const execCommand = useCallback(async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    setLines(l => [...l, { type: 'cmd', text: `${cwd} $ ${trimmed}` }]);
    setHistory(h => [trimmed, ...h.slice(0, 49)]);
    setHistIdx(-1);

    const [cmd, ...args] = trimmed.split(/\s+/);

    switch (cmd) {
      case 'help':
        [
          'ls [path]        列出目录内容',
          'cd <path>        切换目录',
          'pwd              显示当前路径',
          'cat <file>       读取文件内容',
          'mkdir <name>     创建文件夹',
          'touch <name>     创建空文件',
          'rm <file>        删除文件或目录',
          'clear            清屏',
          'echo <text>      打印文字',
          'help             显示帮助',
        ].forEach(appendOut);
        break;

      case 'clear':
        setLines([]);
        break;

      case 'pwd':
        appendOut(cwd);
        break;

      case 'echo':
        appendOut(args.join(' '));
        break;

      case 'ls': {
        const target = args[0] ? resolvePath(args[0], cwd) : cwd;
        try {
          const items = await fsApi.list(target);
          if (items.length === 0) { appendOut('(空目录)'); break; }
          items.forEach(item => {
            const marker = item.type === 'directory' ? '/' : '';
            const size = item.type === 'file' ? ` (${formatSize(item.size ?? 0)})` : '';
            appendOut(`${item.name}${marker}${size}`);
          });
        } catch (e) {
          appendErr(`ls: ${target}: 访问失败`);
        }
        break;
      }

      case 'cd': {
        const target = args[0] ? resolvePath(args[0], cwd) : '/';
        try {
          // verify exists by listing
          await fsApi.list(target);
          setCwd(target);
        } catch {
          appendErr(`cd: ${target}: 目录不存在`);
        }
        break;
      }

      case 'cat': {
        if (!args[0]) { appendErr('cat: 缺少文件名'); break; }
        // Need to find uuid by name in current dir
        try {
          const items = await fsApi.list(cwd);
          const file = items.find(i => i.name === args[0] && i.type === 'file');
          if (!file) { appendErr(`cat: ${args[0]}: 文件不存在`); break; }
          const content = await fsApi.read(file.uuid);
          // Handle data URLs
          if (!content) { appendOut('[空文件]'); break; }
          if (content.startsWith('data:')) {
            appendOut('[二进制文件 - 无法显示]');
          } else {
            content.split('\n').forEach(line => appendOut(line));
          }
        } catch {
          appendErr(`cat: ${args[0]}: 读取失败`);
        }
        break;
      }

      case 'mkdir': {
        if (!args[0]) { appendErr('mkdir: 缺少目录名'); break; }
        try {
          await fsApi.create(cwd, args[0], 'directory');
          appendOut(`已创建目录: ${args[0]}`);
        } catch {
          appendErr(`mkdir: ${args[0]}: 创建失败`);
        }
        break;
      }

      case 'touch': {
        if (!args[0]) { appendErr('touch: 缺少文件名'); break; }
        try {
          await fsApi.create(cwd, args[0], 'file');
          appendOut(`已创建: ${args[0]}`);
        } catch {
          appendErr(`touch: ${args[0]}: 创建失败`);
        }
        break;
      }

      case 'rm': {
        if (!args[0]) { appendErr('rm: 缺少文件名'); break; }
        try {
          const items = await fsApi.list(cwd);
          const file = items.find(i => i.name === args[0]);
          if (!file) { appendErr(`rm: ${args[0]}: 不存在`); break; }
          await fsApi.delete(file.uuid);
          appendOut(`已删除: ${args[0]}`);
        } catch {
          appendErr(`rm: ${args[0]}: 删除失败`);
        }
        break;
      }

      default:
        appendErr(`bash: ${cmd}: 未找到命令`);
    }
  }, [cwd, resolvePath, appendOut, appendErr]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      execCommand(input);
      setInput('');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(histIdx + 1, history.length - 1);
      setHistIdx(next);
      setInput(history[next] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.max(histIdx - 1, -1);
      setHistIdx(next);
      setInput(next === -1 ? '' : history[next] ?? '');
    }
  };

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      style={{
        height: '100%', background: '#0c0c0c', color: '#cccccc',
        fontFamily: "'Cascadia Code', 'Consolas', monospace", fontSize: 13,
        display: 'flex', flexDirection: 'column', overflowY: 'auto',
        padding: '8px 12px', boxSizing: 'border-box', cursor: 'text',
      }}
    >
      {lines.map((line, i) => (
        <div key={i} style={{
          lineHeight: '20px', wordBreak: 'break-all',
          color: line.type === 'cmd' ? '#7ec8e3' : line.type === 'err' ? '#f47174' : '#cccccc',
        }}>
          {line.text || '\u00A0'}
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', lineHeight: '20px' }}>
        <span style={{ color: '#7ec8e3', marginRight: 6 }}>{cwd} $</span>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          style={{
            flex: 1, background: 'transparent', border: 'none', outline: 'none',
            color: '#cccccc', fontFamily: 'inherit', fontSize: 13,
            caretColor: '#cccccc',
          }}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div ref={endRef} />
    </div>
  );
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
