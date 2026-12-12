// Swiper files for the exported viewer, copied from the installed package so
// an exported book works offline and on any host without a CDN, and always
// uses the same Swiper version as the editor's preview. Loaded on demand
// (see storage.exportProject) to keep them out of the editor's main bundle.
//
// The UMD build is used (a classic script that defines window.Swiper) rather
// than the ES module one, because module scripts don't load from file:// URLs.
// It isn't in swiper's package exports, hence the path into node_modules.

import swiperJs from '../../node_modules/swiper/swiper-bundle.min.js?raw'
import swiperCss from '../../node_modules/swiper/swiper-bundle.min.css?raw'

// The source map isn't exported, so its reference would only 404
const stripSourceMap = (code: string) => code.replace(/\n?\/[/*]# sourceMappingURL=\S+(\s*\*\/)?\s*$/, '\n')

export const SWIPER_JS = stripSourceMap(swiperJs)
export const SWIPER_CSS = stripSourceMap(swiperCss)
