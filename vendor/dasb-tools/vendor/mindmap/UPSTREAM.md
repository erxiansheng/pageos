# Complete SimpleMindMap web application

Source: https://github.com/wanglin2/mind-map
Commit: e8e5ef9c41bc13ca7b13084e078123adff002242
License: MIT; LICENSE retained.

`web/src/` is vendored. DASB adapts the existing takeOverApp hooks to local
IndexedDB and the document catalogue. Changes: replace image `require` calls
with Vite asset URLs; return the delegated config in api/index.js; remove the
client-download trial popup in Edit.vue. No remote analytics scripts from
upstream public/index.html are included. This is the open web app, not the
upstream proprietary desktop client.
