// SPDX-License-Identifier: Apache-2.0

/** Which supermarket aisle an item name belongs to. Keys are Pantri's stable aisle keys. Earlier rules win. */

const RULES: Array<[string, string[]]> = [
  ['pantry', ['canned', 'coconut milk', 'peanut butter', 'stock', 'noodle', 'tomato paste', 'passata', 'tomato sauce']],
  ['spices_sauces', ['cumin', 'paprika', 'turmeric', 'curry', 'oregano', 'thyme', 'chili powder', 'fajita', 'masala', 'sauce', 'paste', 'tamari', 'ketchup', 'mustard', 'vinegar', 'dressing']],
  ['snacks', ['chocolate', 'mixed nuts', 'popcorn', 'crisps', 'cracker', 'rice cake', 'oat bar']],
  ['produce', ['green bean', 'onion', 'garlic', 'tomato', 'pepper', 'carrot', 'potato', 'zucchini', 'aubergine', 'broccoli', 'spinach', 'kale', 'lettuce', 'romaine', 'cucumber', 'lemon', 'lime', 'avocado', 'banana', 'apple', 'berries', 'pumpkin', 'pak choi', 'cabbage', 'ginger', 'chili', 'parsley', 'coriander', 'cilantro', 'basil', 'dill', 'rocket', 'celery', 'mushroom', 'peas', 'sweetcorn', 'salad', 'orange']],
  ['meat_seafood', ['chicken', 'beef', 'pork', 'turkey', 'sausage', 'mince', 'salmon', 'cod', 'tuna', 'prawn', 'fish']],
  ['dairy_eggs', ['egg', 'milk', 'yogurt', 'cheese', 'feta', 'mozzarella', 'parmesan', 'ricotta', 'paneer', 'halloumi', 'butter', 'cream']],
  ['bakery', ['bread', 'roll', 'tortilla', 'flatbread', 'toast']],
  ['frozen', ['frozen']],
  ['beverages', ['juice', 'coffee', 'tea', 'water', 'oat drink', 'soy drink', 'wine']],
  ['baking', ['flour', 'baking powder', 'sugar', 'maple', 'honey']],
  ['pantry', ['rice', 'pasta', 'spaghetti', 'lasagne', 'lentil', 'chickpea', 'bean', 'quinoa', 'oats', 'granola', 'oil', 'tahini', 'hummus', 'couscous', 'breadcrumb', 'crouton', 'split peas', 'chia', 'tofu']],
  ['household', ['dish soap', 'sponge', 'bin bag', 'foil', 'kitchen roll']],
  ['personal_care', ['toothpaste', 'shampoo', 'deodorant']],
]

export function aisleOf(name: string): string {
  const n = name.toLowerCase()
  for (const [aisle, words] of RULES) for (const w of words) if (n.includes(w)) return aisle
  return 'other'
}
