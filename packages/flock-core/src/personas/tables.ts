// SPDX-License-Identifier: Apache-2.0

/**
 * What a persona may put in each app table: the columns, their kinds, which ones must be present, and which
 * rows must point at which other rows.
 *
 * This is a copy of the tables in each app's `src/data/schema.ts`, for the migration versions in
 * `SCHEMA_VERSIONS`. The apps are separate repositories, so nothing here can import them. When an app adds a
 * migration that changes a table filled below, update the spec and the generator, then raise the version.
 */
import type { AppId, SchemaVersions } from './types.js'

export const SCHEMA_VERSIONS: SchemaVersions = { repr: 3, runr: 3, nibbl: 1, recpy: 1, pantri: 3 }

/** t = text, i = integer, r = real number, j = JSON (stored as text). */
export type ColKind = 't' | 'i' | 'r' | 'j'

export interface ColSpec {
  kind: ColKind
  /** NOT NULL with no default: the row must give it. */
  required: boolean
}

export interface TableSpec {
  name: string
  /**
   * A time column that usually equals `updated_at`. The pack file leaves `updated_at` out when it is equal to
   * this column, and the reader puts it back.
   */
  stamp?: string
  /** True when the table has the `updated_at` and `deleted` sync columns. */
  synced: boolean
  cols: Record<string, ColSpec>
}

/** "id:t! name:t note:t qty:r" -> columns. A trailing ! means required. */
function table(name: string, spec: string, synced = true): TableSpec {
  const cols: Record<string, ColSpec> = {}
  for (const part of spec.trim().split(/\s+/)) {
    const m = /^([a-z_0-9]+):([tirj])(!?)$/.exec(part)
    if (!m) throw new Error(`Bad column spec "${part}" in ${name}`)
    cols[m[1]] = { kind: m[2] as ColKind, required: m[3] === '!' }
  }
  if (synced) {
    cols.updated_at = { kind: 'i', required: true }
    cols.deleted = { kind: 'i', required: false }
  }
  return { name, synced, cols }
}

const NUTRIENTS = 'kcal:r protein_g:r carbs_g:r fat_g:r fiber_g:r sugar_g:r sat_fat_g:r sodium_mg:r'

