import React from 'react';
import type { AppDefinition } from '@/types/app.types';
import {
  Folder, Image, Calculator as CalculatorIcon, Settings2,
  Globe, MessageSquare, Gamepad2, Crosshair, Rocket,
} from 'lucide-react';
import { FileText } from 'lucide-react';
import { VSCodeIcon, TerminalIcon, NotesIcon, MusicIcon, WordIcon, ExcelIcon } from '@/components/Icons/AppIcons';

// Lazy imports for code-splitting
const FileExplorer = React.lazy(() =>
  import('./FileExplorer/FileExplorer').then(m => ({ default: m.FileExplorer }))
);
const Notepad = React.lazy(() =>
  import('./Notepad/Notepad').then(m => ({ default: m.Notepad }))
);
const ImageViewer = React.lazy(() =>
  import('./ImageViewer/ImageViewer').then(m => ({ default: m.ImageViewer }))
);
const Calculator = React.lazy(() =>
  import('./Calculator/Calculator').then(m => ({ default: m.Calculator }))
);
const Settings = React.lazy(() =>
  import('./Settings/Settings').then(m => ({ default: m.Settings }))
);
const Browser = React.lazy(() =>
  import('./Browser/Browser').then(m => ({ default: m.Browser }))
);
const AIChat = React.lazy(() =>
  import('./AIChat/AIChat').then(m => ({ default: m.AIChat }))
);
const Terminal = React.lazy(() =>
  import('./Terminal/Terminal').then(m => ({ default: m.Terminal }))
);
const MediaPlayer = React.lazy(() =>
  import('./MediaPlayer/MediaPlayer').then(m => ({ default: m.MediaPlayer }))
);
const VSCode = React.lazy(() =>
  import('./VSCode/VSCode').then(m => ({ default: m.VSCode }))
);
const StickyNotes = React.lazy(() =>
  import('./StickyNotes/StickyNotes').then(m => ({ default: m.StickyNotes }))
);
const WpsWord = React.lazy(() =>
  import('./WpsWord/WpsWord').then(m => ({ default: m.WpsWord }))
);
const WpsExcel = React.lazy(() =>
  import('./WpsExcel/WpsExcel').then(m => ({ default: m.WpsExcel }))
);
const ArcadeHall = React.lazy(() =>
  import('./WebPortal/WebPortal').then(m => ({ default: m.ArcadeHall }))
);
const CS16 = React.lazy(() =>
  import('./WebPortal/WebPortal').then(m => ({ default: m.CS16 }))
);
const StarHunter = React.lazy(() =>
  import('./WebPortal/WebPortal').then(m => ({ default: m.StarHunter }))
);

export const appRegistry: Record<string, AppDefinition> = {
  'file-explorer': {
    id: 'file-explorer',
    name: '文件管理器',
    icon: React.createElement(Folder, { size: 20, color: '#FFB900' }),
    component: FileExplorer,
    defaultWidth: 900,
    defaultHeight: 600,
    fileAssociations: ['directory'],
  },
  'notepad': {
    id: 'notepad',
    name: '记事本',
    icon: React.createElement(FileText, { size: 20, color: '#FFCA28' }),
    component: Notepad,
    defaultWidth: 700,
    defaultHeight: 500,
    fileAssociations: ['text/plain', 'application/json', 'text/javascript', 'text/typescript', 'text/html', 'text/css', 'text/markdown'],
  },
  'wps-word': {
    id: 'wps-word',
    name: 'WPS 文字',
    icon: React.createElement(WordIcon, { size: 20 }),
    component: WpsWord,
    defaultWidth: 980,
    defaultHeight: 680,
    fileAssociations: ['application/x-pageos-word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.wpsdoc', '.doc', '.docx'],
  },
  'wps-excel': {
    id: 'wps-excel',
    name: 'WPS 表格',
    icon: React.createElement(ExcelIcon, { size: 20 }),
    component: WpsExcel,
    defaultWidth: 1000,
    defaultHeight: 680,
    fileAssociations: ['application/x-pageos-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.wpsxls', '.xls', '.xlsx', '.csv'],
  },
  'image-viewer': {
    id: 'image-viewer',
    name: '图片查看器',
    icon: React.createElement(Image, { size: 20, color: '#66BB6A' }),
    component: ImageViewer,
    defaultWidth: 800,
    defaultHeight: 600,
    fileAssociations: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'],
  },
  'calculator': {
    id: 'calculator',
    name: '计算器',
    icon: React.createElement(CalculatorIcon, { size: 20, color: '#9C27B0' }),
    component: Calculator,
    defaultWidth: 340,
    defaultHeight: 520,
    singleton: true,
  },
  'settings': {
    id: 'settings',
    name: '设置',
    icon: React.createElement(Settings2, { size: 20, color: '#607D8B' }),
    component: Settings,
    defaultWidth: 720,
    defaultHeight: 540,
    singleton: true,
  },
  'browser': {
    id: 'browser',
    name: '浏览器',
    icon: React.createElement(Globe, { size: 20, color: '#0078D4' }),
    component: Browser,
    defaultWidth: 1000,
    defaultHeight: 680,
  },
  'arcade-hall': {
    id: 'arcade-hall',
    name: '街机游戏厅',
    icon: React.createElement(Gamepad2, { size: 20, color: '#f59e0b' }),
    component: ArcadeHall,
    defaultWidth: 1120,
    defaultHeight: 720,
  },
  'cs16': {
    id: 'cs16',
    name: 'CS1.6',
    icon: React.createElement(Crosshair, { size: 20, color: '#22c55e' }),
    component: CS16,
    defaultWidth: 1120,
    defaultHeight: 720,
  },
  'star-hunter': {
    id: 'star-hunter',
    name: '星际猎手',
    icon: React.createElement(Rocket, { size: 20, color: '#38bdf8' }),
    component: StarHunter,
    defaultWidth: 1120,
    defaultHeight: 720,
  },
  'ai-chat': {
    id: 'ai-chat',
    name: 'AI 助手',
    icon: React.createElement(MessageSquare, { size: 20, color: '#0078D4' }),
    component: AIChat,
    defaultWidth: 640,
    defaultHeight: 600,
  },
  'terminal': {
    id: 'terminal',
    name: '终端',
    icon: React.createElement(TerminalIcon, { size: 20 }),
    component: Terminal,
    defaultWidth: 720,
    defaultHeight: 460,
  },
  'media-player': {
    id: 'media-player',
    name: '云音乐',
    icon: React.createElement(MusicIcon, { size: 20 }),
    component: MediaPlayer,
    defaultWidth: 900,
    defaultHeight: 600,
    fileAssociations: ['video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/wav'],
  },
  'vscode': {
    id: 'vscode',
    name: 'VS Code',
    icon: React.createElement(VSCodeIcon, { size: 20 }),
    component: VSCode,
    defaultWidth: 1100,
    defaultHeight: 720,
  },
  'sticky-notes': {
    id: 'sticky-notes',
    name: '云笔记',
    icon: React.createElement(NotesIcon, { size: 20 }),
    component: StickyNotes,
    defaultWidth: 1000,
    defaultHeight: 640,
    singleton: true,
  },
};

export type AppId = keyof typeof appRegistry;
