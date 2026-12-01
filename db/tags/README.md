# Limitation tags

These three files decide which exercises PowerPlan hides, which get a warning, and what it
suggests instead. They open in Excel or Google Sheets. **Reviewer: please check
`contraindications.csv` and `alternatives.csv`, and mark exercises `reviewed` in `tag-list.csv`.**

PowerPlan gives general fitness guidance, not medical advice. Warnings say an exercise *may*
aggravate a condition; swaps are "may be easier on", never "safe for" or "treats" (the loader
rejects notes containing "safe", "treats" or "cures").

## Files

| File | One row per | Columns |
| --- | --- | --- |
| `tag-list.csv` | exercise we tag | `slug`, `batch` (1 to 4; 5 = exercises tagged because they are swap targets), `status` (`todo` / `draft` / `reviewed`), `pattern_override` (optional), `notes` |
| `contraindications.csv` | exercise × limitation that needs a warning | `slug`, `limitation`, `level` (`avoid` / `caution`), `note` (shown to the user) |
| `alternatives.csv` | suggested swap | `slug`, `alternative_slug`, `reason`, `limitation` (optional) |

- **avoid**: hidden from that user's "For me" library.
- **caution**: shown with a warning badge and the `note`.
- No row for a limitation means "no specific concern" **only if** the exercise is `draft` or
  `reviewed` in `tag-list.csv`. Untagged exercises have not been checked at all.

## Limitation keys

| Key | Limitation | Needs doctor clearance |
| --- | --- | --- |
| `knee` | Knee pain | |
| `lower_back` | Lower back pain | |
| `shoulder` | Shoulder issues | |
| `wrist` | Wrist pain | |
| `pregnancy` | Pregnancy | yes |
| `seated` | Limited mobility / seated only | |
| `heart` | High blood pressure or heart condition | yes |
| `surgery` | Recent surgery | yes |

`seated` is tagged `avoid` on anything that can't be done sitting down.

## Swap reasons

`easier` (a regression), `joint_friendly` (less load on the sore area; set `limitation`),
`no_equipment`, `seated`. When `limitation` is set, the swap ranks higher for users with it.

`no_equipment` means the swap needs nothing but the floor, a wall or a sturdy chair. Anything that
needs a pull-up bar, band, ball or bench does not count.

Every `alternative_slug` must itself be `draft` or `reviewed` in `tag-list.csv` (the loader checks
this). Users with a limitation only see checked exercises, so an untagged swap would never appear.
Don't offer a swap as "easier on" an area if the swap has its own caution for that area.

## Applying changes

```bash
npm run seed:tags -w db    # reloads all three files; lists every problem with file:line
```

The CSVs are the source of truth: each run replaces all tags in the database. CI loads them on
every pull request, so a broken edit fails the build instead of reaching users.
