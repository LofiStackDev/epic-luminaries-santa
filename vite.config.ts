import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

/*
 * Site settings live in site.config.json. Each one can be overridden by an environment variable
 * in the hosting project (Vercel → Settings → Environment Variables), then redeploy:
 *   EL_SITE_URL   the main Epic Luminaries site, used by every "Epic Luminaries" link
 *   SITE_VERSION  1-4, the version a custom domain shows (old esam-santa-* links pick theirs by name)
 */
const file = JSON.parse(readFileSync(new URL('./site.config.json', import.meta.url), 'utf8')) as {
  elSiteUrl: string
  defaultVersion: string
}
const elSiteUrl = process.env.EL_SITE_URL || file.elSiteUrl
const siteVersion = process.env.SITE_VERSION || file.defaultVersion
const siteSettings = (): Plugin => ({
  name: 'site-settings',
  transformIndexHtml: (html) =>
    html
      .replaceAll('__EL_SITE_URL__', elSiteUrl)
      .replaceAll('__EL_SITE_HOST__', new URL(elSiteUrl).host)
      .replaceAll('__SITE_VERSION__', siteVersion),
})

export default defineConfig({
  plugins: [siteSettings()],
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        wishlist: fileURLToPath(new URL('./wishlist.html', import.meta.url)),
      },
    },
  },
})
