// SPDX-License-Identifier: Apache-2.0

/**
 * A small food table for the personas: round, plausible numbers per 100 g (or per serving). It is not data
 * from any database, it only has to look believable. Tags decide who can eat it.
 */

export type FoodTag = 'meat' | 'fish' | 'dairy' | 'egg' | 'honey' | 'gluten' | 'nuts' | 'peanut'
export type FoodRole = 'bf_base' | 'bf_extra' | 'dish' | 'protein' | 'carb' | 'veg' | 'snack' | 'extra'

export interface FoodDef {
  key: string
  name: string
  /** What the numbers describe: 100 g, 100 ml, or 1 serving. */
  unit: 'g' | 'ml' | 'serving'
  kcal: number
  p: number
  c: number
  f: number
  fiber?: number
  role: FoodRole
  tags: FoodTag[]
  /** Usual portions: label and amount in the unit. */
  portions?: Array<[string, number]>
  /** Usual amount range when logged (in the unit). */
  qty: [number, number]
}

const F = (
  key: string, name: string, unit: FoodDef['unit'], kcal: number, p: number, c: number, f: number, role: FoodRole,
  tags: FoodTag[], qty: [number, number], portions?: Array<[string, number]>, fiber?: number,
): FoodDef => ({ key, name, unit, kcal, p, c, f, role, tags, qty, portions, fiber })

