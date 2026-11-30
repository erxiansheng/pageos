# Pikado selection algorithms

- Source: https://github.com/koneb71/pikado
- Revision: `b0ead2f47a6de0262d826007ae5605c145f0689a`
- License: MIT; original copyright and permission are retained in LICENSE and bundled THIRD_PARTY_NOTICES.txt.
- `selection.js`: upstream `src/core/selection.js`, unchanged.
- `util.js`: upstream `src/core/util.js`, extracted `createCanvas` and `clamp255` helpers only.
- `wand.js`: upstream `src/tools/wand.js`, extracted `channelDistance` and `wandMask` algorithms only.
- `.d.ts` files and Fabric integration in `src/engines/image-selection.ts` are local additions.

No upstream app, analytics, network or storage code is included. Selection masks and document pixels stay in the browser.
