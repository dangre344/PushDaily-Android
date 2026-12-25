// Typical nutrition per 100 g (standard USDA FoodData Central values, rounded):
// [pattern, kcal, protein, carbs, fat, grams for "1", grams per cup]
// The first match wins, so specific names come before general ones.
const OIL = [884, 0, 0, 100];
const T = [
  // seasonings that weigh almost nothing in calories
  [/\bsalt\b(?! cod| beef|ed)|bay lea|cinnamon stick|star anise|saffron|vanilla pod|vanilla bean|lemongrass|lemon grass|kaffir|lime lea|curry lea|bouquet garni|food colou?ring|msg|seasoning$|^seasoning/, 0, 0, 0, 0, 2, 60],
  [/baking powder|bicarbonate|baking soda|cream of tartar|gelatin|yeast|agar|pectin/, 80, 5, 20, 0, 7, 190],
  [/^(cold |warm |boiling |hot |iced |lukewarm )?water$|^ice( cubes)?$|soda water|sparkling water/, 0, 0, 0, 0, 240, 240],
  [/stock cube|bouillon|stock pot|stock powder/, 240, 15, 20, 12, 10, 120],
  [/stock|broth|dashi/, 7, 0.8, 0.6, 0.2, 240, 240],
  [/red wine vinegar|vinegar/, 20, 0, 0.7, 0, 15, 240],
  // spice pastes and sauces
  [/curry paste|harissa|gochujang|doubanjiang|bean paste|miso|chil+i paste|chipotle|sambal|shrimp paste/, 170, 6, 22, 5, 15, 250],
  [/tamarind/, 240, 3, 62, 0.6, 15, 240],
  [/fish sauce/, 35, 5, 4, 0, 18, 290],
  [/oyster sauce/, 51, 1.4, 11, 0.3, 18, 290],
  [/sweet chil+i sauce|barbe[cq]ue sauce|bbq sauce|hoisin|teriyaki|plum sauce|duck sauce/, 200, 1.5, 46, 1, 18, 280],
  [/soy sauce|tamari|kecap|ponzu/, 60, 8, 7, 0.5, 16, 255],
  [/worcester/, 78, 0, 19, 0, 17, 275],
  [/hot ?sauce|tabasco|sriracha|buffalo sauce/, 40, 1, 7, 0.5, 5, 250],
  [/ketchup/, 101, 1, 27, 0.1, 17, 240],
  [/mayonn?aise|\bmayo\b|aioli|tartare? sauce/, 680, 1, 1, 75, 14, 220],
  [/salad cream|caesar dressing|ranch/, 430, 1.5, 7, 44, 15, 240],
  [/pesto/, 460, 5, 8, 45, 16, 240],
  [/mustard seed/, 508, 26, 28, 36, 3, 180],
  [/mustard/, 66, 4, 6, 4, 5, 250],
  [/horseradish|wasabi/, 60, 1.5, 12, 0.7, 15, 240],
  // sweet
  [/condensed milk/, 321, 8, 54, 9, 397, 306],
  [/dulce de leche|caramel( sauce)?$|toffee/, 315, 7, 55, 7, 20, 300],
  [/honey|golden syrup|corn syrup|glucose syrup|treacle|molasses|agave|date syrup/, 304, 0.3, 80, 0, 21, 335],
  [/maple syrup|grenadine/, 262, 0, 67, 0, 20, 320],
  [/icing sugar|powdered sugar|confection/, 389, 0, 99, 0, 8, 120],
  [/sugar|jaggery|sweetener/, 387, 0, 100, 0, 4, 200],
  [/jam$|jelly|marmalade|preserve|conserve/, 270, 0.4, 68, 0.1, 20, 320],
  [/nutella|chocolate spread|hazelnut spread/, 540, 5, 62, 30, 18, 290],
  [/cocoa|cacao powder/, 228, 20, 58, 14, 5, 85],
  [/white chocolate/, 539, 6, 59, 32, 100, 170],
  [/milk chocolate/, 535, 8, 59, 30, 100, 170],
  [/chocolate/, 550, 6, 55, 35, 100, 170],
  [/custard powder/, 360, 0.5, 88, 0.5, 8, 125],
  [/custard/, 110, 3.5, 15, 4, 250, 250],
  [/vanilla extract|vanilla$|vanilla essence|almond extract|orange blossom|rose ?water|peppermint extract/, 100, 0, 8, 0, 4, 208],
  [/ice cream/, 207, 3.5, 24, 11, 70, 140],
  [/marshmallow/, 318, 2, 81, 0, 7, 50],
  // fats and dairy
  [/butter ?milk/, 45, 3.3, 5, 1.2, 245, 245],
  [/peanut butter|almond butter|tahini/, 595, 22, 21, 51, 16, 256],
  [/butter beans/, 95, 6, 17, 0.4, 400, 180],
  [/ghee/, 876, 0, 0, 99, 14, 205],
  [/butternut/, 45, 1, 12, 0.1, 900, 140],
  [/\bbutter\b|margarine/, 717, 0.9, 0.1, 81, 15, 227],
  [/\boil\b|lard|shortening|dripping|goose fat|duck fat/, ...OIL, 14, 218],
  [/suet/, 850, 1.5, 0, 94, 15, 120],
  [/coconut cream/, 330, 3.6, 7, 35, 160, 240],
  [/coconut milk/, 197, 2, 3, 21, 400, 240],
  [/coconut water/, 19, 0.7, 4, 0.2, 240, 240],
  [/desiccated coconut|shredded coconut|coconut flakes|dried coconut/, 660, 7, 24, 65, 5, 85],
  [/coconut/, 354, 3.3, 15, 33, 400, 80],
  [/double cream|heavy cream|whipping cream|clotted cream|whipped cream/, 345, 2.8, 2.8, 36, 240, 238],
  [/single cream|light cream|half and half/, 191, 3, 4, 19, 240, 240],
  [/sour cream|cr[eè]me fra[iî]che|soured cream/, 198, 2.4, 4.6, 19, 230, 230],
  [/mascarpone/, 430, 5, 4, 44, 250, 240],
  [/cream cheese/, 342, 6, 4, 34, 225, 232],
  [/ice cream|(^| )cream$/, 300, 3, 3.5, 31, 240, 240],
  [/evaporated milk/, 134, 7, 10, 7.6, 354, 252],
  [/almond milk|soy milk|soya milk|oat milk/, 40, 2, 4, 1.8, 240, 240],
  [/milk powder|powdered milk|dried milk/, 496, 26, 38, 27, 8, 128],
  [/milk/, 61, 3.2, 4.8, 3.3, 244, 244],
  [/gree[ck] yog|gree[ck] style yog/, 97, 9, 4, 5, 150, 245],
  [/yog/, 61, 3.5, 4.7, 3.3, 150, 245],
  [/cottage cheese|quark/, 98, 11, 3.4, 4.3, 225, 225],
  [/ricotta/, 174, 11, 3, 13, 250, 246],
  [/paneer|halloumi/, 320, 21, 3, 25, 225, 130],
  [/feta/, 265, 14, 4, 21, 200, 150],
  [/mozzarella/, 300, 22, 2.2, 22, 125, 113],
  [/parmesan|parmigiano|pecorino|grana/, 420, 36, 9, 27, 20, 90],
  [/cheese|gruy[eè]re|cheddar|brie|stilton|gouda|emmental|provolone|queso|raclette/, 395, 24, 2.5, 32, 28, 113],
  // eggs
  [/egg yolk/, 322, 16, 3.6, 27, 17, 243],
  [/egg white/, 52, 11, 0.7, 0.2, 33, 243],
  [/egg noodle/, 384, 14, 71, 4.4, 60, 60],
  [/egg ?plant|aubergine|brinjal|baingan/, 25, 1, 6, 0.2, 300, 82],
  [/egg wash/, 143, 12.6, 0.7, 9.5, 25, 243],
  [/\beggs?\b/, 143, 12.6, 0.7, 9.5, 50, 243],
  // meat and fish (raw)
  [/chicken (breast|fillet)|turkey breast/, 120, 22.5, 0, 2.6, 175, 140],
  [/chicken (thigh|leg|drumstick|wing)|turkey (leg|thigh)/, 190, 17.5, 0, 13, 130, 140],
  [/chicken liver|liver/, 125, 18, 2, 4.5, 40, 200],
  [/turkey mince|ground turkey|ground chicken|chicken mince/, 148, 19, 0, 8, 450, 225],
  [/chicken/, 190, 18.5, 0, 12.5, 1200, 140],
  [/turkey/, 145, 21, 0, 6, 1000, 140],
  [/duck/, 250, 17, 0, 20, 300, 140],
  [/bacon|pancetta|lardon|streaky|guanciale/, 400, 13, 1, 38, 25, 140],
  [/prosciutto|parma ham|serrano/, 230, 26, 0.5, 14, 15, 140],
  [/\bham\b|gammon/, 145, 20, 1.5, 6, 30, 140],
  [/chorizo|pepperoni|salami|kielbasa|andouille|black pudding|morcilla/, 420, 21, 3, 36, 60, 140],
  [/sausage|bratwurst|frankfurter/, 300, 13, 4, 26, 65, 140],
  [/pork (belly)/, 518, 9, 0, 53, 500, 140],
  [/pork (chop|loin|fillet|tenderloin|steak)/, 165, 21, 0, 8.5, 170, 140],
  [/pork/, 235, 18, 0, 18, 500, 225],
  [/(minced|ground) (beef|steak)|beef mince|mince(d)? beef/, 254, 17, 0, 20, 500, 225],
  [/(lamb|mutton).*(mince|ground)|(minced|ground) lamb/, 282, 16.5, 0, 23, 500, 225],
  [/lamb|mutton/, 230, 18, 0, 17, 500, 140],
  [/goat/, 109, 21, 0, 2.3, 500, 140],
  [/veal|venison|rabbit/, 130, 21, 0, 4.5, 500, 140],
  [/oxtail|short rib|beef rib/, 260, 18, 0, 20, 500, 140],
  [/corned beef|salt beef/, 200, 15, 0.5, 15, 340, 140],
  [/beef|steak|brisket/, 190, 20, 0, 12, 225, 140],
  [/smoked salmon/, 117, 18, 0, 4.3, 30, 136],
  [/salmon|trout/, 200, 20, 0, 13, 150, 136],
  [/anchov/, 210, 29, 0, 10, 4, 100],
  [/sardine|mackerel|herring|pilchard/, 205, 20, 0, 13.5, 100, 140],
  [/tuna/, 116, 25, 0, 1, 145, 150],
  [/salt ?cod|salted cod|dried fish|stockfish/, 290, 63, 0, 2.4, 200, 140],
  [/prawn|shrimp|crab|lobster|crayfish|langoustine|scallop/, 85, 19, 0.5, 0.8, 12, 145],
  [/squid|octopus|cuttlefish/, 90, 16, 3, 1.3, 200, 140],
  [/mussel|clam|oyster|cockle/, 80, 12, 4, 2, 15, 150],
  [/\bcod\b|haddock|monkfish|white fish|sea bass|tilapia|snapper|halibut|pollock|\bfish\b|hake|plaice|sole$|catfish|swordfish|turbot|eel/, 95, 19, 0, 1.8, 150, 140],
  // starches
  [/rice (vermicelli|noodle|stick)|glass noodle|vermicelli|cellophane/, 360, 5, 82, 0.6, 60, 60],
  [/rice flour|rice powder/, 366, 6, 80, 1.4, 10, 158],
  [/rice paper|spring roll wrapper|wonton|gyoza|dumpling/, 290, 8, 60, 1.2, 8, 60],
  [/rice wine|mirin|sake|shaohsing|shaoxing/, 130, 0.3, 12, 0, 15, 240],
  [/rice/, 362, 7, 80, 0.7, 185, 190],
  [/noodle|udon|soba|ramen/, 350, 11, 72, 1.8, 90, 60],
  [/lasagne sheet|spaghetti|macaroni|penne|pasta|tagliatelle|fettuc|linguine|rigatoni|farfalle|orzo|fusilli|bowtie|lasagna|paccheri|vermicelli/, 371, 13, 75, 1.5, 85, 105],
  [/couscous|bulgu?r|freekeh|pearl barley|barley|farro/, 360, 12, 76, 1.3, 175, 180],
  [/quinoa/, 368, 14, 64, 6, 170, 170],
  [/polenta|cornmeal|corn meal|masa|semolina|grits/, 362, 9, 76, 2, 160, 160],
  [/oat|muesli|granola/, 380, 13, 67, 6.8, 40, 90],
  [/corn ?flour|corn ?starch|potato starch|tapioca|starch|arrowroot/, 370, 0.3, 90, 0.1, 8, 125],
  [/gram flour|besan|chickpea flour/, 387, 22, 58, 6.7, 10, 92],
  [/ground almond|almond flour|almond meal/, 580, 21, 21, 51, 7, 100],
  [/puff pastry/, 480, 6, 38, 34, 375, 150],
  [/filo|phyllo/, 299, 7, 53, 6, 15, 150],
  [/pastry|pie crust/, 450, 5.5, 44, 28, 375, 150],
  [/flour(?! tortilla)/, 364, 10, 76, 1, 8, 125],
  [/bread ?crumb|panko/, 395, 13, 72, 5, 10, 108],
  [/tortilla|taco shell|wrap/, 300, 8, 50, 7.5, 45, 100],
  [/naan|pita|flatbread|chapati|roti|lavash/, 280, 9, 55, 2.5, 65, 60],
  [/baguette|ciabatta/, 270, 9, 55, 2, 250, 45],
  [/croissant|brioche/, 390, 8, 45, 20, 57, 45],
  [/\bbuns?\b|\brolls?\b|muffin|bagel/, 275, 9, 50, 4, 60, 45],
  [/bread|crouton|toast/, 265, 9, 49, 3.2, 30, 45],
  [/digestive|graham|biscuit|cracker|oreo|cookie|shortbread|ladyfinger|sponge finger/, 480, 6.5, 66, 21, 12, 100],
  [/fries|chips$/, 200, 3, 30, 8, 150, 120],
  // nuts, seeds, pulses
  [/pine nut|pecan|macadamia/, 680, 11, 14, 69, 2, 115],
  [/almond|hazelnut|walnut|cashew|pistachio|peanut|\bnuts?\b/, 600, 19, 23, 50, 1.3, 135],
  [/sesame seed|sunflower seed|pumpkin seed|chia|flax|poppy seed/, 565, 19, 24, 48, 3, 140],
  [/hummus|houmous/, 170, 8, 14, 10, 200, 245],
  [/tofu/, 100, 11, 2.5, 6, 350, 250],
  [/(dried|dry) .*(bean|chickpea|pea)|split pea|lentil|\bd(h)?al\b|urad|moong|toor/, 352, 24, 62, 1.3, 190, 190],
  [/refried bean/, 90, 5.5, 14, 1.2, 400, 240],
  [/baked bean/, 94, 5, 21, 0.4, 400, 250],
  [/bean ?sprout/, 30, 3, 6, 0.2, 100, 104],
  [/green bean|french bean|runner bean|string bean|mangetout|snow pea|sugar snap|long bean/, 33, 2, 7.2, 0.2, 5, 110],
  [/broad bean|fava|edamame/, 95, 8, 14, 1, 100, 160],
  [/chick ?pea|garbanzo/, 125, 7, 19, 2.3, 400, 160],
  [/bean/, 115, 7.5, 20, 0.5, 400, 175],
  // vegetables
  [/sun-?dried tomato/, 235, 9, 40, 8, 8, 55],
  [/tomato (puree|paste)|pur[eé]e?d tomato/, 82, 4.3, 19, 0.5, 16, 260],
  [/passata|tomato sauce|marinara|pasta sauce|enchilada sauce|salsa/, 40, 1.4, 7.5, 0.6, 400, 245],
  [/(tin|can|chop|crush).*tomato/, 24, 1.1, 5, 0.2, 400, 240],
  [/cherry tomato|grape tomato/, 20, 0.9, 4, 0.2, 15, 150],
  [/tomato/, 18, 0.9, 3.9, 0.2, 120, 180],
  [/garlic powder|onion powder|garlic salt|onion salt/, 335, 13, 75, 1, 3, 140],
  [/fried onion|crispy onion/, 590, 6, 40, 45, 10, 55],
  [/garlic/, 149, 6.4, 33, 0.5, 4, 136],
  [/shallot|challot/, 72, 2.5, 17, 0.1, 30, 160],
  [/spring onion|scallion|green onion|chive/, 32, 1.8, 7, 0.2, 15, 100],
  [/onion/, 40, 1.1, 9.3, 0.1, 130, 160],
  [/leek/, 61, 1.5, 14, 0.3, 150, 89],
  [/ground ginger|ginger powder/, 335, 9, 72, 4, 2, 86],
  [/ginger garlic/, 110, 4, 24, 0.7, 5, 240],
  [/ginger|galangal/, 80, 1.8, 18, 0.8, 15, 96],
  [/sweet potato|\byam/, 86, 1.6, 20, 0.1, 200, 133],
  [/potato|cassava|plantain|yuca/, 77, 2, 17.5, 0.1, 180, 150],
  [/carrot|parsnip|celeriac|swede|turnip|beet ?root|\bbeets?\b|rutabaga|radish|daikon/, 42, 1, 9.6, 0.2, 75, 128],
  [/sweet ?corn|corn on|corn kernels|\bcorn\b|baby corn/, 86, 3.3, 19, 1.3, 100, 154],
  [/\bpeas?\b/, 81, 5.4, 14, 0.4, 100, 145],
  [/mushroom/, 22, 3.1, 3.3, 0.3, 18, 86],
  [/avocado|guacamole/, 160, 2, 8.5, 14.7, 150, 150],
  [/olive/, 145, 1, 4, 15, 4, 135],
  [/caper/, 23, 2.4, 5, 0.9, 3, 140],
  [/gherkin|pickle|sauerkraut|kimchi|cornichon/, 18, 1, 3.8, 0.2, 35, 145],
  [/scotch bonnet|chilli?es|green chil|red chil|birds?-eye|jalape|serrano|chil+i$|habanero|chil+i pepper/, 40, 2, 9, 0.4, 12, 90],
  [/chil+i|paprika|cayenne|pepper flakes|red pepper flakes/, 300, 13, 54, 14, 2, 110],
  [/^(ground |cracked |fresh |freshly ground |white |sichuan |szechuan )*(black |white |sichuan |szechuan )?pepper(corns?)?$|black pepper|white pepper|peppercorn/, 250, 10, 64, 3, 1, 110],
  [/pepper|capsicum/, 29, 1, 6.3, 0.3, 150, 149],
  [/cucumber|courgette|zucchini|marrow|lettuce|rocket|arugula|celery|watercress|endive|fennel(?! seed)|asparagus|pak choi|bok choy|chard|salad|okra|artichoke|chicory/, 20, 1.3, 3.8, 0.2, 200, 90],
  [/cabbage|kale|broccoli|cauliflower|spinach|brussels|greens|callaloo|sprouts/, 30, 2.4, 5.5, 0.4, 500, 80],
  [/squash|pumpkin/, 35, 1, 8.5, 0.1, 900, 130],
  // fruit
  [/(lemon|lime|orange|clementine).*(zest|peel|rind)|zest/, 45, 1, 12, 0.3, 4, 96],
  [/(lemon|lime) juice/, 23, 0.4, 7, 0.2, 40, 244],
  [/lemons?$|limes?$/, 25, 0.5, 8, 0.2, 60, 200],
  [/juice|cider(?! vinegar)/, 47, 0.4, 11, 0.1, 240, 245],
  [/raisin|sultana|currant|\bdates?\b|medjool|prune|dried (fruit|apricot|cranberr|fig|cherr)|mixed peel|candied/, 290, 2.7, 75, 0.5, 8, 150],
  [/banana/, 89, 1.1, 23, 0.3, 118, 150],
  [/apple sauce/, 60, 0.2, 15, 0.1, 244, 244],
  [/pineapple/, 50, 0.5, 13, 0.1, 900, 165],
  [/apple|pear|peach|plum|nectarine|mango|apricot|kiwi|grape|cherr|fig|pomegranate|orange|clementine|papaya|melon|berr|rhubarb|quince|fruit/, 55, 0.8, 13.5, 0.3, 140, 150],
  // drinks
  [/red wine|white wine|wine|champagne|prosecco|sherry|port$|marsala|madeira/, 90, 0.1, 3.5, 0, 150, 236],
  [/brandy|rum|vodka|whisk|cognac|liqueur|kirsch|bourbon|tequila|amaretto|cointreau/, 240, 0, 5, 0, 30, 222],
  [/beer|stout|guinness|ale$|lager/, 43, 0.5, 3.6, 0, 330, 240],
  [/coffee|espresso|\btea\b/, 2, 0.1, 0, 0, 240, 240],
  [/coca|cola|lemonade|ginger ale/, 42, 0, 10.6, 0, 330, 245],
  // herbs and spices
  [/parsley|cilantro|coriander(?! seed| powder)|basil|mint|dill|thyme|rosemary|oregano|tarragon|sage|marjoram|chervil|herb|sorrel/, 40, 3, 7, 0.7, 5, 30],
  [/cumin|coriander|turmeric|cinnamon|nutmeg|clove|cardam|allspice|garam|masala|curry powder|spice|caraway|fennel seed|fenugreek|mace|sumac|za'?atar|ras el|aniseed|mixed spice|annatto|achiote|asafoetida|cajun|jerk|adobo|kebab/, 330, 12, 58, 13, 2, 100],
];

const FRAC = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875 };
const num = (s) => {
  let t = s.replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, (c) => " " + FRAC[c]).trim();
  const range = t.match(/^([\d.]+)\s*(?:-|–|to)\s*([\d.]+)$/);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  let sum = 0;
  for (const p of t.split(/\s+/)) {
    const f = p.match(/^(\d+)\/(\d+)$/);
    const v = f ? f[1] / f[2] : Number(p);
    if (!Number.isFinite(v)) return null;
    sum += v;
  }
  return sum;
};

