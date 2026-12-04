// Nouri — SOEN 287 course project (solo-founder MVP)
// Node.js + Express. JSON-file storage (no SQL). Session-based authentication,
// hashed passwords, per-user data isolation, server-side validation.

require("dotenv").config(); // loads .env into process.env (secrets stay out of code)
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");

const { readJson, writeJson } = require("./src/storage");
const { getCatalog, computeTotals, suggestFor } = require("./src/nutrition");
const { validUsername, validPassword, validMealName, validItems } = require("./src/validate");

const app = express();
const PORT = process.env.PORT || 3000;
const FREE_MEAL_LIMIT = 3; // free accounts can save up to 3 meals

// ---------- middleware (runs on every request) ----------

app.use(express.json()); // parses JSON request bodies into req.body
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-only-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax" }, // id unreadable by JS; not sent cross-site
  })
);
app.use(express.static(path.join(__dirname, "public"))); // serves the front end

// Auth guard: routes that list this middleware require a logged-in session.
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "You must be logged in." });
  }
  next();
}

// ---------- public API ----------

// The food catalog — public, so the plate builder works without an account.
app.get("/api/foods", (req, res) => {
  res.json(getCatalog());
});

// Rule-based suggestions for the current plate — public, no account needed.
app.post("/api/compute", (req, res) => {
  const items = validItems(req.body.items);
  if (!items) return res.status(400).json({ error: "Invalid plate." });
  res.json({ totals: computeTotals(items), suggestions: suggestFor(items) });
});

// ---------- accounts ----------

app.post("/api/register", (req, res) => {
  const { username, password } = req.body || {};
  if (!validUsername(username)) {
    return res.status(400).json({ error: "Username: 3–20 letters, digits or _" });
  }
  if (!validPassword(password)) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }

  const users = readJson("users", []);
  if (users.find((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(409).json({ error: "That username is already taken." });
  }

  const user = {
    id: crypto.randomUUID(),
    username: username,
    passwordHash: bcrypt.hashSync(password, 10), // never store the plain password
  };
  users.push(user);
  writeJson("users", users);

  req.session.userId = user.id; // being "logged in" = your id is in the session
  req.session.username = user.username;
  res.status(201).json({ username: user.username });
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  const users = readJson("users", []);
  const user = users.find(
    (u) => typeof username === "string" &&
           u.username.toLowerCase() === username.toLowerCase()
  );
  // one generic message for any failure
  if (!user || typeof password !== "string" ||
      !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: "Invalid username or password." });
  }
  req.session.userId = user.id;
  req.session.username = user.username;
  res.json({ username: user.username });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// Who am I? The page asks this on every load to show the right header.
app.get("/api/me", (req, res) => {
  res.json({
    loggedIn: Boolean(req.session.userId),
    username: req.session.username || null,
  });
});

// ---------- saved meals (private — per-user isolation on every route) ----------

app.get("/api/meals", requireLogin, (req, res) => {
  const meals = readJson("meals", []);
  // Only the logged-in user's meals — the id comes from the SESSION,
  // never from anything the client sent.
  res.json({
    meals: meals.filter((m) => m.userId === req.session.userId),
    limit: FREE_MEAL_LIMIT,
  });
});

app.post("/api/meals", requireLogin, (req, res) => {
  const name = validMealName(req.body.name);
  if (!name) return res.status(400).json({ error: "Meal name must be 1–60 characters." });
  const items = validItems(req.body.items);
  if (!items) return res.status(400).json({ error: "Invalid plate." });

  const meals = readJson("meals", []);
  const mine = meals.filter((m) => m.userId === req.session.userId);
  if (mine.length >= FREE_MEAL_LIMIT) {
    return res.status(403).json({
      error: `Free accounts keep up to ${FREE_MEAL_LIMIT} meals. Delete one first.`,
    });
  }

  const meal = {
    id: crypto.randomUUID(),
    userId: req.session.userId,
    name: name,
    items: items,
    totals: computeTotals(items), // recomputed on the server — client numbers are never stored
  };
  meals.push(meal);
  writeJson("meals", meals);
  res.status(201).json({ meal: meal });
});

app.put("/api/meals/:id", requireLogin, (req, res) => {
  const name = validMealName(req.body.name);
  if (!name) return res.status(400).json({ error: "Meal name must be 1–60 characters." });
  const items = validItems(req.body.items);
  if (!items) return res.status(400).json({ error: "Invalid plate." });

  const meals = readJson("meals", []);
  const meal = meals.find((m) => m.id === req.params.id);
  // Ownership check: someone else's meal gets the same 404 as a missing one.
  if (!meal || meal.userId !== req.session.userId) {
    return res.status(404).json({ error: "Meal not found." });
  }
  meal.name = name;
  meal.items = items;
  meal.totals = computeTotals(items);
  writeJson("meals", meals);
  res.json({ meal: meal });
});

app.delete("/api/meals/:id", requireLogin, (req, res) => {
  const meals = readJson("meals", []);
  const index = meals.findIndex(
    (m) => m.id === req.params.id && m.userId === req.session.userId
  );
  if (index === -1) return res.status(404).json({ error: "Meal not found." });
  meals.splice(index, 1);
  writeJson("meals", meals);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Nouri running at http://localhost:${PORT}`);
});
