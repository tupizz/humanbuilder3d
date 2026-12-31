/** node tools/release/next.ts <first | rehearse> <file> <sha512> : what a person does with a package that was tested and not published. */
import { REPO } from './github.ts'
import { early } from './version.ts'
import { main, tell } from './say.ts'

await main(async () => {
  const [go, file, sha512] = process.argv.slice(2), version = file.replace(/^humanbuilder3d-|\.tgz$/g, '')
  tell(go === 'rehearse' ? `The rehearsal is over. \`${file}\` is in this run under Artifacts, as \`package\`. Nothing was published.` : `**${version} is ready, and the next step is yours.**

1. Download \`package\` under Artifacts in this run. In a terminal, in the folder of the download:

   \`\`\`sh
   unzip package.zip -d package
   cd package
   cat ${file}.sha512
   \`\`\`

   It has to say \`${sha512}\`.
2. Publish. The last command compares the file with its sha512 and sends nothing when they differ:

   \`\`\`sh
   npm login
   test "sha512-$(openssl dgst -sha512 -binary ${file} | openssl base64 -A)" = "$(cat ${file}.sha512)" && npm publish ./${file} --access public${early(version) ? ' --tag next' : ''}
   \`\`\`

3. Wait until \`npm view humanbuilder3d@${version} version\` answers \`${version}\`. npm may say 404 for some minutes.
4. Start this workflow again on \`main\`, with "Only rehearse" off. It makes the tag and the release.

[docs/releasing.md](https://github.com/${REPO}/blob/main/docs/releasing.md) has every step.`)
})
