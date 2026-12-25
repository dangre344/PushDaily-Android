/* global __dirname */
// Builds constants/recipeIndex.json from TheMealDB (developer machine only).
//   node scripts/recipes/build-index.js <meals.json>
// One row: [id, name, category, area, diet, photo, main ingredients, kcal, protein, carbs, fat, grams];
// the last five are missing when the amounts could not be worked out.
// meals.json = every meal from the API's search.php?f=<letter> calls.
const fs = require("fs");
const path = require("path");
const { nutritionOf, rowFor } = require("./nutrition");

const AREA = {
  Argentina: "Argentinian", Venezuela: "Venezuelan", Netherlands: "Dutch", Norway: "Norwegian", India: "Indian",
  "United States": "American", France: "French", Slovakia: "Slovak", "Saudi Arabian": "Saudi",
};
const MEAT_CATS = /^(Beef|Chicken|Lamb|Pork|Goat|Seafood)$/;
const MEAT =
  /beef|chicken|lamb|pork|bacon|\bham\b|gammon|sausage|chorizo|salami|pepperoni|prosciutto|pancetta|lardon|veal|venison|rabbit|duck|goose|turkey|goat(?!.?s? cheese)|mutton|steak|mince(?!d garlic|d ginger|d onion)|brisket|oxtail|liver|kidney(?! bean)|suet|lard\b|dripping|gelatin|marshmallow|fish|salmon|tuna|cod\b|haddock|anchov|sardine|mackerel|herring|trout|prawn|shrimp|crab|lobster|squid|octopus|mussel|clam|oyster|scallop|seafood|worcester|dashi|kielbasa|pudding black|black pudding|\bmeat|bratwurst|frankfurter|hot dog|snapper|halibut|monkfish|tilapia|eel\b|bass\b|caviar|\broe\b|bone marrow|chicharr|guanciale|morcilla|caesar dressing|kimchi|bonito|pilchard|turbot|hake|frog|salt ?fish|conch\b|conchs|snail|trotter|escargot|foie|p[âa]t[ée]\b|^stock|stock pot/;
const EGG = /\beggs?\b(?! ?plant)|egg (white|yolk|noodle|wash)|mayonn?aise|\bmayo\b|aioli|meringue|brioche|ladyfinger|sponge finger|tartare? sauce|custard(?! powder)|salad cream|christmas pudding|marzipan/;

const itemsOf = (m) => {
  const out = [];
  for (let i = 1; i <= 20; i++) {
    const name = String(m[`strIngredient${i}`] || "").trim().toLowerCase();
    if (name) out.push({ name, measure: String(m[`strMeasure${i}`] || "").trim() });
  }
  return out;
};

/** "n" (meat or fish), "e" (egg) or "v". When unsure, never "v". */
const dietOf = (m, items) => {
  const list = items.map((i) => i.name);
  if (MEAT_CATS.test(m.strCategory) || list.some((n) => MEAT.test(n))) return "n";
  // The steps or the title may mention meat that the ingredient list leaves out.
  const text = `${m.strMeal} ${m.strInstructions}`.toLowerCase().replace(/meat ?free|meatless|vegetarian [a-z]+|until .{0,20}fish/g, "");
  if (/\b(chicken|beef|pork|lamb|bacon|sausages?|prawns?|shrimp|mince|tuna|salmon|ham|anchov\w+|gelatine?|lard|meat|fish|salt ?fish|frog|chorizo|turkey|duck|crab|squid)\b/.test(text)) return "n";
  return list.some((n) => EGG.test(n)) || /\beggs?\b/.test(text) ? "e" : "v";
};

// Main ingredients, so a search for "paneer" or "oats" finds more than titles.
const PLAIN = /\b(salt|sugar|water|oil|butter|flour|onions?|garlic|pepper|stock|vinegar|parsley|coriander|cornstarch|milk|cream|baking|vanilla|juice|sauce)\b/;
const mainsOf = (m, items) => {
  const title = m.strMeal.toLowerCase();
  const names = items.map((i) => i.name).filter((n) => !PLAIN.test(n) && !title.includes(n) && (rowFor(n)?.[5] ?? 0) > 5);
  return [...new Set(names)].slice(0, 7).join(",");
};

const build = (meals) => {
  const why = {};
  const rows = meals
    .filter((m) => m.idMeal && m.strMeal && m.strMealThumb && String(m.strInstructions || "").length > 40)
    .map((m) => {
      const items = itemsOf(m);
      const n = nutritionOf(items, m.strCategory);
      if (n.why) why[n.why] = (why[n.why] || 0) + 1;
      const img = m.strMealThumb.match(/\/images\/media\/meals\/([\w-]+\.\w+)/)?.[1];
      if (!img || items.length < 2) return null;
      const area = AREA[m.strArea] || m.strArea || "";
      return [Number(m.idMeal), m.strMeal.trim().replace(/\s+/g, " "), m.strCategory, area, dietOf(m, items), img, mainsOf(m, items), ...(n.why ? [] : [n.kcal, n.p, n.c, n.f, n.g])];
    })
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0]);
  return { rows, why };
};

module.exports = { build, itemsOf, dietOf };

if (require.main === module) {
  const { rows, why } = build(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
  fs.writeFileSync(path.join(__dirname, "../../constants/recipeIndex.json"), "[\n" + rows.map((r) => JSON.stringify(r)).join(",\n") + "\n]\n");
  const c = (d) => rows.filter((r) => r[4] === d).length;
  console.log(`${rows.length} recipes: veg ${c("v")}, egg ${c("e")}, non-veg ${c("n")}; with nutrition ${rows.filter((r) => r.length > 7).length}`);
  console.log(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 60).map((x) => x.reverse().join("× ")).join(" ; "));
}
