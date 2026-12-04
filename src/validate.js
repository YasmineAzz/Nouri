// Server-side validation. Every form submission is checked here before use —
// client-side checks are for user convenience only and are never trusted.

const { foodExists } = require("./nutrition");

function validUsername(username) {
  return typeof username === "string" && /^[a-zA-Z0-9_]{3,20}$/.test(username);
}

function validPassword(password) {
  return typeof password === "string" && password.length >= 8;
}

function validMealName(name) {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 60) return null;
  return trimmed;
}

//Let's check the whole plate's validity
function validItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 12) {
    return null;
  }
  const cleaned = [];//the approved copy I will build
  const seen = [];//ids I already accepted
  for (const raw of items) {
    if (typeof raw !== "object" || raw === null) return null;
    const grams = Number(raw.grams); // convert it into a number, then check
    if (typeof raw.foodId !== "string" || !foodExists(raw.foodId)) return null;
    if (seen.includes(raw.foodId)) return null;
    if (!Number.isFinite(grams) || grams < 1 || grams > 2000) return null;
    seen.push(raw.foodId);// saying to remember this id so we don't accept it again
    cleaned.push({ foodId: raw.foodId, grams: Math.round(grams) });
  }
  return cleaned;
}

module.exports = { validUsername, validPassword, validMealName, validItems };
