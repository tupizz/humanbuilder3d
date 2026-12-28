// `--mode three-187` builds the same pages with the oldest three.js the package allows, in place of the newest for everybody who imports it
const old = { name: 'three-187', enforce: 'pre', resolveId(id) { return /^three(\/|$)/.test(id) ? this.resolve(id.replace('three', 'three-187'), new URL('index.html', import.meta.url).pathname, { skipSelf: true }) : null } }
export default ({ mode }) => ({
  plugins: mode === old.name ? [old] : [],
  build: { target: 'es2023', rollupOptions: { input: ['index.html', 'glb.html', 'old.html', 'shadow.html'] } },
})
