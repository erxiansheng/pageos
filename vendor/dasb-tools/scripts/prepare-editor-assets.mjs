import { cpSync, mkdirSync, existsSync } from "node:fs";
mkdirSync("public/vendor/vditor", { recursive: true });
cpSync("node_modules/vditor/dist", "public/vendor/vditor/dist", { recursive: true });
// Hoppscotch's native templates use /images/... even when built with /api/ base.
// Deliver the original static images at that compatibility path as well.
if (existsSync('public/api/images')) cpSync('public/api/images', 'public/images', { recursive: true });
