# Café close

**One closing balance can have several explanations. Which ticket should you check first?** A café counts 1,850 mL of oat drink. Depending on the recipe, two unresolved cups can explain that number in either zero or two ways. Use this English/Thai Knolo pack to retrieve seven rules, replay the receipts and check the arithmetic separately.

Download [Cafe-Stock-Demo.html](Cafe-Stock-Demo.html) and open the file locally. No server, account or network is needed. Try these presets in order.

| Preset | What to look for |
| --- | --- |
| Closing count | 1,850 mL is between two reachable balances, 30 mL away on either side. Try 1,820 mL to get one fit. |
| Same dose | With two 150 mL recipes, either U1 or U2 alone works. One reachable balance, two explanations. |
| ±30 mL | Both endpoints fit. Reduce tolerance to 29 mL and the gap becomes 1 mL. |
| Which ticket? | A third uncertain cup U0 would use 500 mL. Checking U0 cannot separate the two fits. Checking U1 can. |
| Second delivery | Giving the repeated delivery a distinct physical ID adds 1,000 mL. |
| Cancelled first | Refunding S1 before preparation leaves another 120 mL in stock. |
| One second earlier | At 01:59:59 the transfer belongs to this shift. At 02:00:00 it belongs to the next. |

ภาษาไทย · เปิดไฟล์เดโมแล้วเลือกภาษาไทย ลองกด “สูตรเท่ากัน” แล้วเปลี่ยนสถานะ U1 เพื่อตัดคำอธิบายที่ขัดกับใบสั่ง ข้อมูลทั้งหมดเป็นข้อมูลสมมติ ห้ามใช้ผลต่างระบุว่าใครทำของหาย

## The trap

The sample night shift crosses midnight. A delivery arrives twice in the export, once in UTC and once with an offset. Its event ID is identical. One refunded drink was made and one cancelled drink was never made. A transfer falls exactly on the closing boundary.

After confirmed movements, the ledger has **2,000 mL** of oat drink. The recipe changed at midnight. U1 would use 120 mL and U2 would use 180 mL. Neither has a confirmed preparation state.

| Unresolved cups assumed prepared | Closing mL | Counted minus expected at 1,850 mL |
| --- | ---: | ---: |
| Neither | 2,000 | −150 |
| U1 | 1,880 | −30 |
| U2 | 1,820 | +30 |
| Both | 1,700 | +150 |

The interval includes zero variance. No whole-cup explanation fits. The smallest remaining gap is **30 mL**, with two equally close explanations on opposite sides. Recount before assigning a direction or cause. A new count of 1,820 mL permits U2 alone. It cannot establish that U2 was prepared.

## Review in a clean checkout

Use Node 22.18 LTS or Node 24.2+ and npm. Only the dependency install needs a network. The pinned versions match the [Knolo challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294) toolchain. The scripts use local executables without a shell or global installs.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
node demo.mjs
node demo.mjs --check examples/night.json examples/expected.json
npm test
```

- `npm run verify` checks the image, replays all seven portable receipts, and compares the CLI verify and cite outputs against the committed files.
- `node demo.mjs` emits [the sample report](examples/expected.json), including its input digest and a citation per decision field. `node demo.mjs /path/to/ledger.json` uses a different single-ingredient ledger. Keep real ledgers and outputs outside this repository.
- `node demo.mjs --check ledger.json report.json` compares the original bytes by digest, recomputes the entire report and checks all citations. Even a changed gap with seven unchanged valid receipts fails this comparison. Keep an independent copy of the original input. Someone who replaces both files can generate a new matching pair.
- `npm test` builds an image in a new isolated home and compares its bytes with the distributed image. A separate receiver mounts that image by digest, starts the published MCP server over stdio, searches and reads back each rule, exports redacted receipts and verifies their citations. The arithmetic tests independently enumerate all subsets on 500 seeded ledgers. Another [1,200 shifts](test/alternatives.test.mjs) check multiplicities, sampled explanations and the suggested ticket against independent enumeration. Negative cases include a changed image, swapped rule, edited source and altered query result.
- `npm run build` rebuilds in `.work/rebuild`. `npm run capture` writes fresh receipts in a new directory under `.work`. Query identifiers, timestamps and bundle hashes can change. The pack pin and rule object IDs should match.
- `npm run viewer` regenerates the standalone viewer after checking the packed rules. The viewer contains a snapshot of the verified citations. Use the CLI for fresh verification.

## Read the next-check recommendation

The [solver](reconcile.mjs) counts distinct sets of individually identified cups, including sets that reach the same balance. `matches.combinations` and each count in `matches.byBalance` are exact decimal strings, since even 64 cups can exceed the safe integer range in JSON. Only balances inside the inclusive count interval contribute. With zero matches the examples describe the nearest misses and `nextCheck` stays null. One fit needs confirmation and is never booked automatically.

For more than one fit, look up `matches.nextCheck.id`. Its `ifPrepared` and `ifNotPrepared` counts partition every matching explanation, including those beyond the sample limit. The recommendation minimizes the larger remaining set after **one** check. Ties follow event time, then ID. There is no probability model or claim that this minimizes the length of a whole investigation.

For a dose d, let N(b) count all explanations ending at balance b. Let U(b) count those that omit one specified cup. Every explanation using it comes from a unique omission at b + d. Thus U(b) = N(b) − U(b + d). Scanning balances from high to low recovers both branches without listing every history. Equal doses share the same split sizes. The receipts cover the retrieved rules. The solver and its independent tests cover the counts and the one-step decision.

## Replay a single decision

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify receipts/reach.json --pack image/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite receipts/reach.json --pack image/skills.v5
```

