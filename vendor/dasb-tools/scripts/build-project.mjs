import { spawnSync } from 'node:child_process';
import { lowDisk, clearPackageCaches, removeGenerated } from './build-space.mjs';

// Keep the complete pipeline behind the workspace launcher, including asset preparation.
for (const script of [
  'build-upstream', 'build-community', 'build-community-labs', 'prepare-locales',
  'prepare-editor-assets', 'generate-notices', 'prepare-source', 'build',
]) {
  const result = spawnSync(process.execPath, [`scripts/${script}.mjs`], {
    stdio: 'inherit', env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
  if (lowDisk()) {
    clearPackageCaches();
    if (script === 'generate-notices') removeGenerated('integrations/community/node_modules');
  }
}