export const FOODS: FoodDef[] = [
  // Breakfast bases
  F('oats', 'Rolled oats', 'g', 370, 13, 60, 7, 'bf_base', ['gluten'], [40, 90], [['1 bowl', 50]], 10),
  F('gf_oats', 'Gluten-free oats', 'g', 372, 13, 60, 7, 'bf_base', [], [40, 90], [['1 bowl', 50]], 10),
  F('granola', 'Granola', 'g', 440, 9, 62, 17, 'bf_base', ['gluten', 'nuts'], [40, 80], [['1 bowl', 50]], 6),
  F('toast', 'Wholegrain toast', 'g', 250, 10, 43, 3.5, 'bf_base', ['gluten'], [35, 105], [['1 slice', 35]], 7),
  F('gf_toast', 'Gluten-free bread', 'g', 240, 5, 45, 3, 'bf_base', [], [35, 105], [['1 slice', 35]], 4),
  F('yogurt', 'Greek yogurt', 'g', 97, 9, 4, 5, 'bf_base', ['dairy'], [150, 300], [['1 pot', 170]]),
  F('soy_yogurt', 'Soy yogurt', 'g', 55, 4, 4, 2.5, 'bf_base', [], [150, 300], [['1 pot', 150]]),
  F('chia', 'Chia pudding', 'g', 120, 4, 10, 7, 'bf_base', [], [150, 250], [['1 jar', 180]], 7),
  F('eggs', 'Egg', 'serving', 72, 6.3, 0.4, 4.8, 'bf_base', ['egg'], [2, 3]),
  // Breakfast extras
  F('banana', 'Banana', 'g', 89, 1.1, 23, 0.3, 'bf_extra', [], [100, 130], [['1 medium', 118]], 2.6),
  F('berries', 'Mixed berries', 'g', 50, 1, 10, 0.4, 'bf_extra', [], [60, 150], undefined, 3),
  F('apple', 'Apple', 'g', 52, 0.3, 14, 0.2, 'snack', [], [150, 200], [['1 medium', 180]], 2.4),
  F('honey', 'Honey', 'g', 304, 0.3, 82, 0, 'bf_extra', ['honey'], [7, 21], [['1 tsp', 7]]),
  F('pb', 'Peanut butter', 'g', 600, 25, 12, 50, 'bf_extra', ['peanut', 'nuts'], [16, 32], [['1 tbsp', 16]], 6),
  F('almond_butter', 'Almond butter', 'g', 614, 21, 19, 55, 'bf_extra', ['nuts'], [16, 32], [['1 tbsp', 16]], 10),
  F('milk', 'Milk', 'ml', 64, 3.3, 4.8, 3.6, 'bf_extra', ['dairy'], [150, 250], [['1 glass', 200]]),
  F('soy_milk', 'Soy drink', 'ml', 40, 3.3, 2.5, 1.8, 'bf_extra', [], [150, 250], [['1 glass', 200]]),
  // Dishes
  F('chicken_rice', 'Chicken and rice bowl', 'g', 140, 11, 17, 3, 'dish', ['meat'], [250, 500]),
  F('pasta_bolognese', 'Pasta bolognese', 'g', 150, 8, 18, 5, 'dish', ['meat', 'gluten'], [250, 450]),
  F('veg_curry', 'Vegetable curry with rice', 'g', 120, 3.5, 18, 3.5, 'dish', [], [300, 500]),
  F('lentil_soup', 'Lentil soup', 'g', 70, 4.5, 10, 1.5, 'dish', [], [300, 500], [['1 bowl', 350]], 3),
  F('tofu_stirfry', 'Tofu stir-fry', 'g', 110, 7, 9, 5, 'dish', [], [250, 450]),
  F('omelette', 'Omelette with vegetables', 'g', 160, 10, 3, 12, 'dish', ['egg'], [180, 300]),
  F('fish_potatoes', 'Baked fish with potatoes', 'g', 115, 10, 11, 3.5, 'dish', ['fish'], [300, 500]),
  F('chickpea_bowl', 'Chickpea salad bowl', 'g', 135, 6, 17, 4.5, 'dish', [], [250, 450], undefined, 5),
  F('bean_bowl', 'Bean and rice bowl', 'g', 125, 5.5, 20, 2, 'dish', [], [300, 500], undefined, 5),
  F('veg_pasta', 'Tomato and vegetable pasta', 'g', 130, 4.5, 24, 2, 'dish', ['gluten'], [250, 450]),
  F('pizza', 'Pizza slice', 'serving', 270, 11, 33, 10, 'dish', ['gluten', 'dairy'], [2, 3]),
  F('cheese_omelette_wrap', 'Cheese and veg wrap', 'g', 210, 9, 24, 8, 'dish', ['gluten', 'dairy'], [180, 280]),
  // Proteins
  F('chicken', 'Chicken breast', 'g', 165, 31, 0, 3.6, 'protein', ['meat'], [120, 250]),
  F('beef_mince', 'Lean beef mince', 'g', 190, 20, 0, 12, 'protein', ['meat'], [100, 200]),
  F('salmon', 'Salmon fillet', 'g', 208, 20, 0, 13, 'protein', ['fish'], [120, 200]),
  F('cod', 'Cod fillet', 'g', 82, 18, 0, 0.7, 'protein', ['fish'], [120, 220]),
  F('tuna', 'Tuna in water', 'g', 116, 26, 0, 1, 'protein', ['fish'], [80, 160]),
  F('tofu', 'Firm tofu', 'g', 144, 17, 3, 9, 'protein', [], [120, 250]),
  F('tempeh', 'Tempeh', 'g', 193, 20, 8, 11, 'protein', [], [100, 180]),
  F('lentils', 'Lentils, cooked', 'g', 116, 9, 20, 0.4, 'protein', [], [150, 250], undefined, 8),
  F('chickpeas', 'Chickpeas, cooked', 'g', 164, 9, 27, 2.6, 'protein', [], [120, 220], undefined, 8),
  F('cottage', 'Cottage cheese', 'g', 98, 11, 3.4, 4.3, 'protein', ['dairy'], [120, 250]),
  F('whey', 'Whey protein shake', 'serving', 120, 24, 3, 1.5, 'protein', ['dairy'], [1, 2]),
  F('plant_protein', 'Plant protein shake', 'serving', 110, 22, 3, 2, 'protein', [], [1, 2]),
  // Carbs and veg
  F('white_rice', 'White rice, cooked', 'g', 130, 2.7, 28, 0.3, 'carb', [], [150, 300]),
  F('brown_rice', 'Brown rice, cooked', 'g', 123, 2.7, 26, 1, 'carb', [], [150, 300], undefined, 1.8),
  F('pasta', 'Pasta, cooked', 'g', 158, 5.8, 31, 0.9, 'carb', ['gluten'], [150, 320]),
  F('gf_pasta', 'Gluten-free pasta, cooked', 'g', 150, 3, 32, 1, 'carb', [], [150, 320]),
  F('potatoes', 'Boiled potatoes', 'g', 87, 1.9, 20, 0.1, 'carb', [], [150, 350]),
  F('sweet_potato', 'Baked sweet potato', 'g', 90, 2, 21, 0.2, 'carb', [], [150, 300], undefined, 3.3),
  F('quinoa', 'Quinoa, cooked', 'g', 120, 4.4, 21, 1.9, 'carb', [], [120, 250], undefined, 2.8),
  F('tortilla', 'Corn tortilla', 'g', 218, 5.7, 44, 2.9, 'carb', [], [30, 90], [['1 tortilla', 30]], 6),
  F('roll', 'Bread roll', 'g', 270, 9, 52, 3, 'carb', ['gluten'], [60, 120], [['1 roll', 60]], 3),
  F('salad', 'Mixed salad', 'g', 20, 1.5, 3, 0.2, 'veg', [], [80, 200], undefined, 1.5),
  F('broccoli', 'Broccoli', 'g', 41, 2.8, 7, 0.4, 'veg', [], [80, 200], undefined, 2.6),
  F('roast_veg', 'Roasted vegetables', 'g', 70, 2, 10, 3, 'veg', [], [100, 250], undefined, 3),
  F('spinach', 'Spinach', 'g', 28, 2.9, 3.6, 0.4, 'veg', [], [60, 150], undefined, 2.2),
  // Snacks and extras
  F('nuts', 'Mixed nuts', 'g', 607, 20, 21, 54, 'snack', ['nuts', 'peanut'], [20, 40], [['1 handful', 30]], 7),
  F('dark_choc', 'Dark chocolate', 'g', 546, 5, 61, 31, 'snack', [], [15, 30], [['2 squares', 20]], 7),
  F('rice_cakes', 'Rice cakes', 'g', 387, 8, 82, 3, 'snack', [], [18, 36], [['1 cake', 9]]),
  F('hummus', 'Hummus', 'g', 230, 7, 14, 18, 'extra', [], [40, 90], [['1 tbsp', 15]], 6),
  F('avocado', 'Avocado', 'g', 160, 2, 9, 15, 'extra', [], [60, 120], [['half', 100]], 7),
  F('olive_oil', 'Olive oil', 'g', 884, 0, 0, 100, 'extra', [], [8, 20], [['1 tbsp', 13]]),
  F('cheese', 'Hard cheese', 'g', 400, 25, 1.3, 33, 'extra', ['dairy'], [20, 50], [['1 slice', 20]]),
  F('oat_bar', 'Oat bar', 'serving', 190, 4, 28, 7, 'snack', ['gluten'], [1, 1]),
  F('popcorn', 'Popcorn', 'g', 387, 13, 78, 4.5, 'snack', [], [20, 40], undefined, 14),
]
export const FOOD_BY_KEY = new Map(FOODS.map((f) => [f.key, f]))
