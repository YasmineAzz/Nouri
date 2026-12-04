// Nutrition engine: computes meal totals.
// The server is the single source of truth — anything SAVED is recomputed
// here from food ids + grams; numbers sent by the client are never stored.

//the readJson function
const { readJson } = require("./storage");

//read the dataFoodJson
const catalog = readJson("foods", null);
if (!catalog) {
  throw new Error("data/foods.json is missing.");
}

//Empty object
const foodsById = {};
for (const food of catalog.foods) {
  foodsById[food.id] = food;
}

function getCatalog() {
  return catalog;
}

function foodExists(id) {
  return id in foodsById;
}

function computeTotals(items) {
  // start every nutrient the catalog defines at zero (dynamic — add a
  // nutrient to foods.json and the whole app picks it up automatically)
  const totals = {};
  for (const key in catalog.nutrients) totals[key] = 0;

  for (const item of items) {
    const per100g = foodsById[item.foodId].per100g;
    for (const key in totals) {
      totals[key] += (per100g[key] || 0) * (item.grams / 100);
    }
  }
  for (const key in totals) {
    totals[key] = Math.round(totals[key] * 10) / 10;
  }
  return totals;
}

//this file shares 3 things:
// Predefined suggestion rules — no AI, no API cost (as the proposal promised).
// Each rule: a condition on the totals, foods to suggest, and the reason why.
function suggestFor(items) {
  const totals = computeTotals(items);
  const onPlate = items.map((i) => i.foodId);
  const rules = [
    { when: totals.protein < 15, pick: ["yogurt", "egg", "chicken"],
      why: "Protein is low — it helps you stay full." },
    { when: totals.fiber < 8, pick: ["raspberries", "oats", "lentils"],
      why: "Fiber is low — it supports digestion." },
    { when: totals.vitaminC < 30, pick: ["orange", "redpepper", "kiwi"],
      why: "Vitamin C is low — citrus, peppers and kiwi are strong sources." },
    { when: totals.iron < 5, pick: ["spinach", "lentils", "darkchocolate"],
      why: "Iron is low — it carries oxygen in your blood." },
    { when: totals.calcium < 300, pick: ["milk", "tofu", "almonds"],
      why: "Calcium is low — your bones rely on it." },
    { when: totals.calories < 250, pick: ["avocado", "brownrice", "almonds"],
      why: "This plate is light — add something more filling." },
  ];

  const suggestions = [];
  for (const rule of rules) {
    if (!rule.when) continue;
    // suggest the first food of the rule that is not already on the plate
    const id = rule.pick.find((p) => !onPlate.includes(p));
    if (id) {
      suggestions.push({
        foodId: id,
        name: foodsById[id].name,
        emoji: foodsById[id].emoji,
        why: rule.why,
      });
    }
    if (suggestions.length === 3) break; // at most three tips
  }
  return suggestions;
}

module.exports = { getCatalog, foodExists, computeTotals, suggestFor };
