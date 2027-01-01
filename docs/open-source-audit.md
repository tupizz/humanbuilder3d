# Can this repository be opened?

Read on 2026-12-27, on branches `gente-luz`, `gente-captura`, `gente-vida`, `gente-rosto`, `gente-forma` and `gente-longe`.
This is a careful reading by an engineer, not legal advice.

**Answer: yes, once the nine points under "Before opening" are done.**
Nothing found forbids a public repository, changed copies, or use in a paid product.
Two sources add a condition that MIT does not have. CMU: its recordings may not be sold as data. CIE: its colour tables are share-alike. Both conditions have to be written down beside the files.

Two readers who had not written this page then tried to refute every "yes". One read the models and the package, the other the recordings and the tables.
They overturned two lines, the CIE tables and the credit owed to the CDC, and found the gaps now listed below. No recording and no model was overturned.

## Data files

"Public" means the file may stand in a public repository, "changed" that others may change it, "paid" that a paid product may contain it.

| File | Made from | Terms on the source page | Public | Changed | Paid | What must go with it |
| --- | --- | --- | --- | --- | --- | --- |
| `src/head/data/head-1.bin`, `tools/gnm/looks.json` | GNM Head 4.0, Google: weights from [Hugging Face `google/gnm-v4`](https://huggingface.co/google/gnm-v4), revision 8d61589 (Apache-2.0, not gated); code from commit 69a73d4 | [README](https://github.com/google/GNM/tree/69a73d4e70c0daacdb2af9e71cc8e52260868781): "The ecosystem is released under the Apache 2.0 permissive license suitable for both non-commercial and commercial applications." Tongue: MIT, Salvador Medina, who asks that the paper be cited | yes | yes | yes | `docs/licences/gnm-head.txt` |
| `src/body/data/person-2.bin`, `folds-2.bin`, `src/person/bodyTable.ts` | MHR 1.2.2, Meta, commit 137525d | [README](https://github.com/facebookresearch/MHR/tree/137525d1f27011afe65e475b9b3071518d43f954): "MHR is licensed under the Apache Software License 2.0" | yes | yes | yes | `docs/licences/mhr.txt` |
| `src/person/data/neck-1.bin` | both of the above | as above | yes | yes | yes | both texts; neither names this file yet |
| walk in `curves.json` / `gait.json` | Van Criekinge 2023, [figshare 24192480](https://doi.org/10.6084/m9.figshare.24192480); Lencioni 2019, [collection 4494755](https://doi.org/10.6084/m9.figshare.c.4494755.v1) | "CC0" in the record of the first and in every item of the second | yes | yes | yes | nothing; we name them anyway |
| run in `curves.json` / `gait.json` | CMU, 7 people | see "CMU" | yes, free | yes | yes, inside a product | CMU notice |
| `pieces.json`, `steps.json`, `acts.json` | CMU | see "CMU" | yes, free | yes | yes, inside a product | CMU notice |
| `stairs.json` | Lencioni 2019 | CC0 | yes | yes | yes | nothing |
| `src/life/waits.json` (gente-vida) | StayStill, [zenodo 18741736](https://zenodo.org/records/18741736), folder `freemocap` | Record and `LICENSE.txt`: MIT License | yes | yes | yes | `LICENSE-staystill.txt`, beside the file and in the package |
| `src/motion/gaitData.ts` | Fukuchi 2018, [figshare 5722711](https://doi.org/10.6084/m9.figshare.5722711) | CC BY 4.0 in the DOI record and the article | yes | yes | yes | credit, link, "changed" |
| `src/motion/studies.ts` | Fukuchi 2017, [figshare 4543435](https://doi.org/10.6084/m9.figshare.4543435); Reznick 2021, [collection 5175254](https://doi.org/10.6084/m9.figshare.c.5175254); Lencioni 2019 | CC BY 4.0 in the DOI record; CC0; CC0 | yes | yes | yes | credit for the first |
| `src/skin/tone/colour.ts`, `tools/skin/issa.ts` | ISSA, [figshare 28228571](https://doi.org/10.6084/m9.figshare.28228571)| CC BY 4.0 in the DOI record | yes | yes | yes | credit |
| `tools/skin/cie.ts`, not in the package | CIE 1931 observer and D65, copied inside the ISSA workbook | CC BY-SA 4.0 in CIE's own records of [the observer](https://files.cie.co.at/Publications-datasets/CIE_xyz_1931_2deg.csv_metadata.json) and [D65](https://files.cie.co.at/Publications-datasets/CIE_std_illum_D65.csv_metadata_v2.json) | yes | yes, under the same licence | yes, the tables stay CC BY-SA | a file of their own with credit and that licence |
| `src/person/anthropometry.ts`, `src/person/growth.ts` | ANSUR II, CDC growth charts | works of the US Government; NATICK/TR-15/007: "Approved for public release; distribution is unlimited" | yes | yes | yes | credit to the CDC and a line saying it does not endorse us, as [its page](https://www.cdc.gov/other/agencymaterials.html) asks (read by the second reader only) |
| `docs/*.png`, `docs/*.jpg`, share image | our own renders | ours | yes | yes | yes | nothing |

`src/motion/golden.json` and `docs/move-baseline.json` are results of our own code.
three.js is MIT and is not copied into the package. The public page is another matter: `vite build` puts three.js inside it, so the page must carry the notice of three.js too.

## Points settled

### figshare 4543435 does have a licence

The page and the figshare API show no licence for it, and none for 5722711 and 28228571 either.
The DOI records that figshare itself registers at DataCite say "Creative Commons Attribution 4.0 International" for all three, for example `https://api.datacite.org/dois/10.6084/m9.figshare.4543435`.
Of the figshare items sampled, all 14 with an empty licence show CC BY at DataCite, so a default value cannot be ruled out. Only the authors could settle that.
The article, [PeerJ 5:e3298](https://peerj.com/articles/3298/), is CC BY 4.0 as well.
We use it with credit. `docs/SOURCES.md` should say this instead of "states no licence".

### CMU

The site did not answer on 2026-12-27; these are its copies at web.archive.org.

- [Front page, 2026-01-03](https://web.archive.org/web/20260103161944/http://mocap.cs.cmu.edu/): "This dataset of motions is free for all uses." and "You may include this data in commercially-sold products, but you may not resell this data directly, even in converted form."
- [FAQ, 2026-02-05](https://web.archive.org/web/20260205080551/http://mocap.cs.cmu.edu/faqs.php): "The motion capture data may be copied, modified, or redistributed without permission."
- `get_cmu.py` downloads from the mirror `github.com/una-dinosauria/cmu-mocap`, which states no licence of its own. The notice has to name it.
- We read the BVH conversion by Bruce Hahne. Its READMEFIRST.txt: "I (Bruce) place no additional restrictions on the use of this particular BVH conversion."

So a free public repository may hold the pieces. What nobody may do is sell them as data, converted or not.
MIT says "sell copies of the Software" without limit, so MIT over these files would promise more than we were given.

The right form:

1. The MIT text in `LICENSE` says in its first lines that it covers our code, docs and pictures, and that the files listed in `THIRD_PARTY.md` keep their own terms.
2. A file `LICENSE-CMU.txt` lies in the same folder as the pieces, with the two sentences above, the line they ask for, and what we changed.
3. No file mixes CMU with something else, so the condition stays with whole files. Today the run lies inside `gait.json` next to the CC0 walk.
4. `package.json` says `(MIT AND Apache-2.0 AND CC-BY-4.0 AND LicenseRef-CMU-Mocap)`. With that condition the data is not "open source" in the strict sense of the OSI, and the README says so in one sentence.

**The contract is stricter than CMU.** Section 12.1 says nothing from CMU is offered "for sale or for download on its own". In a public repository every file can be downloaded on its own.
CMU allows that, our own rule does not. Either the rule changes, or the pieces leave.
Proposed words: "Nothing learned from the CMU library is sold, or offered as a library of movement. In the open repository its reduced pieces travel free, as part of the engine, under their own notice."
Leaving would cost the run, first steps, stops, crouch and lifts; the engine's own movement would stay in their place.

### Two sources are non-commercial

The contract says that numbers from a source whose licence forbids commercial use do not enter the code. Two did, marked "not confirmed":

| Numbers | Source | Licence found | Where |
| --- | --- | --- | --- |
| How far head and neck go | J. Turkish Spinal Surgery 2023, [page](https://jtss.org/article/10.4274/jtss.galenos.2023.33042) | CC BY-NC-ND 4.0 | `src/body/joints.ts` |
| Ribs 63 %, belly 37 % of a breath | J. Biomed. Phys. Eng. 14(1):67, PMC10862111 | CC BY-NC | `src/body/breath.ts` |

A handful of measured averages is a fact and not a work, so this is not a legal obstacle. It is a breach of our own rule, and quick to mend: take the numbers from an open source or call them our own choice.

### The other "not confirmed"

| Source | Found | Result |
| --- | --- | --- |
| Hasegawa 2017, PMC5382592 | CC BY | credit it |
| GeroScience, PMC10828227 | no open licence | a few averages, no table or figure copied: may stay |
| Hollman 2011, PMC3104090 | no open licence | the same |
| Hair and pigment papers marked (c) | no open licence | single values and formulas written again: may stay |

`docs/SOURCES.md` names the authors of collection 4494755 wrongly as Schreiber and Moissenet; they are Lencioni, Carpinella, Rabuffetti, Marzegan and Ferrarin. `gente-captura` already has it right.

### GNM Head and MHR

- Both repositories have a LICENSE and no NOTICE, so Apache section 4(d) asks for nothing.
- Our copies of both texts match the originals word for word.
- Section 4(b) asks changed files to say so. The TypeScript that follows MHR does, and so does `MANIFEST.json`. The code that follows GNM names it but does not say that it was changed. `gnm-head.txt` does not list its files.
- `mhr.txt` lacks `neck-1.bin` and gives an old count of forms (26, now 31).
- An installed package must carry `LICENSE`, `NOTICE`, `THIRD_PARTY.md` and every text in `docs/licences`, and so must a product built with it. One file, `THIRD_PARTY_NOTICES.txt`, holds all of them so that a developer copies one thing.
- The MHR archives carry the Apache text as well. They do not say where the scans came from; that is a gap in what we know, not a term.
- The model cards of GNM's prediction and expression parts put "Biometric Surveillance and Identification" out of scope; the card of the head we use does not. It is advice, not a term of the licence; the README should repeat it.

### A credit that was lost

`src/render/hair.ts` and `tools/hair-render.ts` use two fitted formulas from Karis, "Physically Based Hair Shading in Unreal" (Epic Games, 2016).
Commit f276015 took the credit out, and `docs/SOURCES.md` calls them fits by eye. The formulas may stay; the credit has to come back.

### What npm leaves out

npm adds `LICENSE` and the README to a package by itself, not `NOTICE`, `THIRD_PARTY.md` or `docs/licences`. They are named in `files`, and the packed file was listed to check.

### People behind the data

- ISSA: the participants agreed to share anonymised data "for research purposes" ([article](https://doi.org/10.1038/s41597-025-04857-5)), which is narrower than the licence. We carry means and axes, no person's reading.
- StayStill: participants may ask for their data to be removed ([paper](https://arxiv.org/abs/2605.13693)). `waits.json` keeps 44 pieces, each from one person. Its `lively` value has only three levels and links nobody, but the curves can link pieces of the same person: five times one piece ends in the very moment another begins.

### Not checked

The live CMU site; the terms of the eleven sources inside ISSA; the consent of the children in Lencioni; whether our raw files equal the published ones.

## Privacy

Every file version and message in all branches and tags was searched: 532 commits, 1,940 files. A planted sample confirmed that the search finds what it looks for.

| Looked for | Found |
| --- | --- |
| Keys, tokens, passwords | none |
| E-mail addresses in files or messages | none |
| Paths of this computer | none |
| Names of the original walking recordings, or dates of birth | none |
| Names of other projects of the owner | none; `tools/mhr/flat.ts` names a local folder of this project |
| Photographs of real people | none; every picture is a render |
| First name of the owner | `tools/base-movimento/README.md` (two lines now, more in old versions), `tools/base-corpo/README.md` (old version) |
| E-mail address of the owner | as author of all 532 commits |
| Snapshots made by the editor | 109 references under `refs/orca`, not part of any branch |

What the search cannot see: a name nobody told it about, and anything drawn inside a picture. The pictures were looked at by eye only for `docs`.

### Publishing without the personal address

Do not rewrite this repository: twenty branches are in use.
Make the public copy from it instead, with a filter that changes only the author, committer and tagger lines.

1. `git fast-export refs/heads/main`, change the address to the GitHub noreply one, `git fast-import` into a separate bare repository, push from there.
2. The same input always gives the same commits, so the next export continues the last one and is pushed without force.
3. Only `main` and chosen tags go. The working repository never gets a remote, so its branches and editor snapshots cannot leave by mistake.
4. "Block command line pushes that expose my email" in the GitHub settings is the second lock.

The author's name stays on every commit; only the address changes. The first name inside old versions of the two README files and old messages also stays unless those files are filtered: decide before the first push, because it cannot be done after without rewriting.
`main` has only 11 commits today. The branches have to be merged into it first.
This page names the owner too, so take the name out before publishing it, or leave the page out.

Tried on `gente-luz`: 457 commits, 7 seconds, 29 MB, the same tree at the end, the personal address in no commit, two runs with equal results, and an older export is an ancestor of the newer one.
After opening, outside contributions come back into the working repository as patches, or work moves to the public copy once these branches are done.

An ordinary merge of `gente-captura` brings in old versions where CMU and CC0 data share a file. The CMU notice must therefore speak for the history too, or that branch enters squashed.

`gente-longe` carries 13 MB of films under `out/`. They would stay in the public history for ever: that branch should enter as one squashed commit without them.

## Before opening

1. Decide the words of the contract about CMU. Owner: coordinator. **Done**: commit 47b7310.
2. Replace or relabel the two non-commercial numbers. Owner: body session.
3. Put the CMU run in a file of its own and add `LICENSE-CMU.txt` beside the pieces. Owner: movement session.
4. Move the StayStill notice to where the installed package finds it. **Done**: it lies in `src/life`, and the package carries it.
5. Complete `gnm-head.txt` (with the tongue's citation), `mhr.txt` (with the tables of `gente-longe`) and `SOURCES.md`, and bring back the credit to Karis. Owners: face, body, distance and hair sessions.
6. Add `LICENSE`, `NOTICE`, `THIRD_PARTY.md` and the single notices file, and check that the package carries them. Owner: this task.
7. Export the history with the noreply address, without `out/` of `gente-longe` and with the owner's name out of the two README files. Owner: coordinator.
8. Move the CIE tables to a file of their own with the CC BY-SA notice, and add the credits to CIE and CDC. **Done**: the tables stay in `tools/skin/cie.ts`, and the package carries two short curves with the same colours (worst difference 0.001 CIEDE2000 over 203,401 skins).
9. Make `lively` in `waits.json` coarser or drop it. **Done**: three levels.
