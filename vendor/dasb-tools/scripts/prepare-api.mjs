import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const root = resolve("output/upstream-api");
const source = file => execFileSync("git", ["show", "HEAD:" + file], { cwd: root, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
const web = "packages/hoppscotch-selfhost-web/";
writeFileSync(root+'/'+web+'index.html',source(web+'index.html').replace('<head>','<head><script src="/native-bootstrap.js"></script>'));
let auth = source(web + "src/platform/auth/web/index.ts");
auth = auth.replace(/async performAuthInit\(\) \{[\s\S]*?\n  \},/, "async performAuthInit() {\n    currentUser$.next(null)\n    probableUser$.next(null)\n  },");
auth = auth.replace(/\n  getAllowedAuthProviders,/, "\n  getAllowedAuthProviders: async () => E.right([]),");
auth = auth.replace('return !currentUser$.value', 'return false');
writeFileSync(root + "/" + web + "src/platform/auth/web/index.ts", auth);
writeFileSync(root + "/" + web + "src/platform/infra/infra.platform.ts", "import * as E from 'fp-ts/Either'\nexport const InfraPlatform = { getIsSMTPEnabled: async () => E.right(false), getProxyAppUrl: async () => E.left('Local browser mode') }\n");
let main = source(web + "src/main.ts");
main = main.replace("      ProxyKernelInterceptorService,\n      AgentKernelInterceptorService,\n      ExtensionKernelInterceptorService,", "      // Local browser requests only; no proxy, cloud agent or extension transport.");
main = main.replace("sync: {\n      history: historySyncDef,\n    },", "sync: {},");
main = main.replace('hasCookieBasedAuth: platform === "web"', "hasCookieBasedAuth: false");
main += `\nimport ${JSON.stringify(resolve("integrations/api.ts").replaceAll("\\", "/"))};\n`;
writeFileSync(root + "/" + web + "src/main.ts", main);
const restPage = "packages/hoppscotch-common/src/pages/index.vue";
const activeRestTab = "const currentTabID = tabs.currentTabID";
const restSource = source(restPage);
if (!restSource.includes(activeRestTab)) throw new Error("Missing Hoppscotch REST tab binding");
writeFileSync(root + "/" + restPage, restSource.replace(activeRestTab, activeRestTab + `
function handlePageOSRequest(event: MessageEvent) {
  if (event.source !== window.parent || event.origin !== location.origin) return
  const port = event.ports[0]
  if (event.data?.type !== "pageos:set-request-url" || !port) return
  try {
    const url = new URL(event.data.url)
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("请输入有效的 HTTP 或 HTTPS 地址")
    }
    const document = tabs.currentActiveTab.value?.document
    if (document?.type !== "request") throw new Error("请先选中一个 HTTP 请求标签")
    document.request.endpoint = url.href
    port.postMessage({ ok: true, url: document.request.endpoint })
  } catch (error) {
    port.postMessage({ ok: false, error: error instanceof Error ? error.message : "无法更新请求地址" })
  } finally {
    port.close()
  }
}
onMounted(() => {
  if (window.parent === window) return
  window.addEventListener("message", handlePageOSRequest)
  window.parent.postMessage({ type: "pageos:api-ready" }, location.origin)
})
onBeforeUnmount(() => window.removeEventListener("message", handlePageOSRequest))
`));
const pwa = 'packages/hoppscotch-common/src/modules/pwa.ts';
writeFileSync(root + '/' + pwa, source(pwa).replace('import { registerSW } from "virtual:pwa-register"', 'const registerSW = (_options: unknown) => async (_reload?: boolean) => {}'));
const router = 'packages/hoppscotch-common/src/modules/router.ts';
writeFileSync(root + '/' + router, source(router).replaceAll('createWebHistory', 'createWebHashHistory'));
const header = 'packages/hoppscotch-common/src/components/app/Header.vue';
writeFileSync(root + '/' + header, source(header).replace('v-if="currentUser === null"', 'v-if="false"'));
const localeFile='packages/hoppscotch-common/src/modules/i18n.ts';
writeFileSync(root+'/'+localeFile,source(localeFile).replace('navigator.language.startsWith(code)', 'code === ((window as any).dasbLanguage === "en" ? "en" : "cn")').replace('const currentLocale = await resolveCurrentLocale()', 'const currentLocale = (window as any).dasbLanguage === "en" ? "en" : "cn"')+'\nwindow.addEventListener("dasb:language",()=>{void changeAppLanguage((window as any).dasbLanguage==="en"?"en":"cn")});\n');
const settings='packages/hoppscotch-common/src/newstore/settings.ts';
writeFileSync(root+'/'+settings,source(settings).replace('THEME_COLOR: "indigo"','THEME_COLOR: "purple"').replace('BG_COLOR: "system"','BG_COLOR: "light"').replace('TELEMETRY_ENABLED: true','TELEMETRY_ENABLED: false'));
// Never retain request credentials in the upstream development diagnostic log.
const logger='packages/hoppscotch-kernel/src/log/impl/web/v/1.ts';
writeFileSync(root+'/'+logger,source(logger).replace(/  log\(level: string, tag: string, message: string, data\?: unknown\): void \{[\s\S]*?\n  \}/, '  log(_level: string, _tag: string, _message: string, _data?: unknown): void {}'));
const cloudClient='packages/hoppscotch-common/src/helpers/backend/GQLClient.ts';
writeFileSync(root+'/'+cloudClient,source(cloudClient).replace('url: BACKEND_GQL_URL,', "url: new URL('/api/offline/graphql', location.origin).href,\n    fetch: async () => { throw new Error('Cloud accounts are unavailable in the local browser edition'); },"));
const env = "VITE_BASE_URL=https://dasb.cn/api\nVITE_SHORTCODE_BASE_URL=https://dasb.cn/api\nVITE_ADMIN_URL=\nVITE_BACKEND_GQL_URL=https://dasb.cn/api/offline/graphql\nVITE_BACKEND_WS_URL=wss://dasb.cn/api/offline/graphql\nVITE_BACKEND_API_URL=https://dasb.cn/api/offline\nVITE_PROXYSCOTCH_ACCESS_TOKEN=\nVITE_APP_TOS_LINK=\nVITE_APP_PRIVACY_POLICY_LINK=\nENABLE_SUBPATH_BASED_ACCESS=true\n";
writeFileSync(root + "/.env", env);
writeFileSync(root + "/.env.production.local", env);
writeFileSync(root + "/" + web + "dasb.config.ts", "import config from './vite.config';\nconst c = config as any;\nc.base='/api/'; c.build.outDir='../../../../public/api'; c.build.sourcemap=false; c.build.target='es2022';\nc.plugins=c.plugins.flat(Infinity).filter((p:any)=>p && !/pwa|workbox|legacy/i.test(p.name||''));\nexport default c;\n");
