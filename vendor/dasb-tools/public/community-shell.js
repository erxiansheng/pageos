/* A compact, independent return menu; native tool controls keep their space. */
(() => {
  const slug=document.body.dataset.communityTool;if(!slug)return;
  const menu=document.createElement('details');menu.id='dasb-tool-menu';
  const style=document.createElement('style');style.textContent='#dasb-tool-menu{position:fixed;right:16px;bottom:16px;z-index:2147483000;color:#52637b;font:12px/1.5 "Segoe UI","Microsoft YaHei",sans-serif}#dasb-tool-menu summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:7px;border:1px solid #dce4ee;border-radius:8px;background:#fffffff0;padding:8px 12px;box-shadow:0 2px 12px #24385612}#dasb-tool-menu svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.6}#dasb-tool-menu nav{position:absolute;bottom:46px;right:0;display:grid;gap:4px;min-width:165px;padding:7px;border:1px solid #dce4ee;border-radius:9px;background:white;box-shadow:0 5px 24px #2438561a}#dasb-tool-menu a,#dasb-tool-menu button{color:#52637b;display:block;padding:9px 12px;border:0;border-radius:5px;background:white;text-decoration:none;white-space:nowrap;font:inherit;text-align:left;cursor:pointer}#dasb-tool-menu a:hover,#dasb-tool-menu button:hover{background:#f0f5fc;color:#3e6bd9}#dasb-tool-menu summary::-webkit-details-marker{display:none}';
  menu.innerHTML='<summary aria-label="办公站菜单"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/></svg>办公站</summary><nav><a href="/">返回工具首页</a><a href="/files/">查看本地文件</a><button type="button">切换全屏</button><a href="/source.html" target="_blank" rel="noopener">开源许可与源码</a></nav>';
  menu.querySelector('button').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}finally{menu.open=false;}};
  document.head.append(style);document.body.append(menu);
  const cache=document.createElement('script');cache.src='/community-cache.js';document.head.append(cache);
  document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target))menu.open=false;});
  menu.addEventListener('keydown',event=>{if(event.key==='Escape')menu.open=false;});
})();
