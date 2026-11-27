// Common foods (per 100 g, typical values from USDA / UK composition tables) and a free-text parser.
// Row: names (first = display), kcal, protein, carbs, fat, grams per "1" of it, label for that unit, grams per cup (optional)
const F = [
  // eggs, meat, fish
  ['egg|eggs|boiled egg|hard boiled egg', 143, 12.6, 0.7, 9.5, 50, 'egg'],
  ['fried egg', 196, 13.6, 0.8, 15, 46, 'egg'],
  ['scrambled eggs|scrambled egg', 149, 10, 1.6, 11, 120, 'portion'],
  ['omelette|omelet', 154, 11, 0.6, 12, 120, 'omelette'],
  ['egg white|egg whites', 52, 10.9, 0.7, 0.2, 33, 'white', 243],
  ['chicken breast|chicken|grilled chicken|chicken fillet', 165, 31, 0, 3.6, 150, 'breast'],
  ['chicken thigh|chicken thighs', 209, 26, 0, 10.9, 100, 'thigh'],
  ['chicken wings|chicken wing|wings', 254, 24, 0, 17, 35, 'wing'],
  ['fried chicken', 260, 20, 9, 16, 120, 'piece'],
  ['chicken nuggets|nuggets|nugget', 296, 15, 18, 18, 18, 'nugget'],
  ['turkey|turkey breast', 135, 30, 0, 1, 100, 'portion'],
  ['ground beef|beef mince|minced beef|mince|hamburger meat', 250, 26, 0, 15, 125, 'portion'],
  ['steak|beef steak|sirloin|ribeye|beef', 230, 27, 0, 13, 200, 'steak'],
  ['pork chop|pork|pork loin', 231, 26, 0, 14, 150, 'chop'],
  ['bacon', 541, 37, 1.4, 42, 8, 'slice'],
  ['ham', 145, 21, 1.5, 6, 15, 'slice'],
  ['sausage|sausages', 301, 12, 3, 27, 50, 'sausage'],
  ['hot dog|hotdog', 290, 10, 24, 17, 100, 'hot dog'],
  ['salmon', 206, 22, 0, 12, 150, 'fillet'],
  ['tuna|canned tuna|tin of tuna', 116, 26, 0, 1, 120, 'can'],
  ['cod|white fish|fish', 105, 23, 0, 0.9, 150, 'fillet'],
  ['shrimp|prawns|prawn', 99, 24, 0.2, 0.3, 100, 'portion'],
  ['tofu', 144, 15.5, 3, 8.7, 100, 'portion'],
  ['tempeh', 192, 20, 7.6, 10.8, 100, 'portion'],
  ['protein shake|whey|whey protein|protein powder|scoop of protein', 400, 80, 8, 6, 30, 'scoop'],
  ['protein bar', 350, 30, 35, 10, 60, 'bar'],
  // dairy
  ['greek yogurt|greek yoghurt|skyr', 59, 10, 3.6, 0.4, 170, 'pot', 245],
  ['yogurt|yoghurt', 61, 3.5, 4.7, 3.3, 150, 'pot', 245],
  ['cottage cheese', 98, 11, 3.4, 4.3, 110, 'portion', 226],
  ['cheese|cheddar|cheese slice', 403, 25, 1.3, 33, 28, 'slice'],
  ['mozzarella', 280, 28, 3, 17, 28, 'portion'],
  ['feta', 264, 14, 4, 21, 30, 'portion'],
  ['parmesan', 431, 38, 4, 29, 10, 'tbsp'],
  ['milk|whole milk', 61, 3.2, 4.8, 3.3, 250, 'glass', 244],
  ['semi skimmed milk|semi-skimmed milk|2% milk|low fat milk', 50, 3.3, 4.8, 2, 250, 'glass', 244],
  ['skim milk|skimmed milk', 34, 3.4, 5, 0.1, 250, 'glass', 244],
  ['oat milk', 46, 1, 6.7, 1.5, 250, 'glass', 240],
  ['almond milk', 15, 0.6, 0.3, 1.2, 250, 'glass', 240],
  ['soy milk', 54, 3.3, 6, 1.8, 250, 'glass', 240],
  ['butter', 717, 0.9, 0.1, 81, 10, 'pat'],
  ['ice cream', 207, 3.5, 24, 11, 66, 'scoop'],
  // fats, nuts, spreads
  ['olive oil|oil|cooking oil', 884, 0, 0, 100, 14, 'tbsp'],
  ['peanut butter', 588, 25, 20, 50, 16, 'tbsp'],
  ['almonds|almond', 579, 21, 22, 50, 28, 'handful'],
  ['walnuts|walnut', 654, 15, 14, 65, 28, 'handful'],
  ['cashews|cashew', 553, 18, 30, 44, 28, 'handful'],
  ['peanuts|peanut', 567, 26, 16, 49, 28, 'handful'],
  ['nuts|mixed nuts', 607, 20, 21, 54, 28, 'handful'],
  ['chia seeds|chia', 486, 17, 42, 31, 12, 'tbsp'],
  ['avocado', 160, 2, 9, 15, 150, 'avocado'],
  ['hummus|houmous', 166, 7.9, 14, 9.6, 30, 'portion'],
  ['mayonnaise|mayo', 680, 1, 0.6, 75, 14, 'tbsp'],
  ['ketchup', 112, 1.7, 26, 0.1, 17, 'tbsp'],
  ['honey', 304, 0.3, 82, 0, 21, 'tbsp'],
  ['jam|jelly', 278, 0.4, 69, 0.1, 20, 'tbsp'],
  ['sugar', 387, 0, 100, 0, 4, 'tsp'],
  ['nutella|chocolate spread', 539, 6, 58, 31, 15, 'tbsp'],
  // grains, starch
  ['rice|white rice|cooked rice', 130, 2.7, 28, 0.3, 180, 'portion', 158],
  ['brown rice', 123, 2.7, 26, 1, 180, 'portion', 195],
  ['pasta|spaghetti|penne|noodle pasta|macaroni', 158, 5.8, 31, 0.9, 200, 'portion', 140],
  ['noodles|egg noodles|rice noodles', 138, 4.5, 25, 2, 200, 'portion', 160],
  ['instant noodles|ramen|cup noodles', 436, 10, 60, 17, 85, 'pack'],
  ['bread|toast|white bread|slice of bread', 265, 9, 49, 3.2, 30, 'slice'],
  ['wholemeal bread|whole wheat bread|brown bread|wholegrain bread|sourdough', 247, 13, 41, 3.4, 32, 'slice'],
  ['bagel', 257, 10, 50, 1.6, 100, 'bagel'],
  ['wrap|tortilla', 312, 8, 52, 8, 60, 'wrap'],
  ['pita|pitta', 275, 9, 56, 1.2, 60, 'pita'],
  ['croissant', 406, 8, 46, 21, 60, 'croissant'],
  ['oats|oatmeal dry|rolled oats', 389, 17, 66, 7, 40, 'portion', 80],
  ['porridge|oatmeal', 71, 2.5, 12, 1.5, 250, 'bowl', 234],
  ['cereal|cornflakes|corn flakes', 357, 7.5, 84, 0.4, 30, 'bowl', 28],
  ['granola', 471, 10, 64, 20, 45, 'portion', 120],
  ['muesli', 340, 10, 66, 6, 45, 'portion', 85],
  ['pancake|pancakes', 227, 6.4, 28, 10, 40, 'pancake'],
  ['waffle|waffles', 291, 8, 33, 14, 75, 'waffle'],
  ['potato|potatoes|boiled potato', 87, 1.9, 20, 0.1, 170, 'potato'],
  ['mashed potato|mash', 106, 2, 16, 4, 200, 'portion', 210],
  ['baked potato|jacket potato', 93, 2.5, 21, 0.1, 220, 'potato'],
  ['sweet potato', 90, 2, 21, 0.2, 150, 'sweet potato'],
  ['fries|french fries|chips', 312, 3.4, 41, 15, 117, 'portion'],
  ['crisps|potato chips', 536, 7, 53, 34, 30, 'bag'],
  ['quinoa', 120, 4.4, 21, 1.9, 185, 'portion', 185],
  ['couscous', 112, 3.8, 23, 0.2, 160, 'portion', 157],
  ['rice cake|rice cakes', 387, 8, 82, 3, 9, 'cake'],
  ['popcorn', 387, 13, 78, 4.5, 30, 'bag', 8],
  // meals
  ['pizza|pizza slice|slice of pizza', 266, 11, 33, 10, 107, 'slice'],
  ['burger|cheeseburger|hamburger', 263, 15, 24, 12, 220, 'burger'],
  ['sandwich|sub', 250, 12, 28, 10, 200, 'sandwich'],
  ['burrito', 206, 9, 25, 8, 300, 'burrito'],
  ['kebab|doner|gyro|shawarma', 215, 12, 20, 10, 350, 'kebab'],
  ['sushi|sushi roll|maki', 140, 5, 28, 1.5, 30, 'piece'],
  ['lasagna|lasagne', 135, 8, 13, 5.5, 300, 'portion'],
  ['spaghetti bolognese|bolognese|spag bol', 130, 7, 15, 4.5, 350, 'plate'],
  ['curry|chicken curry', 150, 12, 6, 9, 300, 'portion'],
  ['stir fry|stirfry', 120, 8, 10, 5, 300, 'portion'],
  ['soup', 50, 2.5, 7, 1.5, 300, 'bowl'],
  ['salad|green salad|side salad', 20, 1.4, 3.5, 0.2, 100, 'bowl'],
  ['caesar salad', 190, 7, 7, 15, 200, 'bowl'],
  ['chili|chilli|chili con carne', 105, 8, 9, 4, 300, 'bowl'],
  ['mac and cheese|mac n cheese', 164, 7, 17, 7.5, 250, 'portion'],
  ['fried rice', 163, 4.5, 24, 5.5, 250, 'portion'],
  ['taco|tacos', 226, 9, 20, 12, 90, 'taco'],
  // fruit
  ['banana|bananas', 89, 1.1, 23, 0.3, 118, 'banana', 150],
  ['apple|apples', 52, 0.3, 14, 0.2, 182, 'apple', 125],
  ['orange|oranges', 47, 0.9, 12, 0.1, 130, 'orange'],
  ['strawberries|strawberry|berries', 32, 0.7, 7.7, 0.3, 150, 'portion', 150],
  ['blueberries|blueberry', 57, 0.7, 14, 0.3, 75, 'handful', 148],
  ['raspberries|raspberry', 52, 1.2, 12, 0.7, 75, 'handful', 123],
  ['grapes|grape', 69, 0.7, 18, 0.2, 150, 'portion', 150],
  ['pear|pears', 57, 0.4, 15, 0.1, 178, 'pear'],
  ['peach|peaches|nectarine', 39, 0.9, 10, 0.3, 150, 'peach'],
  ['mango|mangoes', 60, 0.8, 15, 0.4, 200, 'mango', 165],
  ['pineapple', 50, 0.5, 13, 0.1, 165, 'portion', 165],
  ['watermelon|melon', 30, 0.6, 8, 0.2, 280, 'slice', 152],
  ['kiwi|kiwis', 61, 1.1, 15, 0.5, 75, 'kiwi'],
  ['dates|date|medjool', 282, 2.5, 75, 0.4, 8, 'date'],
  ['raisins', 299, 3, 79, 0.5, 30, 'handful', 145],
  ['dried fruit', 300, 2.5, 75, 0.5, 30, 'handful'],
  // veg & legumes
  ['broccoli', 34, 2.8, 7, 0.4, 90, 'portion', 91],
  ['carrot|carrots', 41, 0.9, 10, 0.2, 61, 'carrot', 128],
  ['tomato|tomatoes', 18, 0.9, 3.9, 0.2, 123, 'tomato', 180],
  ['cucumber', 15, 0.7, 3.6, 0.1, 300, 'cucumber', 120],
  ['spinach', 23, 2.9, 3.6, 0.4, 30, 'handful', 30],
  ['lettuce', 15, 1.4, 2.9, 0.2, 50, 'portion', 36],
  ['pepper|peppers|bell pepper', 31, 1, 6, 0.3, 120, 'pepper', 150],
  ['onion|onions', 40, 1.1, 9, 0.1, 110, 'onion', 160],
  ['mushrooms|mushroom', 22, 3.1, 3.3, 0.3, 70, 'portion', 70],
  ['corn|sweetcorn', 96, 3.4, 21, 1.5, 145, 'portion', 145],
  ['peas', 81, 5, 14, 0.4, 80, 'portion', 145],
  ['green beans', 31, 1.8, 7, 0.2, 80, 'portion', 125],
  ['beans|black beans|kidney beans|baked beans', 127, 8.7, 23, 0.5, 130, 'portion', 177],
  ['chickpeas|garbanzo', 164, 8.9, 27, 2.6, 130, 'portion', 164],
  ['lentils', 116, 9, 20, 0.4, 150, 'portion', 198],
  ['zucchini|courgette', 17, 1.2, 3.1, 0.3, 200, 'zucchini'],
  ['cauliflower', 25, 1.9, 5, 0.3, 100, 'portion', 107],
  ['vegetables|veggies|veg|mixed vegetables', 50, 2.5, 9, 0.4, 100, 'portion', 150],
  // sweets & snacks
  ['chocolate|milk chocolate|chocolate bar', 535, 7.7, 59, 30, 45, 'bar'],
  ['dark chocolate', 598, 7.8, 46, 43, 20, 'square'],
  ['cookie|cookies|biscuit|biscuits', 488, 5, 64, 24, 15, 'cookie'],
  ['cake|slice of cake', 371, 4, 53, 16, 80, 'slice'],
  ['muffin', 377, 5, 54, 16, 110, 'muffin'],
  ['donut|doughnut', 452, 5, 51, 25, 60, 'donut'],
  ['granola bar|cereal bar|muesli bar', 471, 10, 64, 20, 40, 'bar'],
  ['candy|sweets|gummies', 350, 4, 80, 1, 40, 'bag'],
  // drinks (per 100 ml)
  ['coffee|black coffee|espresso|americano', 2, 0.3, 0, 0, 240, 'cup'],
  ['latte|cappuccino|flat white', 54, 3, 5, 2.5, 300, 'cup'],
  ['tea', 1, 0, 0.2, 0, 240, 'cup'],
  ['orange juice|juice|oj', 45, 0.7, 10, 0.2, 250, 'glass', 248],
  ['apple juice', 46, 0.1, 11, 0.1, 250, 'glass', 248],
  ['smoothie', 60, 1, 13, 0.5, 300, 'glass'],
  ['cola|coke|soda|soft drink|pepsi|sprite|fanta', 42, 0, 10.6, 0, 330, 'can'],
  ['diet coke|diet soda|coke zero|pepsi max', 0.3, 0, 0, 0, 330, 'can'],
  ['energy drink|red bull|monster', 45, 0, 11, 0, 250, 'can'],
  ['sports drink|gatorade|powerade', 26, 0, 6, 0, 500, 'bottle'],
  ['beer|lager|pint', 43, 0.5, 3.6, 0, 500, 'beer'],
  ['wine|red wine|white wine', 83, 0.1, 2.6, 0, 150, 'glass'],
  ['vodka|whiskey|whisky|rum|gin|tequila|shot', 231, 0, 0, 0, 40, 'shot'],
  ['water|sparkling water', 0, 0, 0, 0, 250, 'glass']
];
export const FOODS = F.map(([n, kcal, p, c, f, unit, label, cup]) => { const names = n.split('|'); return { name: names[0].replace(/^./, x => x.toUpperCase()), names, kcal, p, c, f, unit, label, cup }; });

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25, couple: 2, few: 3, some: 1 };
// generic grams for household units (food-specific cup/unit take priority)
const UNITS = {
  g: 1, gr: 1, gram: 1, grams: 1, kg: 1000, ml: 1, l: 1000, litre: 1000, liter: 1000, oz: 28.35, ounce: 28.35, ounces: 28.35, lb: 453.6, lbs: 453.6,
  cup: 240, cups: 240, tbsp: 15, tablespoon: 15, tablespoons: 15, tsp: 5, teaspoon: 5, teaspoons: 5,
  glass: 250, glasses: 250, bowl: 300, bowls: 300, can: 330, cans: 330, tin: 330, bottle: 500, bottles: 500, pint: 568, pints: 568, shot: 40, shots: 40,
  handful: 30, handfuls: 30, scoop: 30, scoops: 30, slice: 0, slices: 0, piece: 0, pieces: 0, serving: 0, servings: 0, portion: 0, portions: 0, plate: 0, bar: 0, bars: 0, pot: 0, pack: 0, bag: 0, square: 0, squares: 0
};
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAME_INDEX = FOODS.flatMap(f => f.names.map(n => ({ f, n, re: new RegExp(`(^|[^a-z])${escRe(n)}(e?s)?([^a-z]|$)`) }))).sort((a, b) => b.n.length - a.n.length);

