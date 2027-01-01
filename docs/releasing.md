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
| `pack` | Builds the package once, looks through it, and keeps the `.tgz` with its sha512 |
| `try` | Installs that file in an empty project, with three.js from npm |
| `publish` | Compares the sha512 and the version with npm once more, and sends that same file |
| `announce` | Makes the tag `v0.2.0` on the commit, and the release with the notes, the `.tgz` and its sha512 |
| `installed` | Installs the version from npm by its name in an empty project |

A version with a suffix, such as `0.3.0-beta.1`, goes to the npm tag `next`. `npm install humanbuilder3d` goes on giving the last stable one.
While `main` holds a beta of 0.3.0, a repair of 0.2.0 cannot come out, because only `main` publishes and its code is already that of 0.3.0. Finish 0.3.0 first.

Two things for a version that did not make it to npm:

- A test failed and you mended it: run `npm run release -- 0.3.0` with the same number, and commit it. It writes the notes again, with the repair in them.
- You go on to another number: `npm run release -- 0.4.0 --since 0.2.0` tells everything since the last version that people got, and drops the section of the one they never saw.

`git revert` is fine. What was taken back before anybody had it is left out of the notes, and the rest is told under "Fixed".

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

Before it:

- The repository is public, and your account on npm has two-factor authentication.
- `main` is protected, because whoever pushes to it can publish. The next section says how.

Then:

1. Bring the version to `main`, as above, with `npm run release -- 0.1.0`.
2. The run ends green after `next`, and its summary says "0.1.0 is ready, and the next step is yours". Download `package` under Artifacts.
3. In a terminal, in the folder of the download, unpack it. The last line shows the sha512, which has to be the one in the summary:

   ```sh
   unzip package.zip -d package
   cd package
   cat humanbuilder3d-0.1.0.tgz.sha512
   ```

   If your browser unpacked it already, there is a folder `package` and no `package.zip`: leave out the first line.

4. Log in and publish. npm opens the browser to confirm each of the two. The second command compares the file with its sha512 first, and sends nothing when they differ:

   ```sh
   npm login
   test "sha512-$(openssl dgst -sha512 -binary humanbuilder3d-0.1.0.tgz | openssl base64 -A)" = "$(cat humanbuilder3d-0.1.0.tgz.sha512)" && npm publish ./humanbuilder3d-0.1.0.tgz --access public
   ```

   The last line has to be `+ humanbuilder3d@0.1.0`. If the command ends without a word, the file is not the tested one: download it again.

5. Wait until npm shows it. For some minutes this can answer 404:

   ```sh
   npm view humanbuilder3d@0.1.0 version
   ```

6. Start the workflow by hand on `main` with "Only rehearse" off. `plan` says that the tag and the release are missing, `announce` makes them, and `installed` installs 0.1.0 by its name.
7. Until now the README, the guides, the examples and the site tell people to build the package from the repository. Before you change that, `installed` has to be green, and `node tools/release/install.ts 0.1.0` has to end well on your computer. Both install 0.1.0 from npm by its name in an empty project.
8. On a branch, set `ON_NPM` to `true` in `tools/library/install.ts` and run `node tools/library/install.ts`. It writes the command into the README, the guides and the examples, and the site shows it with its button from the next build on.
9. Run `npm run check`, commit, and bring it to `main` like any other change. The check `projects` types the new commands. They get the package of that commit under its name, so they also work before the next version is out.

Take the file from the run and not one of your own: it says from which commit it was made, and the tag goes there.
This version has no provenance on its page at npm. The ones that the workflow publishes do.

## Protect main

On GitHub, under Settings, Rules, Rulesets, make two:

- For the branch `main`: "Restrict deletions", "Block force pushes" and "Require status checks to pass", with `agent`, `code (1)`, `code (2)`, `code (3)`, `code (4)`, `code (5)` and `projects`.
- For the tags `v*`: "Restrict updates" and "Restrict deletions".

Leave "Require a pull request before merging" off. Who works alone cannot approve their own pull request, and it would refuse a push straight to `main`.

With these checks a push straight to `main` still works, [for a commit that has passed them](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging). They only run for a pull request. So push the commit to a branch, open its pull request, wait for the checks, and then merge it or push that same commit to `main`. A commit that no pull request has tested is refused.

