import { appIcon } from '@/apps/registry';
import { codeLanguage } from '@/lib/codeFiles';
import { useSystemStore } from '@/store/system.store';
import type { FSMeta } from '@/types/fs.types';

const jetBrainsTypes = new Set(['python', 'javascript', 'typescript', 'json', 'html', 'css', 'markdown', 'shell', 'xml', 'yaml']);

export function FileIcon({ file, size }: { file: Pick<FSMeta, 'name' | 'mimeType' | 'type'>; size?: number }) {
  const dark = useSystemStore(state => state.settings.theme === 'dark');
  const { name, mimeType, type } = file;
  const language = codeLanguage(name);
  let icon;
  if (type === 'directory') icon = appIcon('folder');
  else if (/application\/(?:x-(?:dasbos|pageos)-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.ms-excel)/i.test(mimeType) ||
    /\.(xlsx?|xlsm|xlsb|wpsxls|csv|ods)$/i.test(name)) icon = appIcon('wps-excel');
  else if (/^application\/x-(?:dasbos|pageos)-word$/.test(mimeType) || /\.(docx?|wpsdoc)$/i.test(name)) icon = appIcon('wps-word');
  else if (language !== 'plaintext') {
    const glyph = jetBrainsTypes.has(language) ? language : 'code';
    icon = <img className="dasbos-app-logo" alt="" draggable={false}
      src={'/app-icons/jetbrains-' + glyph + (dark && glyph !== 'css' ? '-dark' : '') + '.svg'} />;
  } else if (mimeType.startsWith('image/')) icon = appIcon('image-viewer');
  else if (mimeType.startsWith('video/') || mimeType.startsWith('audio/')) icon = appIcon('media-player');
  else icon = appIcon('notepad');

  return <span className="dasbos-file-icon" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>{icon}</span>;
}