export function matchFood(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  for (const x of NAME_INDEX) if (x.re.test(t)) return x.f;
  return null;
}

export function macrosFor(food, grams) {
  const k = grams / 100;
  return { kcal: Math.round(food.kcal * k), protein: +(food.p * k).toFixed(1), carbs: +(food.c * k).toFixed(1), fat: +(food.f * k).toFixed(1) };
}

/** "2 eggs, 150g chicken and a banana" → [{text, food, grams, qty, unit}] */
export function parseFoods(text) {
  const chunks = String(text || '').toLowerCase().replace(/\bwith\b/g, ',').split(/\s*(?:,|;|\n|\+|&|\band\b|\bplus\b)\s*/).map(s => s.trim()).filter(Boolean);
  return chunks.map(raw => {
    let s = raw.replace(/^(i (had|ate|drank)|had|ate|drank|some)\s+/, '').trim();
    let qty = null, unit = null;
    const fr = s.match(/^(\d+)\s*\/\s*(\d+)/);
    const m = fr ? null : s.match(/^(\d+(?:[.,]\d+)?)\s*([a-z]+)?\b/);
    if (fr) { qty = +fr[1] / +fr[2]; s = s.slice(fr[0].length).trim(); }
    else if (m) { qty = parseFloat(m[1].replace(',', '.')); if (m[2] && m[2] in UNITS) unit = m[2]; s = s.slice(m[0].length - (m[2] && !(m[2] in UNITS) ? m[2].length : 0)).trim(); }
    else { const w = s.match(/^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|half|quarter|couple|few)\b(\s+of)?(\s+an?)?/); if (w) { qty = NUM[w[1]]; s = s.slice(w[0].length).trim(); } }
    if (!unit) { const u = s.match(/^([a-z]+)\b(\s+of)?/); if (u && u[1] in UNITS) { unit = u[1]; s = s.slice(u[0].length).trim(); } }
    s = s.replace(/^of\s+/, '').trim();
    if (qty == null) {   // amount written after the food: "oats 80g", "chicken 200 g", "eggs x3"
      const t = s.match(/\s+(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|kg|ml|l|oz|cups?|tbsp|tsp|slices?|pieces?)?\s*$/) || s.match(/\s+x\s*(\d+)\s*$/);
      if (t) { qty = parseFloat(t[1].replace(',', '.')); if (t[2]) unit = t[2]; s = s.slice(0, t.index).trim(); }
    }
    if (qty == null) qty = 1;
    const food = matchFood(s) || matchFood(raw);
    let grams = null;
    if (food) {
      if (!unit) grams = qty * food.unit;
      else if (/^cups?$/.test(unit)) grams = qty * (food.cup || 240);
      else if (UNITS[unit] === 0) grams = qty * food.unit;
      else if (/^(glass|glasses|bowl|bowls|can|cans|tin|bottle|bottles|pint|pints|shot|shots|handful|handfuls|scoop|scoops)$/.test(unit) && food.label && unit.startsWith(food.label.slice(0, 3))) grams = qty * food.unit;
      else grams = qty * UNITS[unit];
      grams = Math.round(grams);
    }
    const amount = unit ? `${+qty.toFixed(2)} ${unit}` : qty !== 1 ? `${+qty.toFixed(2)}×` : '';
    return { text: raw, query: s || raw, food, grams, qty, unit, amount };
  });
}

