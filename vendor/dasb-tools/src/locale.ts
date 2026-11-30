declare global {
  interface Window {
    dasbLanguage?: 'zh-CN' | 'en';
    dasbBeforeLanguageChange?: (language:string)=>Promise<unknown>;
    DASBLocale?: {language:string;ready:Promise<unknown>;t:(text:string)=>string;set:(language:string)=>Promise<void>;apply:(root?:HTMLElement)=>void;dispose:()=>void;};
  }
}
export const language=()=>window.dasbLanguage==='en'?'en':'zh-CN';
export const message=(text:string)=>window.DASBLocale?.t(text)||text;
