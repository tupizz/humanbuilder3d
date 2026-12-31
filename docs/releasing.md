# Releasing

This page is for whoever publishes humanbuilder3d on npm.

The `version` in `package.json` is what asks for a release.
Every push to `main` starts [release.yml](../.github/workflows/release.yml). It publishes a version that npm does not have yet, and otherwise ends after its first job and says why.

## A version

1. On a branch, with nothing left to commit, run one of these:

   ```sh
   npm run release -- patch
   npm run release -- 0.3.0-beta.1
   ```

   `minor` and `major` work too. It writes the version and its section in `CHANGELOG.md`, made from the commits since the last version, and shows them.
   Only commits of the types `feat`, `fix` and `perf`, or with a breaking change, are told, and only when they touch the code that is in the package.

2. Read `git diff`, commit the three files as the command says, and bring the commit to `main`.
3. Follow the run under Actions. The tests take about 20 minutes, and then these jobs come one after the other:

| Job | What it does |
| --- | --- |
| `plan` | Compares the version with npm and GitHub, and decides |
| `check` | The tests of a pull request, on this commit |
| `pack` | Builds the package once, looks through it, installs it in an empty project and keeps the `.tgz` |
| `publish` | Sends that same file to npm, after comparing its sha512 |
| `announce` | Makes the tag `v0.2.0` on the commit, and the release with the notes, the `.tgz` and its sha512 |
| `installed` | Installs the version from npm by its name in an empty project |

A version with a suffix, such as `0.3.0-beta.1`, goes to the npm tag `next`. `npm install humanbuilder3d` goes on giving the last stable one.

Nothing is published while the version is `0.0.0`, while the repository is private, from another branch, or when npm has a higher version.

## Try it first

This plays the whole way on your computer, with a small server in place of npm and GitHub:

```sh
npm run release:rehearse
```

It takes the commit you are on and writes what it saw to `out/rehearsal`.
On GitHub, start the workflow by hand with "Only rehearse" on, which is how it comes. It tests, packs and publishes nothing, on any branch.

## The first version

npm lets a workflow publish only a package that exists already, so a person publishes 0.1.0, once.

Before it, the repository has to be public, and your account on npm needs two-factor authentication.

1. Bring the version to `main`, as above, with `npm run release -- 0.1.0`.
2. The run ends green after `next`, and its summary says "0.1.0 is ready, and the next step is yours". Download `package` under Artifacts and unpack it.
3. In that folder, compare the file with the sha512 in the summary. Both have to be the same:

   ```sh
   echo sha512-$(openssl dgst -sha512 -binary humanbuilder3d-0.1.0.tgz | openssl base64 -A)
   ```

4. Log in and publish. npm opens the browser to confirm each of the two:

   ```sh
   npm login
   npm publish ./humanbuilder3d-0.1.0.tgz --access public
   ```

   The last line has to be `+ humanbuilder3d@0.1.0`.

5. Start the workflow by hand on `main` with "Only rehearse" off. `plan` says that the tag and the release are missing, `announce` makes them, and `installed` installs 0.1.0 by its name.

Take the file from the run and not one of your own: it says from which commit it was made, and the tag goes there.
This version has no provenance on its page at npm. The ones that the workflow publishes do.

## Let the workflow publish

Do this on the day the second version is ready, because npm forgets the setting when nothing is published through it within two days.

1. On GitHub, under Settings, Environments, make the environment `npm`. Under "Deployment branches and tags" choose "Selected branches and tags" and add `main`.
2. Tell npm which workflow may publish. It takes npm 11.15 or later, and asks for the second factor:

   ```sh
   npm trust github humanbuilder3d --file release.yml --repo tupizz/humanbuilder3d --env npm --allow-publish
   npm trust list humanbuilder3d
   ```

   The list has to show the repository, `release.yml`, `npm` and the right to publish.
   The same setting is on npmjs.com, in the package under Settings, Trusted publishing. There, allow `npm publish` as well: a new setting only allows `npm stage publish`.

3. Bring the second version to `main`.
4. Once it is out, choose "Require two-factor authentication and disallow tokens" on npmjs.com, in the package under Settings, Publishing access. The workflow needs no token.

The name of the file, the name of the environment and the address of the repository are part of the setting. After a change of any of them, revoke it and make it again.

## Take a version back

Give people the version from before again, and tell those who have the bad one:

```sh
npm dist-tag add humanbuilder3d@0.1.0 latest
npm deprecate humanbuilder3d@0.2.0 "People fall through the floor. Use 0.2.1."
```

Then mend it and release the next number, which becomes `latest` by itself.
On GitHub, say the same in the notes of the release. An empty message, `""`, takes a deprecation back.

These cannot be undone:

- A number is used once. Even after `npm unpublish`, npm never takes `0.2.0` again.
- `npm unpublish` works for 72 hours, and only while no other package on npm depends on this one. After that npm sets [narrow conditions](https://docs.npmjs.com/policies/unpublish).
- Whoever has installed a version keeps it.

## When a job fails

Read the summary of the run first. "Re-run failed jobs" is safe after every job: what is done already is found and not done again.

| Job | What it can be |
| --- | --- |
| `plan` | npm or GitHub did not answer: run it again. The notes are missing: write the version with `npm run release`. The number was used and taken away: choose the next one |
| `check` | A test fails. Mend it and push. The version stays, because npm does not have it yet |
| `pack` | The package holds something it may not, or does not install. The summary names the file. What may be in it is in `tools/release/inspect.ts` |
| `publish` | `ENEEDAUTH`, `E401`, `E403` or `E404`: npm does not know this workflow. Look at `npm trust list humanbuilder3d`; a setting that nobody used for two days has to be made again |
| `announce` | The package is out, and the tag or the release is missing. Run it again. If GitHub answers 403 or 404 because a workflow has changed on `main` since, make the tag yourself with `git push origin <commit>:refs/tags/v0.2.0` and run it again |
| `installed` | npm needs longer than ten minutes to show the version, or the package does not work. Install it yourself. If it is broken, take the version back |

When a run is too old to be started again, start the workflow by hand with "Only rehearse" off, or wait for the next push. It finishes what is missing for the version that is on `main`.