const NONE = /to taste|to serve|garnish|topping|to glaze|dusting|for brushing|for greasing|as required|as needed|optional|sprin[kc]l|spinkl|to decorate/;

/** Grams for a measure, 0 for a trace, or null when it can't be worked out. */
const grams = (measure, row) => {
  const [, kcal, , , , each, cup] = row;
  const m = String(measure || "").toLowerCase().replace(/⁄/g, "/").trim();
  if (/for (deep |shallow )?frying|^(for )?frying/.test(m)) return 30; // what the food soaks up, about
  if (!m) return kcal * each < 1500 ? 0 : null; // no amount given: fine for herbs and spices only
  if (NONE.test(m) && !/\d/.test(m)) return 0; // sides and garnish are not counted
  if (/pinch|dash|drops?$/.test(m)) return 0.5;
  if (/splash|drizzle/.test(m)) return 8;
  if (/^(a )?(small )?knob/.test(m) && !/\d/.test(m)) return 15;
  const q = m.match(/^(?:about |approx\.? |around |juice of |zest of |zest and juice of |juice of about |a )?([\d.\s/½¼¾⅓⅔⅛⅜⅝⅞]+(?:\s*(?:-|–|to)\s*[\d.]+)?)\s*(.*)$/);
  if (!q) {
    if (/handful/.test(m)) return Math.min(30, cup / 4);
    if (/bunch/.test(m)) return 40;
    if (/zest/.test(m)) return 4;
    if (/juice/.test(m)) return 40;
    if (/leaves|sprigs?|chopped|grated|sliced|minced|boiled|pod/.test(m)) return kcal <= 100 ? Math.min(each, 130) : kcal * each < 1500 ? 5 : null;
    return null;
  }
  const n = num(q[1]);
  if (n === null || n <= 0) return null;
  const u = q[2].replace(/^[x×]\s*/, "").trim();
  // "2 x 400g tins", "1 (14 oz) can"
  const packed = u.match(/^\(?\s*([\d.]+)\s*(g|oz|ml|ounce)s?\b/);
  if (packed) return n * Number(packed[1]) * (packed[2] === "g" || packed[2] === "ml" ? 1 : 28.35);
  if (/^kg|^kilo/.test(u)) return n * 1000;
  if (/^(g|gr|grams?|gms?)\b/.test(u)) return n;
  if (/^mg\b/.test(u)) return n / 1000;
  if (/^(ml|millilit)/.test(u)) return (n / 240) * cup;
  if (/^cl\b/.test(u)) return (n / 24) * cup;
  if (/^(l|lit(re|er)s?)\b/.test(u)) return (n / 0.24) * cup;
  if (/^(fl\.? ?oz|fluid)/.test(u)) return (n / 8) * cup;
  if (/^(oz|ounces?)\b/.test(u)) return n * 28.35;
  if (/^(lbs?|pounds?)\b/.test(u)) return n * 453.6;
  if (/^(cups?|c)\b/.test(u)) return n * cup;
  if (/^pints?\b/.test(u)) return n * 2 * cup;
  if (/^quarts?\b/.test(u)) return n * 4 * cup;
  if (/^(tbsp?s?|tbs|tblsp?s?|tbls|tablesp\w*|table spoons?)\b/.test(u)) return (n / 16) * cup;
  if (/^(tsp?s?|teasp\w*|tea spoons?)\b/.test(u)) return (n / 48) * cup;
  if (/^(cloves?)\b/.test(u)) return n * (/garlic/.test(row.name) ? 4 : 0.2);
  if (/^(cans?|tins?|jars?)\b/.test(u)) return n * 400;
  if (/^(sticks?)\b/.test(u)) return n * (/butter|margarine/.test(row.name) ? 113 : each);
  if (/^(slices?|rashers?)\b/.test(u)) return n * (each > 60 ? 25 : each);
  if (/^(sprigs?|leaves|leaf|stalks?|pods?)\b/.test(u)) return n * Math.min(each, 40) * (each > 5 ? 1 : 0.4);
  if (/^(bunch|bunches|small bunch|large bunch)\b/.test(u)) return n * 40;
  if (/^(handfuls?|small handful|large handful)\b/.test(u)) return n * Math.min(30, cup / 4);
  if (/^(knobs?|inch|cm|piece|pinch)/.test(u)) return /pinch/.test(u) ? 0.5 * n : n * Math.min(each, 15);
  if (/^(head|heads|bulb)\b/.test(u)) return n * (/garlic/.test(row.name) ? 40 : Math.max(each, 300));
  if (/^(packets?|packs?|packages?|bags?|pots?|bottles?|parts?|servings?|box|boxes|envelopes?|sheets?|scoops?|shots?)\b/.test(u)) return each >= 200 || each <= 10 ? n * each : null;
  const size = /small/.test(u) ? 0.7 : /large|big/.test(u) ? 1.3 : 1;
  if (n > 60) return n; // "200" with no unit: grams in practice
  return n * each * (/egg/.test(row.name) ? 1 : size);
};

// Spellings used by TheMealDB.
const FIX = [
  [/cardomom|cardamon/, "cardamom"], [/tobasco/, "tabasco"], [/hazlenut/, "hazelnut"], [/barbeque/, "barbecue"],
  [/^farine$/, "flour"], [/^cacao$/, "cocoa"], [/grand marnier/, "liqueur"], [/pul biber/, "chilli flakes"],
  [/savou?ry/, "dried herbs"], [/buckwheat/, "barley"], [/pico de gallo/, "salsa"], [/chimichurri/, "pesto"],
  [/barramundi|codfish/, "cod"], [/seafood mix/, "prawns"], [/stir-?fry vegetables|water chestnut|bamboo shoot|morning glory/, "cabbage"],
];
const DRY = /rice(?! (flour|powder|paper|wine|vinegar))|pasta|spaghetti|macaroni|penne|lasagn|tagliatelle|fettuc|linguine|rigatoni|farfalle|orzo|fusilli|noodle|vermicelli|couscous|bulgu?r|barley|quinoa|polenta|cornmeal|semolina|\boat|lentil|split pea|\bd(h)?al\b|(dried|dry) .*(bean|chickpea)/;

const rowFor = (raw) => {
  const name = FIX.reduce((n, [re, to]) => (re.test(n) ? to : n), raw);
  const row = T.find(([re]) => re.test(name));
  if (!row) return null;
  const r = [...row];
  r.name = name;
  return r;
};

// A portion, by kind of dish. Shown to the user next to the numbers.
const PORTION = { Dessert: 100, Side: 150, Starter: 150, Breakfast: 250 };

/** { kcal, p, c, f, g } for one portion, or { why } when it isn't reliable. */
const nutritionOf = (items, category) => {
  const s = [0, 0, 0, 0];
  let weight = 0;
  let water = 0;
  let fryOil = 0;
  let soaked = 0; // water that dry pasta, rice and pulses take up while cooking
  for (const { name, measure } of items) {
    const row = rowFor(name);
    if (!row) return { why: `unknown: ${name}` };
    let g = grams(measure, row);
    if (g === null) return { why: `measure: ${measure || "(none)"} ${name}` };
    if (/\boil\b|lard|shortening/.test(name) && row[1] > 800) {
      fryOil += g;
      if (fryOil > 90) {
        g = Math.max(0, g - (fryOil - 90)); // deep-frying oil mostly stays in the pan
        fryOil = 90;
      }
    }
    if (row[1] <= 7 && row[6] === 240) {
      water += g;
      for (let k = 0; k < 4; k++) s[k] += (row[k + 1] * g) / 100;
      continue;
    }
    weight += g;
    if (row[1] > 300 && DRY.test(name)) soaked += g * 1.4;
    for (let k = 0; k < 4; k++) s[k] += (row[k + 1] * g) / 100;
  }
  if (weight < 80) return { why: "too little weight" };
  const total = weight + Math.max(soaked, Math.min(water, weight)); // the rest boils away or is drained
  const density = (s[0] / total) * 100;
  // Nobody eats 300 g of something this rich: smaller portion for dense dishes.
  const portion = Math.min(PORTION[category] || 300, density > 280 ? 150 : density > 200 ? 200 : 300);
  const [kcal, p, c, f] = s.map((v) => (v / total) * portion);
  const per100 = density;
  const fromMacros = 4 * p + 4 * c + 9 * f;
  if (per100 < 25 || per100 > 560) return { why: `odd density ${Math.round(per100)}` };
  if (Math.abs(fromMacros - kcal) > kcal * 0.25 + 15) return { why: "macros don't add up" };
  return { kcal: Math.round(kcal / 10) * 10, p: Math.round(p), c: Math.round(c), f: Math.round(f), g: portion };
};

module.exports = { T, rowFor, grams, nutritionOf };
