/* Non-modal feedback: native editor stays visible and interactive underneath. */
(() => {
  const sheet = new URLSearchParams(location.search).get('dasbKind') === 'sheet';
  const style = document.createElement('style');
  style.textContent = `
    #dasb-opening-status{position:fixed;bottom:28px;left:50%;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:14px;width:min(480px,calc(100% - 32px));box-sizing:border-box;padding:14px 18px;border:1px solid #dce5ef;border-radius:12px;background:#ffffffed;color:#26374e;box-shadow:0 8px 30px #20375214;backdrop-filter:blur(12px);font:13px/1.5 "Segoe UI","Microsoft YaHei",sans-serif}
    #dasb-opening-status .open-mark{display:grid;place-items:center;flex:none;width:38px;height:38px;border-radius:9px;background:${sheet?'#e0f6ed':'#e9efff'};color:${sheet?'#07855b':'#3866e9'}}
    #dasb-opening-status svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    #dasb-opening-status strong{display:block;font-size:13px;font-weight:600}#dasb-opening-status p{margin:2px 0 0;font-size:12px;color:#77869a}
    #dasb-opening-status .open-progress{margin-top:8px;height:2px;overflow:hidden;border-radius:2px;background:#e7edf5}#dasb-opening-status .open-progress:after{content:'';display:block;width:36%;height:100%;background:${sheet?'#0caa77':'#4777f5'};animation:dasb-preparing 1.5s ease-in-out infinite}
    #dasb-opening-status .open-copy{flex:1;min-width:0}#dasb-opening-status a,#dasb-opening-status button{border:0;background:none;color:#52657c;font:inherit;text-decoration:none;cursor:pointer;padding:6px;white-space:nowrap;border-radius:5px}#dasb-opening-status a:hover,#dasb-opening-status button:hover{background:#eef3fa;color:#245ce6}#dasb-opening-status button[hidden]{display:none}
    #dasb-opening-status[data-error] .open-progress{display:none}#dasb-opening-status[data-error]{border-color:#edcdb4}#dasb-opening-status[data-error] p{color:#9a5a2c}
    @keyframes dasb-preparing{from{transform:translateX(-110%)}to{transform:translateX(380%)}}@media(prefers-reduced-motion:reduce){#dasb-opening-status .open-progress:after{animation:none;width:100%}}
  `;
  document.head.append(style);
  const status = document.createElement('aside');status.id='dasb-opening-status';
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.innerHTML=`<span class="open-mark"><svg viewBox="0 0 24 24" aria-hidden="true">${sheet?'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18M3 15h18"/>':'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h6"/>'}</svg></span><div class="open-copy"><strong>正在准备${sheet?'电子表格':'文档'}</strong><p>编辑器将在此处打开</p><div class="open-progress" aria-hidden="true"></div></div><a href="/">返回首页</a><button type="button" hidden>重试</button>`;
  status.querySelector('button').onclick=()=>location.reload();document.body.append(status);
  const fail=message=>{status.dataset.error='true';status.querySelector('strong').textContent='打开需要更长时间';status.querySelector('p').textContent=message;status.querySelector('button').hidden=false;};
  const timeout=setTimeout(()=>fail('可以继续等待，或重新加载'),45000);
  const finish=()=>{clearTimeout(timeout);status.remove();style.remove();};
  window.addEventListener('dasb:opening-ready',finish,{once:true});
  window.addEventListener('document:content-ready',finish,{once:true});
  window.addEventListener('dasb:opening-error',event=>fail(event.detail));
})();
