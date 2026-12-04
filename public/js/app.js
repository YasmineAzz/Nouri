// Nouri front end.
// The plate array is the single source of truth: every change updates it,
// then render() redraws the page. User text goes through textContent → XSS-safe.

"use strict";

// ---------- state ----------
let catalog = null;   // { nutrients, foods } from the server
let foodsById = {};   // lookup: foodsById["banana"] → food object
let plate = [];       // what's on the plate: [{ foodId, grams }]
let loggedIn = false;
let editingId = null;    // meal id while editing a saved meal
let suggestTimer = null; // debounce timer for the suggestions request

// shorthand for document.getElementById
function el(id) {
  return document.getElementById(id);
}

// tiny fetch helper: sends/receives JSON, throws a readable error
async function api(url, method, body) {
  const options = { method: method || "GET", headers: {} };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

// ---------- startup ----------
init();

async function init() {
  // 1. get the catalog and build the lookup
  catalog = await api("/api/foods");
  for (const food of catalog.foods) foodsById[food.id] = food;

  // 2. ask the server who we are (the session cookie rides along)
  const me = await api("/api/me");
  loggedIn = me.loggedIn;
  el("auth-section").hidden = loggedIn;
  el("meals-section").hidden = !loggedIn;
  el("logout-btn").hidden = !loggedIn;
  if (loggedIn) {
    el("nav-user").textContent = "Hi, " + me.username;
    loadMeals();
  }

  // 3. the food buttons (re-rendered when the search text changes)
  el("food-search").placeholder = "Search " + catalog.foods.length + " foods…";
  renderFoodButtons();
  el("food-search").addEventListener("input", renderFoodButtons);
  render();
}

// one button per food matching the search text
function renderFoodButtons() {
  const query = el("food-search").value.trim().toLowerCase();
  el("food-list").textContent = "";
  for (const food of catalog.foods) {
    if (query && !food.name.toLowerCase().includes(query)) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = food.emoji + " " + food.name;
    btn.title = food.grams + " g portion";
    btn.addEventListener("click", function () { addFood(food.id); });
    el("food-list").appendChild(btn);
  }
  if (el("food-list").childNodes.length === 0) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "No foods match your search.";
    el("food-list").appendChild(p);
  }
}

// ---------- changing the plate ----------
function addFood(foodId) {
  const existing = plate.find((i) => i.foodId === foodId);
  if (existing) {
    existing.grams += foodsById[foodId].grams; // clicking again adds a portion
  } else {
    plate.push({ foodId: foodId, grams: foodsById[foodId].grams });
  }
  render();
}

