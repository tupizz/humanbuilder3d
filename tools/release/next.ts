/** node tools/release/next.ts <first | rehearse> <file> <sha512> : what a person does with a package that was tested and not published. */
import { tagOf } from './version.ts'
import { main, tell } from './say.ts'

await main(async () => {
  const [go, file, sha512] = process.argv.slice(2), version = file.replace(/^humanbuilder3d-|\.tgz$/g, '')
  tell(go === 'rehearse' ? `The rehearsal is over. \`${file}\` is in this run under Artifacts, as \`package\`. Nothing was published.` : `**${version} is ready, and the next step is yours.**

1. Download \`package\` under Artifacts in this run and unpack it.
2. In its folder, compare \`echo sha512-$(openssl dgst -sha512 -binary ${file} | openssl base64 -A)\` with \`${sha512}\`.
3. Run \`npm login\`, then \`npm publish ./${file} --access public --tag ${tagOf(version)}\`.
4. Start this workflow again with "Only rehearse" off. It makes the tag and the release.

docs/releasing.md has every step.`)
})
