import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve}from'node:path';
import {realpathSync}from'node:fs';
process.chdir(realpathSync(process.cwd()));
export default defineConfig({
  root:realpathSync(process.cwd()),
  base:'/community/lab/',plugins:[react()],
  build:{outDir:resolve('../../public/community/lab'),emptyOutDir:true,target:'es2022',sourcemap:false},
  worker:{format:'es'},
  define:{global:'globalThis'},
  resolve:{alias:[{find:/^stream$/,replacement:'stream-browserify'}]},
});
