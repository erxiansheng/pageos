import React from 'react';
import { Crosshair, Gamepad2, Rocket } from 'lucide-react';
import type { AppDefinition } from '@/types/app.types';
import { toolCategories, toolDirectory } from '../../vendor/dasb-tools/src/tool-directory';
import type { AppProps } from '@/types/app.types';

import { useSystemStore } from '@/store/system.store';

const themedIcons = new Set(['file-explorer', 'notepad', 'image-viewer', 'calculator', 'settings', 'browser', 'ai-chat',
  'terminal', 'media-player', 'code-editor', 'sticky-notes', 'my-computer', 'recycle-bin', 'folder']);

function AppIcon({ id }: { id: string }) {
  const mac = useSystemStore(state => state.settings.desktopStyle !== 'windows');
  return React.createElement('img', {
  src: `/app-icons/${mac && themedIcons.has(id) ? 'mac/' : ''}${id}.svg`,
  width: 28,
  height: 28,
  alt: '',
  className: 'pageos-app-logo',
  draggable: false,
  });
}

export const appIcon = (id: string) => React.createElement(AppIcon, { id });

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
const ArcadeHall = React.lazy(() =>
  import('./WebPortal/WebPortal').then(m => ({ default: m.ArcadeHall }))
);
const CS16 = React.lazy(() =>
  import('./WebPortal/WebPortal').then(m => ({ default: m.CS16 }))
);
const StarHunter = React.lazy(() =>
  import('./WebPortal/WebPortal').then(m => ({ default: m.StarHunter }))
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
const CodeEditor = React.lazy(() =>
  import('./CodeEditor/CodeEditor').then(m => ({ default: m.CodeEditor }))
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
const DasbTool = React.lazy(() => import('./DasbTools/DasbTool').then(m => ({ default: m.DasbTool })));

function OfficeWord(props: AppProps) {
  const file = props.initialFile;
  const legacy = file && /\.wpsdoc$/i.test(file.name) || file && !file.content.startsWith('data:') && Boolean(file.content);
  return legacy ? React.createElement(WpsWord, props) :
    React.createElement(DasbTool, { ...props, title: 'Office 文字', route: '/tools/word/', office: 'word' });
}

function OfficeSheet(props: AppProps) {
  const file = props.initialFile;
  const legacy = file && (/\.wpsxls$/i.test(file.name) || file.content.trim().startsWith('{'));
  return legacy ? React.createElement(WpsExcel, props) :
    React.createElement(DasbTool, { ...props, title: 'Office 表格', route: '/tools/sheet/', office: 'sheet' });
}

const toolApps = Object.fromEntries(toolDirectory.filter(tool => tool.id !== 'office').map(tool => {
  const id = `dasb-${tool.id}`;
  const component = (props: AppProps) => React.createElement(DasbTool, { ...props, title: tool.name, route: tool.href });
  const def: AppDefinition = {
    id, name: tool.name, icon: appIcon(tool.id), component,
    defaultWidth: 1120, defaultHeight: 720, category: tool.category, searchTerms: tool.repo,
  };
  return [id, def];
}));

export const appCategories = [{ id: 'system', name: '系统应用' }, { id: 'games', name: '游戏' }, ...toolCategories.map(category => ({
  id: category.id,
  name: { image: '图像', document: '文档', audio: '音频', video: '视频', development: '开发', other: '实用工具' }[category.id] ?? category.name,
}))];

export const appRegistry: Record<string, AppDefinition> = {
  'file-explorer': {
    id: 'file-explorer',
    name: '文件管理器',
    icon: appIcon('file-explorer'),
    component: FileExplorer,
    defaultWidth: 900,
    defaultHeight: 600,
    fileAssociations: ['directory'],
  },
  'notepad': {
    id: 'notepad',
    name: '记事本',
    icon: appIcon('notepad'),
    component: Notepad,
    defaultWidth: 700,
    defaultHeight: 500,
    fileAssociations: ['text/plain', 'application/json', 'text/javascript', 'text/typescript', 'text/html', 'text/css', 'text/markdown'],
  },
  'wps-word': {
    id: 'wps-word',
    name: 'Office 文字',
    icon: appIcon('wps-word'),
    component: OfficeWord,
    category: 'document',
    searchTerms: 'word wps docx onlyoffice',
    defaultWidth: 980,
    defaultHeight: 680,
    fileAssociations: ['application/x-pageos-word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.wpsdoc', '.doc', '.docx'],
  },
  'wps-excel': {
    id: 'wps-excel',
    name: 'Office 表格',
    icon: appIcon('wps-excel'),
    component: OfficeSheet,
    category: 'document',
    searchTerms: 'excel wps xlsx onlyoffice',
    defaultWidth: 1000,
    defaultHeight: 680,
    fileAssociations: ['application/x-pageos-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.wpsxls', '.xls', '.xlsx', '.csv'],
  },
  'image-viewer': {
    id: 'image-viewer',
    name: '图片查看器',
    icon: appIcon('image-viewer'),
    component: ImageViewer,
    defaultWidth: 800,
    defaultHeight: 600,
    fileAssociations: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'],
  },
  'calculator': {
    id: 'calculator',
    name: '计算器',
    icon: appIcon('calculator'),
    component: Calculator,
    defaultWidth: 340,
    defaultHeight: 520,
    singleton: true,
  },
  'settings': {
    id: 'settings',
    name: '设置',
    icon: appIcon('settings'),
    component: Settings,
    defaultWidth: 720,
    defaultHeight: 540,
    singleton: true,
  },
  'browser': {
    id: 'browser',
    name: '浏览器',
    icon: appIcon('browser'),
    component: Browser,
    defaultWidth: 1000,
    defaultHeight: 680,
  },
  'arcade-hall': {
    id: 'arcade-hall', name: '街机游戏厅', category: 'games',
    icon: React.createElement(Gamepad2, { size: 28, color: '#d28018' }),
    component: ArcadeHall, defaultWidth: 1120, defaultHeight: 720,
  },
  cs16: {
    id: 'cs16', name: 'CS1.6', category: 'games', searchTerms: 'CS 1.6 Counter-Strike',
    icon: React.createElement(Crosshair, { size: 28, color: '#31955e' }),
    component: CS16, defaultWidth: 1120, defaultHeight: 720,
  },
  'star-hunter': {
    id: 'star-hunter', name: '星际猎手', category: 'games',
    icon: React.createElement(Rocket, { size: 28, color: '#228bca' }),
    component: StarHunter, defaultWidth: 1120, defaultHeight: 720,
  },
  'ai-chat': {
    id: 'ai-chat',
    name: 'AI 助手',
    icon: appIcon('ai-chat'),
    component: AIChat,
    defaultWidth: 640,
    defaultHeight: 600,
  },
  'terminal': {
    id: 'terminal',
    name: '终端',
    icon: appIcon('terminal'),
    component: Terminal,
    defaultWidth: 720,
    defaultHeight: 460,
  },
  'media-player': {
    id: 'media-player',
    name: '影音播放器',
    icon: appIcon('media-player'),
    component: MediaPlayer,
    defaultWidth: 900,
    defaultHeight: 600,
    fileAssociations: ['video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/wav'],
  },
  'vscode': {
    id: 'vscode',
    name: '代码工作台',
    icon: appIcon('code-editor'),
    component: CodeEditor,
    searchTerms: 'code vscode monaco javascript typescript python',
    defaultWidth: 1100,
    defaultHeight: 720,
  },
  'sticky-notes': {
    id: 'sticky-notes',
    name: '便笺',
    icon: appIcon('sticky-notes'),
    component: StickyNotes,
    defaultWidth: 1000,
    defaultHeight: 640,
    singleton: true,
  },
  ...toolApps,
};

export type AppId = keyof typeof appRegistry;
