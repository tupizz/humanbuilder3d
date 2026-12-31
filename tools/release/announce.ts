/** node tools/release/announce.ts <version> <commit> [sha512] : the tag and the release on GitHub for a version that is on npm. It makes what is missing and leaves the rest, so it can run as often as it takes. */
import { filesOf, github, Refused, REPO, tagged, type Release } from './github.ts'
import { arrived, ask, NAME, sha512 } from './npm.ts'
import { notesOf } from './notes.ts'
import { main, tell } from './say.ts'
import { early } from './version.ts'

await main(async () => {
  const [version, commit, tested] = process.argv.slice(2), { one, all } = await arrived(version), { integrity, tarball } = one.dist
  const file = await ask(tarball), bytes = new Uint8Array(await file.arrayBuffer())
  if (!file.ok || sha512(bytes) !== integrity) throw new Error(`The file npm serves for ${version} is not the one it promises.`)
  if (tested && tested !== integrity) throw new Error(`npm has another file under ${version} than the one that was tested. Tested: ${tested}. There: ${integrity}.`)
  if (one.gitHead !== commit) throw new Error(`npm has ${version} made from ${one.gitHead ?? 'an unknown commit'}, not from ${commit}.`)
  const notes = notesOf(version)
  if (!notes) throw new Error(`CHANGELOG.md says nothing about ${version}.`)

  const at = await tagged(version)
  if (at && at !== commit) throw new Error(`The tag v${version} stands on ${at} already. A tag never moves.`)
  if (!at) await github('POST', '/git/refs', { ref: `refs/tags/v${version}`, sha: commit }).catch((why) => {
    // a person may do what a workflow may not, such as a tag on a commit whose workflows are not those of main
    throw why instanceof Refused ? new Error(`${why.message}\n\nThe package is on npm. Make its tag yourself, and run this job again:\n\n\`\`\`sh\ngh api repos/${REPO}/git/refs -f ref=refs/tags/v${version} -f sha=${commit}\n\`\`\``) : why
  })

  const tag_name = `v${version}`, find = async () => (await github<Release[]>('GET', '/releases?per_page=100'))?.find((r) => r.tag_name === tag_name)
  // It stays a draft until it is whole. The tag says which commit: GitHub refuses a release that names one whose workflows are not those of main.
  const release = await find() ?? (await github<Release>('POST', '/releases', { tag_name, name: version, draft: true, prerelease: early(version), body: `${notes}\n\n\`\`\`sh\nnpm install ${NAME}@${version} three@0.188\n\`\`\`\n\nThe package here is the one on npm: https://www.npmjs.com/package/${NAME}/v/${version}\n\n\`${integrity}\`` }))!
  const [tgz, sum] = filesOf(version), content: Record<string, Uint8Array> = { [tgz]: bytes, [sum]: Buffer.from(`${integrity}\n`) }
  for (const name of [tgz, sum]) {
    const there = release.assets.find((a) => a.name === name)
    if (there?.state === 'uploaded' && there.size === content[name].length) continue
    if (there) await github('DELETE', `/releases/assets/${there.id}`)
    await github('POST', `${release.upload_url.replace(/\{.*$/, '')}?name=${name}`, content[name])
  }
  if (release.draft) await github('PATCH', `/releases/${release.id}`, { draft: false, prerelease: early(version), make_latest: String(!early(version) && all['dist-tags'].latest === version) })
  tell(`[v${version}](https://github.com/${REPO}/releases/tag/v${version}) stands on ${commit} and holds the file of npm, ${integrity}.`)
})
