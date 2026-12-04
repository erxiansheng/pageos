import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';

interface TermLine {
  type: 'cmd' | 'out' | 'err' | 'sys';
  text: string;
}

const BANNER = [
  'PageOS Terminal v2.0',
  '输入 "help" 查看命令列表，"ssh" 进行远程连接。',
  '',
];

interface SSHConn {
  ws: WebSocket;
  url: string;
}

export const Terminal: React.FC<AppProps> = (_props) => {
  const [lines, setLines] = useState<TermLine[]>(BANNER.map(t => ({ type: 'sys', text: t })));
  const [input, setInput] = useState('');
  const [cwd, setCwd] = useState('/');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [ssh, setSsh] = useState<SSHConn | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView(); }, [lines]);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const append = useCallback((type: TermLine['type'], text: string) => {
    setLines(l => [...l, { type, text }]);
  }, []);
  const out = (t: string) => append('out', t);
  const err = (t: string) => append('err', t);
  const sys = (t: string) => append('sys', t);

  const resolvePath = useCallback((path: string, base: string): string => {
    if (path.startsWith('/')) return path.replace(/\/+$/, '') || '/';
    const parts = base.split('/').filter(Boolean);
    for (const p of path.split('/')) {
      if (p === '..') parts.pop();
      else if (p && p !== '.') parts.push(p);
    }
    return '/' + parts.join('/');
  }, []);

  const findInDir = async (dirPath: string, name: string) => {
    const items = await fsApi.list(dirPath);
    return items.find(i => i.name === name) ?? null;
  };

  const runSSH = (args: string[]) => {
    if (ssh) { err('ssh: 已存在活动连接，请先断开 (输入 exit)'); return; }
    if (args[0] === '--help' || args.length === 0) {
      sys('用法: ssh <ws-proxy-url>');
      sys('       浏览器无法直接发起 TCP，因此需要 WebSocket-SSH 代理服务。');
      sys('       推荐: https://github.com/butlerx/wetty （自部署）');
      sys('       连接示例: ssh wss://your-wetty.example.com/ssh');
      return;
    }
    const url = args[0];
    sys(`正在连接 ${url} ...`);
    try {
      const ws = new WebSocket(url);
      ws.onopen = () => sys('[已连接，所有输入都会发送到远端]');
      ws.onmessage = (ev) => {
        const t = typeof ev.data === 'string' ? ev.data : '[二进制数据]';
        // Strip ANSI for simplicity
        out(t.replace(/\x1b\[[0-9;]*m/g, ''));
      };
      ws.onerror = () => err('[WebSocket 错误]');
      ws.onclose = () => { sys('[连接已关闭]'); setSsh(null); };
      setSsh({ ws, url });
    } catch (e) {
      err(`ssh: 连接失败: ${(e as Error).message}`);
    }
  };

  const execCommand = useCallback(async (raw: string) => {
    const trimmed = raw.trim();

    // Forward to SSH if connected
    if (ssh && ssh.ws.readyState === WebSocket.OPEN) {
      if (trimmed === 'exit' || trimmed === 'logout') {
        ssh.ws.close(); return;
      }
      setLines(l => [...l, { type: 'cmd', text: trimmed }]);
      setHistory(h => [trimmed, ...h.slice(0, 49)]);
      setHistIdx(-1);
      ssh.ws.send(raw + '\n');
      return;
    }

    if (!trimmed) return;
    setLines(l => [...l, { type: 'cmd', text: `${cwd} $ ${trimmed}` }]);
    setHistory(h => [trimmed, ...h.slice(0, 49)]);
    setHistIdx(-1);

    const [cmd, ...args] = trimmed.split(/\s+/);

    try {
      switch (cmd) {
        case 'help':
          [
            'ls [path]            列出目录',
            'cd <path>            切换目录',
            'pwd                  当前路径',
            'cat <file>           读取文件',
            'head <file> [n]      显示前 n 行（默认 10）',
            'tail <file> [n]      显示后 n 行',
            'mkdir <name>         创建目录',
            'touch <name>         创建空文件',
            'rm <name>            删除（移到回收站）',
            'rm -rf <name>        永久删除',
            'cp <src> <dst>       复制',
            'mv <src> <dstDir>    移动 / 重命名',
            'find <name>          按名称搜索（当前目录递归）',
            'grep <text> <file>   在文件内搜索',
            'echo <text>          输出文本',
            'date                 当前时间',
            'whoami               当前用户',
            'env                  环境信息',
            'history              历史命令',
            'clear                清屏',
            'ssh <ws-url>         通过 WebSocket-SSH 代理连接远端',
            'exit                 关闭 ssh 连接',
            'help                 帮助',
          ].forEach(out);
          break;

        case 'clear': setLines([]); break;
        case 'pwd': out(cwd); break;
        case 'echo': out(args.join(' ')); break;
        case 'date': out(new Date().toString()); break;
        case 'whoami': out('pageos-user'); break;
        case 'env': {
          const ua = navigator.userAgent;
          out(`PWD=${cwd}`); out(`USER=pageos-user`); out(`SHELL=/bin/pageos-sh`);
          out(`UA=${ua}`); break;
        }
        case 'history': history.slice().reverse().forEach((h, i) => out(`${i + 1}  ${h}`)); break;

        case 'ls': {
          const target = args[0] ? resolvePath(args[0], cwd) : cwd;
          const items = await fsApi.list(target);
          if (items.length === 0) { out('(空目录)'); break; }
          items.forEach(item => {
            const marker = item.type === 'directory' ? '/' : '';
            const size = item.type === 'file' ? ` (${formatSize(item.size ?? 0)})` : '';
            out(`${item.name}${marker}${size}`);
          });
          break;
        }

        case 'cd': {
          const target = args[0] ? resolvePath(args[0], cwd) : '/';
          await fsApi.list(target);
          setCwd(target);
          break;
        }

        case 'cat':
        case 'head':
        case 'tail': {
          if (!args[0]) { err(`${cmd}: 缺少文件名`); break; }
          const file = await findInDir(cwd, args[0]);
          if (!file || file.type !== 'file') { err(`${cmd}: ${args[0]}: 文件不存在`); break; }
          const content = await fsApi.read(file.uuid);
          if (!content) { out('[空文件]'); break; }
          if (content.startsWith('data:')) { out('[二进制文件]'); break; }
          const lines2 = content.split('\n');
          const n = args[1] ? parseInt(args[1], 10) || 10 : 10;
          let target = lines2;
          if (cmd === 'head') target = lines2.slice(0, n);
          else if (cmd === 'tail') target = lines2.slice(-n);
          target.forEach(out);
          break;
        }

        case 'mkdir':
          if (!args[0]) { err('mkdir: 缺少目录名'); break; }
          await fsApi.create(cwd, args[0], 'directory');
          out(`已创建目录: ${args[0]}`); break;

        case 'touch':
          if (!args[0]) { err('touch: 缺少文件名'); break; }
          await fsApi.create(cwd, args[0], 'file');
          out(`已创建: ${args[0]}`); break;

        case 'rm': {
          const force = args[0] === '-rf';
          const name = force ? args[1] : args[0];
          if (!name) { err('rm: 缺少文件名'); break; }
          const f = await findInDir(cwd, name);
          if (!f) { err(`rm: ${name}: 不存在`); break; }
          if (force) {
            await fsApi.delete(f.uuid); out(`已永久删除: ${name}`);
          } else {
            await fsApi.move(f.uuid, '/Recycle Bin', { setOriginalParent: true });
            out(`已移到回收站: ${name}`);
          }
          break;
        }

        case 'cp': {
          if (args.length < 2) { err('cp: 用法: cp <src> <dstDir>'); break; }
          const f = await findInDir(cwd, args[0]);
          if (!f) { err(`cp: ${args[0]}: 不存在`); break; }
          const dst = resolvePath(args[1], cwd);
          await fsApi.copy(f.uuid, dst);
          out(`已复制 ${args[0]} -> ${dst}`); break;
        }

        case 'mv': {
          if (args.length < 2) { err('mv: 用法: mv <src> <dstDir>'); break; }
          const f = await findInDir(cwd, args[0]);
          if (!f) { err(`mv: ${args[0]}: 不存在`); break; }
          const dst = resolvePath(args[1], cwd);
          await fsApi.move(f.uuid, dst);
          out(`已移动 ${args[0]} -> ${dst}`); break;
        }

        case 'find': {
          if (!args[0]) { err('find: 缺少关键字'); break; }
          const q = args[0].toLowerCase();
          const visited = new Set<string>();
          const walk = async (dir: string) => {
            if (visited.has(dir)) return; visited.add(dir);
            const items = await fsApi.list(dir);
            for (const it of items) {
              const full = dir === '/' ? `/${it.name}` : `${dir}/${it.name}`;
              if (it.name.toLowerCase().includes(q)) out(full);
              if (it.type === 'directory') await walk(full);
            }
          };
          await walk(cwd);
          break;
        }

        case 'grep': {
          if (args.length < 2) { err('grep: 用法: grep <text> <file>'); break; }
          const f = await findInDir(cwd, args[1]);
          if (!f || f.type !== 'file') { err(`grep: ${args[1]}: 文件不存在`); break; }
          const content = await fsApi.read(f.uuid);
          if (!content || content.startsWith('data:')) { out('[二进制或空文件]'); break; }
          const re = new RegExp(args[0], 'i');
          let found = 0;
          content.split('\n').forEach((line, i) => {
            if (re.test(line)) { out(`${i + 1}: ${line}`); found++; }
          });
          if (!found) out('(无匹配)');
          break;
        }

        case 'ssh': runSSH(args); break;

        case 'exit':
          if (ssh) (ssh.ws as WebSocket).close();
          else err('exit: 当前无 ssh 连接');
          break;

        default:
          err(`bash: ${cmd}: 未找到命令（输入 help 查看）`);
      }
    } catch (e) {
      err(`错误: ${(e as Error).message ?? String(e)}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cwd, resolvePath, history, ssh]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { execCommand(input); setInput(''); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); const n = Math.min(histIdx + 1, history.length - 1); setHistIdx(n); setInput(history[n] ?? ''); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const n = Math.max(histIdx - 1, -1); setHistIdx(n); setInput(n === -1 ? '' : history[n] ?? ''); }
    else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); setLines([]); }
    else if (e.key === 'c' && e.ctrlKey) { e.preventDefault(); setInput(''); append('cmd', `${cwd} $ ${input}^C`); }
  };

  const prompt = ssh ? `[ssh:${new URL(ssh.url).host}] $ ` : `${cwd} $ `;

  return (
    <div onClick={() => inputRef.current?.focus()}
      style={{
        height: '100%', background: 'var(--win-control-bg)', color: 'var(--win-text)',
        fontFamily: "'Cascadia Code', 'Consolas', monospace", fontSize: 13,
        display: 'flex', flexDirection: 'column', overflowY: 'auto',
        padding: '8px 12px', boxSizing: 'border-box', cursor: 'text',
      }}>
      {lines.map((line, i) => (
        <div key={i} style={{
          lineHeight: '20px', wordBreak: 'break-all', whiteSpace: 'pre-wrap',
          color: line.type === 'cmd' ? 'var(--terminal-command)' : line.type === 'err' ? 'var(--win-danger-text)' : line.type === 'sys' ? 'var(--terminal-status)' : 'var(--win-text)',
        }}>
          {line.text || '\u00A0'}
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', lineHeight: '20px' }}>
        <span style={{ color: ssh ? 'var(--win-warning-text)' : 'var(--terminal-command)', marginRight: 6 }}>{prompt}</span>
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown}
          style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none',
            color: 'var(--win-text)', fontFamily: 'inherit', fontSize: 13, caretColor: 'var(--win-text)' }}
          autoComplete="off" spellCheck={false} />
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
