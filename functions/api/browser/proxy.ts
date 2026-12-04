import type { EventContext, KVNamespace } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost'
    || host.endsWith('.localhost')
    || host === '127.0.0.1'
    || host === '0.0.0.0'
    || host.startsWith('10.')
    || host.startsWith('192.168.')
    || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const target = url.searchParams.get('url');
  if (!target) return jsonResponse({ ok: false, error: 'Missing url' }, { status: 400 });

  let parsed: URL;
  try { parsed = new URL(target); } catch { return jsonResponse({ ok: false, error: 'Invalid url' }, { status: 400 }); }
  if (!['http:', 'https:'].includes(parsed.protocol) || isBlockedHost(parsed.hostname)) {
    return jsonResponse({ ok: false, error: 'Blocked target' }, { status: 400 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      redirect: 'follow',
      headers: {
        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'user-agent': 'DasbOS-Browser/1.0',
      },
    });
    const contentType = upstream.headers.get('content-type') ?? 'text/html; charset=utf-8';
    const html = await upstream.text();
    return jsonResponse({ ok: true, status: upstream.status, url: upstream.url, contentType, html });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error) }, { status: 502 });
  }
};