// ---------- drawing the page from the plate array ----------
function render() {
  // the plate: one emoji per food — bigger share of the plate → bigger emoji
  el("plate").textContent = "";
  const totalGrams = plate.reduce((sum, i) => sum + i.grams, 0) || 1;
  for (const item of plate) {
    const span = document.createElement("span");
    span.textContent = foodsById[item.foodId].emoji;
    span.style.fontSize = 1.3 + (item.grams / totalGrams) * 1.7 + "rem";
    el("plate").appendChild(span);
  }

  // one row per food: name, grams input, remove button
  el("portions").textContent = "";
  for (const item of plate) {
    const food = foodsById[item.foodId];
    const li = document.createElement("li");

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = food.emoji + " " + food.name;

    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.value = item.grams;
    input.addEventListener("change", function () {
      item.grams = Math.max(1, Math.round(Number(input.value)) || 1);
      render();
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.textContent = "✕";
    remove.addEventListener("click", function () {
      plate = plate.filter((i) => i.foodId !== item.foodId);
      render();
    });

    li.append(name, input, remove);
    el("portions").appendChild(li);
  }

  // the live nutrition bars: per100g × grams ÷ 100, summed, then % of daily value
  el("bars").textContent = "";
  for (const key in catalog.nutrients) {
    let total = 0;
    for (const item of plate) {
      total += (foodsById[item.foodId].per100g[key] || 0) * (item.grams / 100);
    }
    total = Math.round(total * 10) / 10;

    const info = catalog.nutrients[key];
    const percent = Math.round((total / info.dailyValue) * 100);

    const bar = document.createElement("div");
    bar.className = "bar";
    const top = document.createElement("div");
    top.className = "top";
    top.textContent = info.label + " — " + total + " " + info.unit + " · " + percent + "% DV";
    const track = document.createElement("div");
    track.className = "track";
    const fill = document.createElement("div");
    fill.className = "fill";
    fill.style.width = Math.min(percent, 100) + "%";
    track.appendChild(fill);
    bar.append(top, track);
    el("bars").appendChild(bar);
  }

  scheduleSuggestions();
}

// ---------- suggestions (server-side rules, debounced) ----------
// Wait 400 ms after the last change so we don't call the server on every click.
function scheduleSuggestions() {
  clearTimeout(suggestTimer);
  if (plate.length === 0) {
    el("suggestions").textContent = "";
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "Add foods to get suggestions.";
    el("suggestions").appendChild(p);
    return;
  }
  suggestTimer = setTimeout(loadSuggestions, 400);
}

async function loadSuggestions() {
  try {
    const data = await api("/api/compute", "POST", { items: plate });
    el("suggestions").textContent = "";
    if (data.suggestions.length === 0) {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = "Nice balance! No suggestions.";
      el("suggestions").appendChild(p);
      return;
    }
    for (const s of data.suggestions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suggestion";
      btn.textContent = s.emoji + " Add " + s.name + " — " + s.why;
      btn.addEventListener("click", function () { addFood(s.foodId); });
      el("suggestions").appendChild(btn);
    }
  } catch (err) {
    /* suggestions are optional — ignore errors */
  }
}

// ---------- saving / updating a meal ----------
el("save-btn").addEventListener("click", async function () {
  el("save-error").textContent = "";
  if (!loggedIn) {
    el("save-error").textContent = "Log in below to save meals (free accounts keep 3).";
    el("auth-section").scrollIntoView({ behavior: "smooth" });
    return;
  }
  const name = el("meal-name").value.trim();
  if (!name) { el("save-error").textContent = "Give your meal a name first."; return; }
  if (plate.length === 0) { el("save-error").textContent = "The plate is empty."; return; }

  try {
    if (editingId) {
      await api("/api/meals/" + editingId, "PUT", { name: name, items: plate });
    } else {
      await api("/api/meals", "POST", { name: name, items: plate });
    }
    editingId = null;
    el("save-btn").textContent = "Save meal";
    el("meal-name").value = "";
    plate = [];
    render();
    loadMeals();
  } catch (err) {
    el("save-error").textContent = err.message; // e.g. the 3-meal limit message
  }
});

// ---------- my meals (private) ----------
async function loadMeals() {
  const data = await api("/api/meals");
  el("meal-count").textContent = data.meals.length + " of " + data.limit;
  el("meal-list").textContent = "";

  for (const meal of data.meals) {
    const row = document.createElement("div");
    row.className = "meal";

    const info = document.createElement("div");
    info.className = "info";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = meal.name; // textContent → a name like <script> stays text
    const stats = document.createElement("div");
    stats.className = "stats";
    stats.textContent = Math.round(meal.totals.calories) + " kcal · " +
                        meal.totals.protein + " g protein · " +
                        meal.items.length + " foods";
    info.append(name, stats);

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn small";
    edit.textContent = "Edit";
    edit.addEventListener("click", function () {
      // load the meal back into the builder; Save becomes Update
      plate = meal.items.map((i) => ({ foodId: i.foodId, grams: i.grams }));
      editingId = meal.id;
      el("meal-name").value = meal.name;
      el("save-btn").textContent = "Update meal";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn small danger";
    del.textContent = "Delete";
    del.addEventListener("click", async function () {
      if (!confirm("Delete “" + meal.name + "”?")) return;
      await api("/api/meals/" + meal.id, "DELETE");
      loadMeals();
    });

    row.append(info, edit, del);
    el("meal-list").appendChild(row);
  }
}

// ---------- auth forms (one function wires both) ----------
function wireAuthForm(formId, url, usernameId, passwordId, errorId) {
  el(formId).addEventListener("submit", async function (event) {
    event.preventDefault(); // stop the page reload; we submit with fetch
    el(errorId).textContent = "";
    try {
      await api(url, "POST", {
        username: el(usernameId).value.trim(),
        password: el(passwordId).value,
      });
      location.reload(); // refresh the page in its logged-in state
    } catch (err) {
      el(errorId).textContent = err.message; // server's error, shown safely
    }
  });
}
wireAuthForm("register-form", "/api/register", "reg-username", "reg-password", "reg-error");
wireAuthForm("login-form", "/api/login", "log-username", "log-password", "log-error");

el("logout-btn").addEventListener("click", async function () {
  await api("/api/logout", "POST");
  location.reload();
});
