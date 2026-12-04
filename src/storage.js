// JSON-file storage (no SQL a.k.a  Structured Query Language, as the course requires).
//
// Node runs JavaScript on one thread and these functions are synchronous,
// so a route's read-modify-write finishes before the next request runs —
// two requests can never overwrite each other's changes ("lost updates").


//Importing the tools
const fs = require("fs"); 
const path = require("path");

//The absolute path
const DATA_DIR = path.join(__dirname, "..", "data");

// Returns the parsed file, or the fallback
function readJson(name, fallback) {
  const file = path.join(DATA_DIR, name + ".json");
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(name, data) {
  const file = path.join(DATA_DIR, name + ".json");
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

//Share the 2 functions with the rest of the app
module.exports = { readJson, writeJson };


//its basically the memory, the file that touches the disk