export const TABLE_SPECS: Record<AppId, TableSpec[]> = {
  repr: [
    table(
      'exercise',
      `id:t! name:t! normalized_name:t! source:t category:t measurement_type:t equipment_type:t units:j muscle_targets:j
       secondary_muscle_targets:j aliases:j instructions:t video_url:t catalog_version:i ladder_id:t ladder_step:i metadata:j`,
    ),
    table('workout', 'id:t! name:t! notes:t est_minutes:i'),
    table(
      'workout_block',
      `id:t! workout_id:t! position:i! type:t! name:t purpose:t rounds:i rest_between_rounds_sec:i time_cap_sec:i
       target_duration_sec:i target_distance_m:r params:j notes:t`,
    ),
    table(
      'workout_block_exercise',
      `id:t! block_id:t! position:i! exercise_id:t! sets:i reps_min:i reps_max:i duration_sec:i distance_m:r load_kg:r
       rest_sec:i rpe_target:r work_sec:i rest_after_sec:i notes:t`,
    ),
    table(
      'session',
      `id:t! workout_id:t program_day_id:t name:t! started_at:i! completed_at:i duration_sec:i bodyweight_kg:r feel:t
       notes:t source:t external_id:t coach_plan:j`,
    ),
    table(
      'session_exercise',
      `id:t! session_id:t! block_position:i block_type:t group_id:t position:i! exercise_id:t! exercise_name:t!
       measurement_type:t! feel:t notes:t`,
    ),
    table(
      'session_set',
      `id:t! session_exercise_id:t! position:i! round:i kind:t reps:i weight_kg:r added_load_kg:r duration_sec:r
       distance_m:r rounds:r rpe:r assumed:i completed_at:i rest_sec:i note:t`,
    ),
    table(
      'session_pr',
      'id:t! session_id:t! session_set_id:t exercise_id:t! type:t! value:r! previous_value:r achieved_at:i!',
    ),
    table(
      'check_in',
      `id:t! at:i! scope:t! session_id:t session_exercise_id:t feel:t pain_area:t soreness:j readiness:i
       time_available_min:i notes:t`,
    ),
    table('profile', 'id:t! name:t level:t equipment:j days_per_week:i session_minutes:i preferred_days:j body:j onboarded:i'),
    table('goal', 'id:t! archetype:t! priority:i target_date:i note:t active:i'),
    table('setting', 'id:t! value:j!'),
    table('memory', 'id:t! text:t! kind:t! source:t! apps:j limit_area:t starts_on:t ends_on:t created_at:i!'),
  ],
  runr: [
    table(
      'shoe',
      'id:t! name:t! nickname:t retire_after_m:r start_distance_m:r is_default:i is_favorite:i retired_at:i',
    ),
    table(
      'run',
      `id:t! name:t source:t external_id:t started_at:i! ended_at:i! elapsed_ms:i! moving_ms:i! distance_m:r!
       avg_pace_s_km:r elevation_gain_m:r elevation_loss_m:r calories_kcal:r avg_hr:i sample_count:i samples:t
       samples_codec:t summary:j! splits:j shoe_id:t notes:t feel:t rpe:i program_day_id:t plan:j report_state:t reported_at:i`,
    ),
    table('setting', 'id:t! value:j!'),
  ],
  nibbl: [
    table(
      'food',
      `id:t! source:t! source_id:t barcode:t name:t! normalized_name:t! brand:t base_unit:t basis_amount:r ${NUTRIENTS}
       portions:j is_supplement:i complete:i favorite:i provenance:j`,
    ),
    table(
      'meal_entry',
      `id:t! date:t! slot:t! food_id:t name:t! brand:t quantity:r! unit:t portion_label:t portion_count:r ${NUTRIENTS}
       is_supplement:i logged_at:i! source:t external_id:t saved_meal_id:t note:t`,
    ),
    table('target', 'id:t! effective_from:t! kcal:r! protein_g:r carbs_g:r fat_g:r water_ml:r source:t'),
    table(
      'target_adjustment',
      `id:t! date:t! source:t! source_ref:t kcal:r protein_g:r carbs_g:r fat_g:r water_ml:r reason:t context:j`,
    ),
    table('setting', 'id:t! value:j!'),
  ],
  recpy: [
    table(
      'recipe',
      `id:t! title:t! normalized_title:t! description:t source:t source_url:t external_id:t image_url:t author:t cuisine:t
       category:t servings:r servings_max:r yield_label:t prep_sec:i cook_sec:i total_sec:i difficulty:t nutrition:j
       equipment:j rating:i favorite:i would_cook_again:i last_cooked_at:i cook_count:i notes:t`,
    ),
    table(
      'recipe_ingredient',
      `id:t! recipe_id:t! position:i! group_label:t raw:t! quantity:r quantity_max:r unit:t item:t! item_key:t! prep:t
       note:t optional:i package_quantity:r package_unit:t confidence:r`,
    ),
    table('recipe_step', 'id:t! recipe_id:t! position:i! section:t instruction:t! timers:j'),
    table('recipe_tag', 'id:t! recipe_id:t! tag:t!'),
    table('recipe_note', 'id:t! recipe_id:t! at:i! text:t!'),
    table('pantry_item', 'id:t! name:t! item_key:t! quantity:r unit:t location:t expires_on:t use_soon:i note:t'),
    table('meal_plan', 'id:t! week_start:t! name:t default_servings:r'),
    table(
      'meal_plan_entry',
      'id:t! plan_id:t! day:t! slot:t recipe_id:t title:t servings:r! locked:i status:t reasons:j cook_session_id:t',
    ),
    table(
      'cook_session',
      `id:t! recipe_id:t! entry_id:t started_at:i! completed_at:i servings:r! phase:t current_step:i rating:i
       would_cook_again:i substitutions:j skipped:j notes:t`,
    ),
    table('cook_session_step', 'id:t! session_id:t! position:i! done_at:i skipped:i'),
    table('profile', 'id:t! name:t household_size:i diets:j allergens:j dislikes:j equipment:j cuisines:j'),
    table('setting', 'id:t! value:j!'),
  ],
  pantri: [
    table('store', 'id:t! name:t! lat:r lng:r'),
    table('store_aisle', 'id:t! store_id:t! aisle:t! position:i! label:t'),
    table(
      'list',
      'id:t! name:t! icon:t color:t store_id:t due_at:i share_id:t position:i archived:i created_at:i!',
    ),
    table(
      'item',
      `id:t! list_id:t! name:t! normalized_name:t! qty:r unit:t aisle:t note:t price_cents:i checked:i unavailable:i
       checked_at:i checked_by:t source_app:t source_ref:t source_title:t position:i created_at:i! content_updated_at:i added_by:t`,
    ),
    table('template', 'id:t! name:t! icon:t'),
    table('template_item', 'id:t! template_id:t! name:t! qty:r unit:t aisle:t note:t position:i'),
    table('stock', 'id:t! name:t! normalized_name:t! status:t qty:r unit:t aisle:t best_before:t'),
    table('category_override', 'id:t! aisle:t!'),
    table('setting', 'id:t! value:j!'),
    // The trip log is local to the phone: no sync columns.
    table('trip', 'id:t! list_id:t! store_id:t started_at:i! finished_at:i! walk:i open_at_start:i ticks:j! decision:t', false),
  ],
}