/** Search Open Food Facts (free, no key) for things not in the built-in list. */
export async function searchFoods(q, signal) {
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=8&fields=product_name,brands,nutriments,serving_quantity`;
  let j;
  for (let attempt = 0; ; attempt++) {   // the service often answers 503 for a moment, so try again before giving up
    try {
      const r = await fetch(url, { signal });
      if (!r.ok) throw new Error('search failed');
      j = await r.json();
      break;
    } catch (e) {
      if (signal?.aborted || attempt >= 3) throw e;
      await new Promise(ok => setTimeout(ok, 500 * (attempt + 1)));
    }
  }
  return (j.products || []).map(p => {
    const n = p.nutriments || {};
    const kcal = n['energy-kcal_100g'] ?? (n['energy_100g'] ? n['energy_100g'] / 4.184 : null);
    if (kcal == null || !p.product_name) return null;
    return { name: (p.product_name + (p.brands ? ` · ${p.brands.split(',')[0]}` : '')).slice(0, 80), names: [], kcal: +kcal, p: +(n.proteins_100g || 0), c: +(n.carbohydrates_100g || 0), f: +(n.fat_100g || 0), unit: +p.serving_quantity || 100, label: p.serving_quantity ? 'serving' : '100 g', ext: true };
  }).filter(Boolean).slice(0, 6);
}
