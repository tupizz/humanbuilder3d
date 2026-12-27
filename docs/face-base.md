# Heads from real people: the proof

The shape of the head comes from GNM Head, a statistical model that Google learned from scans.
Skin, eyes, brows and lashes are ours.
Nobody is copied: each head is a seeded draw, no photo goes in.

## Source

- GNM Head 4.0, github.com/google/GNM, commit `69a73d4e70c0daacdb2af9e71cc8e52260868781`, downloaded 2026-12-27, kept outside the repository.
- `gnm_head.npz`: SHA-256 `89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44`.
- `gnm_openxr_head.npz`: SHA-256 `92b12b276fa9612c529ff58ff68847691ba31ec3551f498f8f7e32a5dc544229`.
- README.md: "The ecosystem is released under the Apache 2.0 permissive license suitable for both non-commercial and commercial applications."
- README_HEAD.md: "This project is licensed under the Apache License, Version 2.0."
- Model card: "The model is released under the **Apache 2.0 permissive license**, suitable for both academic research and commercial applications."
- LICENSE, third party: "A portion of this repository, specifically the tongue animation meshes ... was adapted from work by Salvador Medina, which is licensed under the MIT License".
- Shipping the data means shipping the Apache licence text, a note that we changed the files, and the MIT notice for the tongue (Copyright (c) 2022 Salvador Medina).
- Limit stated by the model card: "trained on datasets using binary gender categories and four broad demographic groups".

## Run it

`GNM_DIR=<download> node tools/gnm/reduce.ts 170 8` writes `out/base/head.bin`; the face tab shows it with `?view=face&base=1`, and `smile=1` or `blink=1`.
`tools/gnm/cuts.ts <modes> <bits>` measures one cut.

## Size and error

Everything in one file: identity modes, all 68 expressions, teeth, tongue, eyes, the net that draws people.
Error over the skin above the shoulders, 40 people, against the full model.
Brotli at quality 7.

| modes | bits | mean mm | 95% mm | worst mm | raw MB | compressed MB |
| --- | --- | --- | --- | --- | --- | --- |
| 60 | 8 | 0.585 | 1.303 | 3.674 | 8.29 | 3.01 |
| 100 | 8 | 0.360 | 0.820 | 2.647 | 10.43 | 4.32 |
| 170 | 8 | 0.045 | 0.087 | 0.227 | 14.17 | 6.58 |
| 170 | 16 | 0.000 | 0.000 | 0.001 | 23.74 | 16.50 |

The expressions stay at 8 bits in every row.
On a busy Mac, in Node, one person takes 22 to 73 ms and opening the file 42 ms.
No phone has been measured.

## What we set ourselves

- `SCATTER` 0.45 and `SEXES` 0.9: the net draws people close to the average and the sexes close to each other. Both numbers were chosen by eye.
- Ancestry is guessed from the melanin of the person, because a person has no field for it.
- At rest the lids are brought towards one natural opening and low brows are lifted, so a still face looks neither afraid nor angry.
- Shut lids are joined and lifted off the cornea, which otherwise came through on one of twelve people.

## Open

- Neck: its width follows the body, but it is not joined to the 48 points of the ring. Over twelve people the ring lies 10 to 14 mm from the nearest vertex on average, 25 mm at worst. The bust has to be cut above the ring and the gap bridged with a strip.
- Age: only the skin ages. The model has no control for age, so sagging, hollow temples and longer ears and nose must be added as our own displacement fields.
- Children: the model covers adults only here; head proportions from growth tables would have to drive the shape.
- Face fat: `person.fat` does not reach the face yet.
- Lashes of a shut eye still point upwards.

## Judged

Two fresh critics, each blind to which sheet was which, compared twelve heads of this proof with the same twelve people of tag `face-3`, same skin and light.
The first chose the proof with 96% confidence, 6/10 against 3/10, and read fear in two heads; the opening of the eyes was corrected after that.
The second chose it with 95%, 6/10 against 2.5/10, read nobody as angry or afraid (two stern, one wary) and guessed the sex of all twelve.
Both name what still gives it away: brows like loose wires, soft cheeks shared by all twelve, age that is only drawn on the skin.