| Pinned V5 image | Value |
| --- | --- |
| SHA-256 | `4ce0c88a3ce5536d5f0a23983d2fa4092d2f56a3d0608d87c230969651952cb3` |
| stateRoot | `sha256-87cf8d2a548fd827c09e989c085f33f618e3c3b92492065d83afe212fb514455` |

| MCP query | Rule | CLI output |
| --- | --- | --- |
| shift cutoff | [Which shift owns the event?](rules/cutoff/SKILL.md) | [verify](receipts/cutoff.verify.txt) · [cite](receipts/cutoff.cite.json) |
| duplicate retry | [Did two exports describe one delivery?](rules/retry/SKILL.md) | [verify](receipts/retry.verify.txt) · [cite](receipts/retry.cite.json) |
| recipe revision | [Which dose applied?](rules/recipe/SKILL.md) | [verify](receipts/recipe.verify.txt) · [cite](receipts/recipe.cite.json) |
| preparation status | [Was the drink prepared?](rules/state/SKILL.md) | [verify](receipts/state.verify.txt) · [cite](receipts/state.cite.json) |
| unit conversion | [What quantity moved?](rules/unit/SKILL.md) | [verify](receipts/unit.verify.txt) · [cite](receipts/unit.cite.json) |
| variance interval | [Which bounds apply?](rules/range/SKILL.md) | [verify](receipts/range.verify.txt) · [cite](receipts/range.cite.json) |
| attainable counts | [Can whole cups explain the gap?](rules/reach/SKILL.md) | [verify](receipts/reach.verify.txt) · [cite](receipts/reach.cite.json) |

A verified query proves retrieval and authorization against this image. To prevent a valid receipt for an unrelated rule from passing, the verifier also checks the terms, first authorized object ID, source path and exact rule text. The receipts do not attest to the truth of an input, the physical inventory, the quality of a recipe, or the correctness of the arithmetic. The input digest and independent tests cover separate checks.

## Data contract and boundaries

Copy [night.json](examples/night.json) outside the checkout. Use a single SKU and a single base unit per run. Each recipe row defines the dose of that ingredient for that drink. Split orders into individually identified cups. The event time of a cup is its preparation time or the best documented candidate time for an unresolved cup. If that time might fall on either side of a recipe change, review it first.

- `opening` and inclusive `count: [low, high]` use whole nonnegative mL or g. Use equal bounds for an exact count.
- The shift includes `start` and excludes `end`. Timestamps must include seconds and a known offset. Only stable event IDs are deduplicated.
- `delivery` needs packs, size and unit. `in`, `out` and `spill` need amount and unit. All movement quantities are positive. A cup needs product and made (`yes`, `no` or `unknown`). Optional refunded is a boolean. Never book a discarded finished cup again as a spill.
- Each layer of the calculation applies one unresolved dose at most once. It counts all nonnegative closing histories exactly and displays up to eight examples, taking one per nearest balance before repeating any balance. It checks the end balance only. It does not model intrashift stockouts, measurement drift, partial pours, mixing of SKUs, or alternate recipe times. Above 64 uncertain cups or 32,768 distinct balances it stops and requests a smaller review.
- Reconciliation is deterministic. No data is sent to a model or a remote database. Only the seven allowlisted original rule files enter the image. The synthetic ledger never enters the image or the queries.

## Provenance

Original example for Lane 3 of the Knolo Open-Source Challenge. OpenAI Codex produced and tested this work for the entrant. All sample transactions are fictional. The project and its original rules are offered under [Apache-2.0](LICENSE). Dependencies retain their respective licenses.

The workflow follows the upstream [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt bundles](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md), and [verified answers](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md) guides.