Under Collaborators, look at who may write.

## Let the workflow publish

This works only once 0.1.0 is on npm. Do it on the day the second version is ready, because npm forgets the setting when nothing is published through it within two days.

1. On GitHub, under Settings, Environments, make the environment `npm`. Under "Deployment branches and tags" choose "Selected branches and tags" and add `main`.
2. Tell npm which workflow may publish. `npm trust` needs npm 11.15 or later, and `npx npm@11` brings one without changing yours. It asks for the second factor:

   ```sh
   npm login
   npx npm@11 trust github humanbuilder3d --file release.yml --repo tupizz/humanbuilder3d --env npm --allow-publish
   npx npm@11 trust list humanbuilder3d
   ```

   The list has to show the repository, `release.yml`, `npm` and the right to publish.
   The same setting is on npmjs.com, in the package under Settings, Trusted publishing. There, allow `npm publish` as well: a new setting only allows `npm stage publish`.

3. Bring the second version to `main`.
4. Once it is out, choose "Require two-factor authentication and disallow tokens" on npmjs.com, in the package under Settings, Publishing access. The workflow needs no token.

The name of the file, the name of the environment and the address of the repository are part of the setting.
When one of them changes, or when the two days went by, take the old setting away and then make it again with the command of step 2. `trust list` shows its id:

```sh
npm login
npx npm@11 trust list humanbuilder3d
npx npm@11 trust revoke humanbuilder3d --id THE_ID
```

## Take a version back

Give people the version from before again, and tell those who have the bad one:

```sh
npm login
npm dist-tag add humanbuilder3d@0.1.0 latest
npm deprecate humanbuilder3d@0.2.0 "People fall through the floor. Use 0.2.1."
```

Then mend it and release the next number, which becomes `latest` by itself.
On GitHub, say the same in the notes of the release. An empty message, `""`, takes a deprecation back.

These cannot be undone:

- A number is used once. Even after `npm unpublish`, npm never takes `0.2.0` again.
- `npm unpublish` works for 72 hours, and only while no other package on npm depends on this one. After that npm sets [narrow conditions](https://docs.npmjs.com/policies/unpublish).
- Once every version is taken away, npm refuses the name for 24 hours. After that a person publishes the next number, as with the first version, and looks at `npx npm@11 trust list humanbuilder3d` before the workflow goes on.
- Whoever has installed a version keeps it.

## When a job fails

Read the summary of the run first. "Re-run failed jobs" is safe after every job: what is done already is found and not done again.

| Job | What it can be |
| --- | --- |
| `plan` | npm or GitHub did not answer: run it again. The notes are missing: write the version with `npm run release`. The number was used and taken away: choose the next one. Its tag stands on another commit: nothing was published, and the summary says how to go on. To take a tag away, switch the rule for `v*` off for that moment |
| `check` | A test fails. Mend it and push. The version stays, because npm does not have it yet |
| `pack` | The package holds something it may not. The summary names the file and the kind of what is in it, and never the words, because everybody can read the run. What may be there is in `tools/release/inspect.ts` |
| `try` | The package does not install or does not open, or three.js came with other bytes than `package-lock.json` knows. Nothing was published |
| `publish` | `ENEEDAUTH`, `E401`, `E403` or `E404`: npm does not know this workflow. Look at `npx npm@11 trust list humanbuilder3d`; a setting that nobody used for two days has to be taken away and made again. "npm has 0.3.0 by now": this is an old run. A run whose version is lower than the one on npm is refused, so leave it as it is |
| `announce` | The package is out, and the tag or the release is missing. Run it again. When GitHub refuses the tag, which it can do after a workflow changed on `main`, the summary shows the command that makes it, as below. Then run the job again |
| `installed` | npm needs longer than ten minutes to show the version, or the package does not work. Install it yourself. If it is broken, take the version back |

The tag of a version, made by hand on the commit that npm has for it. The commits on GitHub have other numbers than those of another copy of the repository, so take it from npm:

```sh
gh api repos/tupizz/humanbuilder3d/git/refs -f ref=refs/tags/v0.2.0 -f sha=$(npm view humanbuilder3d@0.2.0 gitHead)
```

When a run is too old to be started again, start the workflow by hand with "Only rehearse" off, or wait for the next push. It finishes what is missing for the version that is on `main`.