const STAMPS: Record<string, string> = {
  'repr.session': 'completed_at', 'repr.session_set': 'completed_at', 'repr.session_pr': 'achieved_at', 'repr.check_in': 'at',
  'runr.run': 'ended_at', 'nibbl.meal_entry': 'logged_at', 'recpy.cook_session_step': 'done_at', 'recpy.recipe_note': 'at',
  'pantri.item': 'checked_at', 'pantri.list': 'created_at',
}
for (const app of Object.keys(TABLE_SPECS) as AppId[]) for (const t of TABLE_SPECS[app]) if (STAMPS[`${app}.${t.name}`]) t.stamp = STAMPS[`${app}.${t.name}`]

/** Tables in insert order (parents first), per app. */
export const tableOrder = (app: AppId): string[] => TABLE_SPECS[app].map((t) => t.name)

/** [child table, child column, parent table]: every such value must be an id in the parent. */
export const REFERENCES: Record<AppId, ReadonlyArray<readonly [string, string, string]>> = {
  repr: [
    ['workout_block', 'workout_id', 'workout'],
    ['workout_block_exercise', 'block_id', 'workout_block'],
    ['workout_block_exercise', 'exercise_id', 'exercise'],
    ['session', 'workout_id', 'workout'],
    ['session_exercise', 'session_id', 'session'],
    ['session_exercise', 'exercise_id', 'exercise'],
    ['session_set', 'session_exercise_id', 'session_exercise'],
    ['session_pr', 'session_id', 'session'],
    ['session_pr', 'session_set_id', 'session_set'],
    ['session_pr', 'exercise_id', 'exercise'],
    ['check_in', 'session_id', 'session'],
  ],
  runr: [['run', 'shoe_id', 'shoe']],
  nibbl: [['meal_entry', 'food_id', 'food']],
  recpy: [
    ['recipe_ingredient', 'recipe_id', 'recipe'],
    ['recipe_step', 'recipe_id', 'recipe'],
    ['recipe_tag', 'recipe_id', 'recipe'],
    ['recipe_note', 'recipe_id', 'recipe'],
    ['meal_plan_entry', 'plan_id', 'meal_plan'],
    ['meal_plan_entry', 'recipe_id', 'recipe'],
    ['meal_plan_entry', 'cook_session_id', 'cook_session'],
    ['cook_session', 'recipe_id', 'recipe'],
    ['cook_session', 'entry_id', 'meal_plan_entry'],
    ['cook_session_step', 'session_id', 'cook_session'],
  ],
  pantri: [
    ['store_aisle', 'store_id', 'store'],
    ['list', 'store_id', 'store'],
    ['item', 'list_id', 'list'],
    ['template_item', 'template_id', 'template'],
    ['trip', 'list_id', 'list'],
    ['trip', 'store_id', 'store'],
  ],
}
