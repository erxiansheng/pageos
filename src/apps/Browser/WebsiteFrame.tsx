import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'iframe'>, 'sandbox' | 'src'> & { src: string };

export function WebsiteFrame({ src, ...props }: Props) {
  const external = new URL(src, window.location.href).origin !== window.location.origin;
  // Keep cross-origin isolation for local WASM tools while letting public sites
  // load inside a credentialless frame in browsers that support it.
  const useCredentialless = external && window.crossOriginIsolated &&
    'credentialless' in HTMLIFrameElement.prototype;
  const policy = useCredentialless ? { credentialless: '' } : {};

  return <iframe
    {...policy}
    {...props}
    src={src}
    sandbox={`allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-pointer-lock${external ? ' allow-same-origin' : ''}`}
    allow="fullscreen; gamepad; autoplay"
    allowFullScreen
  />;
}
