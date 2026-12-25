---
name: log-food
description: Log what the user ate or drank into their Supabase food_log, or analyze how foods relate to their Garmin recovery. Use when they say things like "log: oatmeal and coffee at 8", "I had two beers last night", "what did I eat yesterday", "fix that entry", or "what food affects my sleep / resting HR".
---

# Food log

Settings come from `config.json` in the repo root: `supabase_project_id` and `timezone`. Use the Supabase connector's `execute_sql`. The only table you may write to is `public.food_log`:

| column | notes |
|---|---|
| `eaten_at` timestamptz | when they ate; required |
| `description` text | what they said, lightly cleaned up, e.g. "Oatmeal with banana, 2 coffees" |
| `tags` text[] | see below |
| `calories` integer | only if they give a number; never estimate silently |
| `notes` text | amounts, e.g. "3 glasses of wine", "double espresso" |

## Logging

1. **Split into rows.** Make one row per meal or drink occasion, not per ingredient. "Pasta and wine at 9" is one row tagged `dinner`, `high_carb`, `alcohol`.
2. **Work out the time.**
   - Resolve times in their `timezone`, written as `('2026-12-21 19:30'::timestamp at time zone '<timezone>')`.
   - With no time given, use `now()`.
   - For "for dinner" without a time, use 19:30 and say so. For "last night", use 20:00 yesterday.
3. **Add tags.** Use these, plus any extra tag the user asks for:
   - Meal: `breakfast`, `lunch`, `dinner`, `snack`
   - Drinks and stimulants: `alcohol`, `caffeine`
   - Food type: `high_carb`, `high_sugar`, `high_fat`, `high_protein`, `processed`, `fried`, `spicy`, `dairy`, `gluten`
   - Size: `large_meal` (they say they overate or it was big)
   - Don't add `late_meal`, `late_caffeine` or `hard_day`. The analysis works those out from timing and training.
4. **Insert** with `insert into public.food_log (eaten_at, description, tags, calories, notes) values (...) returning id, eaten_at, description, tags;`
5. **Confirm** in one line per row: time, what and tags. For example, "Logged 19:30 · pasta + 2 glasses of wine · dinner, high_carb, alcohol".

**Fixing or deleting entries:** only when they ask, and only `food_log` rows. Show the row first, then `update` or `delete ... where id = <id>`.

**Reading the log back:** use `select eaten_at at time zone '<timezone>', description, tags from food_log where ... order by eaten_at`.

## Analysis

1. Run `python3 scripts/render.py` if `build/food_effects.sql` is missing.
2. Run that file unchanged. It returns one row per tag, comparing the next morning's resting HR, sleep, deep sleep, body battery recharge, breathing rate and HRV on evenings with the tag against logged evenings without it.

Report it honestly:
- **Lead with the largest, most consistent differences.** Give the counts, for example "4 evenings with alcohol vs 11 without".
- **Small samples:** under 5 evenings on either side is early signal, not a finding.
- **Overlap with training:** if `n_with_also_hard` is a large share of `n_with`, hard training may explain the difference. Say so.
- **No causation claims.** Suggest a simple test, such as "skip late meals for a week and compare".
- **Ranges that matter:** about 3+ bpm resting HR, 20+ minutes of sleep or deep sleep, or 10+ points of body battery.
- **No medical advice.** Food sensitivities or symptoms are a question for a doctor or dietitian.
