import { useEffect, useRef } from 'react';
import { ArrowRight, Box, ChevronLeft, HardDrive, Power, ShieldCheck, WifiOff } from 'lucide-react';
import { appCategories, appRegistry } from '@/apps/registry';
import './startup.css';

export type Phase = 'starting' | 'desktop' | 'stopping' | 'off';
export const GUIDE_KEY = 'dasbos:welcome-seen';

export function Startup({ phase, onPower }: { phase: Exclude<Phase, 'desktop'>; onPower: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (phase === 'off') button.current?.focus(); }, [phase]);
  return (
    <section className="dasbos-power-screen" data-phase={phase} aria-label={phase === 'off' ? '大聪明OS 已关机' : '大聪明OS 电源状态'}>
      <div className="power-aura" aria-hidden="true" />
      <div className="power-orbit power-orbit-outer" aria-hidden="true" />
      <div className="power-orbit power-orbit-inner" aria-hidden="true" />
      <div className="power-content">
        <div className="power-emblem" aria-hidden="true"><Box size={48} strokeWidth={1.45} /></div>
        <strong className="power-wordmark">大聪明OS</strong>
        {phase === 'off' ? <button ref={button} type="button" className="power-on-button" onClick={onPower}>
          <Power size={17} />开机
        </button> : <div className="power-status" role="status">
          {phase === 'starting' ? '正在准备桌面' : '正在关闭桌面'}
          <span className="power-track" aria-hidden="true"><i /></span>
        </div>}
      </div>
    </section>
  );
}

const guidePages = ['本机模式', '内置应用', '使用指南'];

export function WelcomeGuide({ step, setStep, finish }: {
  step: number; setStep: (step: number) => void; finish: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => heading.current?.focus(), [step]);
  return (
    <dialog ref={dialog} className="dasbos-welcome" aria-labelledby="dasbos-guide-title"
      onCancel={event => { event.preventDefault(); finish(); }}>
      <header className="welcome-head">
        <span className="welcome-mark"><Box size={22} /></span>
        <span>欢迎使用 大聪明OS</span>
        <button type="button" onClick={finish}>跳过</button>
      </header>
      <nav className="welcome-nav" aria-label="向导步骤">
        {guidePages.map((page, index) => <button key={page} type="button" onClick={() => setStep(index)}
          aria-current={step === index ? 'step' : undefined}>{page}</button>)}
      </nav>
      <div className="welcome-body" key={step}>
        <h1 ref={heading} tabIndex={-1} id="dasbos-guide-title">
          {['你的桌面，数据留在本机', '看看有哪些应用', '开始使用桌面'][step]}
        </h1>
        {step === 0 && <>
          <p>默认进入本机模式，无需登录。文件和设置保存在当前浏览器，不会自动上传。</p>
          <dl className="welcome-facts">
            <div><dt><HardDrive size={16} />本机存储</dt><dd>换设备或浏览器后，文件不会自动出现。重要文件可在文件管理器中下载备份。</dd></div>
            <div><dt><WifiOff size={16} />离线使用</dt><dd>首次打开需要加载站点。断网前可在应用里选择「缓存离线资源」，内置 AI 也需要先下载模型。在线游戏、外部网页和第三方 API 需要网络。</dd></div>
            <div><dt><ShieldCheck size={16} />联网同步</dt><dd>云端同步需要站点管理员自行部署同步服务。配置完成后，在「设置 → 网络与同步」登录即可。使用本机模式无需等待。</dd></div>
          </dl>
        </>}
        {step === 1 && <div className="welcome-catalog">
          {appCategories.map(category => {
            const apps = Object.values(appRegistry).filter(app => (app.category ?? 'system') === category.id);
            if (!apps.length) return null;
            return <section key={category.id}><h2>{category.name}</h2><ul>
              {apps.map(app => <li key={app.id}><span aria-hidden="true">{app.icon}</span>{app.name}</li>)}
            </ul></section>;
          })}
        </div>}
        {step === 2 && <dl className="welcome-facts">
          <div><dt>启动应用</dt><dd>从 Dock 或开始菜单打开应用，或按 Ctrl / ⌘ + K 搜索。</dd></div>
          <div><dt>整理文件</dt><dd>在文件管理器中导入、移动或下载文件。右键空白处可新建文件夹。</dd></div>
          <div><dt>使用 AI 助手</dt><dd>点击桌面右侧的助手图标。下载本地模型后，可离线对话、创建表格和运行代码。API 模型无需登录，云端服务需要联网。</dd></div>
          <div><dt>外观和电源</dt><dd>在设置里切换桌面风格。在 大聪明OS 系统菜单或开始菜单可关机、重启或再次查看此向导。</dd></div>
        </dl>}
      </div>
      <footer className="welcome-foot">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)}><ChevronLeft size={16} />上一步</button> : <span />}
        <button type="button" className="welcome-primary" onClick={() => step < 2 ? setStep(step + 1) : finish()}>
          {step < 2 ? '继续' : '进入桌面'}<ArrowRight size={16} />
        </button>
      </footer>
    </dialog>
  );
}
