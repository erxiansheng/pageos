# Complete Pikado application

Source: https://github.com/koneb71/pikado
Commit: b0ead2f47a6de0262d826007ae5605c145f0689a
License: MIT; original LICENSE and source attribution retained.

The complete `src/` is vendored. DASB changes `src/main.js` to delegate
navigation/recovery to `integrations/pikado.js` and disable its service worker
and automatic external font resolution. The standalone HTML removes the
upstream global cache-clearing recovery script, sets a local resource CSP,
and loads the integration entry. Native tools, commands, panels, format
readers/writers and shortcuts remain upstream implementations.
