// common.js
// Shared state, helpers and the shared "API response" panel.
// Must be loaded first: train.js, bus.js and dashboard.js depend on it.

// Ignore shared results from older requests or previous tabs.
let requestVersion = 0;
let stationRequestVersion = 0;

// Track visual requests separately.
let arrivalRequestVersion = 0;
let routeRequestVersion = 0;
let neighbourRequestVersion = 0;
let lineRequestVersion = 0;

function showTab(tab) {
  requestVersion++;
  arrivalRequestVersion++;
  routeRequestVersion++;
  neighbourRequestVersion++;
  lineRequestVersion++;

  for (const name of ["train", "bus"]) {
    const selected = name === tab;

    document.getElementById(name + "-panel").hidden = !selected;

    const button = document.getElementById(name + "-tab");
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  }

  document.getElementById("status").textContent = "";
  document.getElementById("table").replaceChildren();
  document.getElementById("route-visual").replaceChildren();
  document.getElementById("neighbour-visual").replaceChildren();
  document.getElementById("line-visual").replaceChildren();
  document.getElementById("arrival-visual").replaceChildren();

  document.getElementById("out").textContent =
    "Click a button to call the API.";
}

function raw(id) {
  return document.getElementById(id).value.trim();
}

function v(id) {
  return encodeURIComponent(raw(id));
}

function escHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

// Clear every result visual so only the latest request is shown.
function clearVisuals() {
  for (const id of [
    "line-visual",
    "route-visual",
    "neighbour-visual",
    "arrival-visual",
    "station-visual"
  ]) {
    document.getElementById(id)?.replaceChildren();
  }
}

function call(url) {
  return send("GET", url);
}

async function send(method, url, body) {
  const version = ++requestVersion;
  const options = { method, headers: {} };

  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  document.getElementById("status").textContent = "Loading...";
  document.getElementById("table").replaceChildren();
  clearVisuals();
  document.getElementById("out").textContent = "";

  const started = performance.now();

  try {
    const res = await fetch(url, options);
    const text = await res.text();

    if (version !== requestVersion) return;

    const ms = (performance.now() - started).toFixed(0);

    document.getElementById("status").textContent =
      method + " " + url + " → " + res.status + " (" + ms + " ms)";

    let json;

    try {
      json = JSON.parse(text);
    } catch {
      document.getElementById("out").textContent =
        text || "(Empty response)";
      return;
    }

    document.getElementById("out").textContent =
      JSON.stringify(json, null, 2);

    showTable(json?.data);

    return json;
  } catch (err) {
    if (version !== requestVersion) return;

    document.getElementById("status").textContent =
      "Request failed: " + err.message;
  }
}

async function fetchJson(method, url, body) {
  const options = {
    method,
    cache: "no-store",
    headers: {}
  };

  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  const text = await response.text();

  let json;

  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(
      "HTTP " + response.status +
      ": Expected JSON. Check that Flask is running " +
      "and the API URL is correct."
    );
  }

  if (!response.ok) {
    const error = new Error(
      "HTTP " + response.status + ": " +
      (json?.error || json?.message || response.statusText)
    );

    error.status = response.status;
    throw error;
  }

  return json;
}

function showTable(data) {
  const box = document.getElementById("table");
  box.replaceChildren();

  if (!Array.isArray(data) || data.length === 0) return;

  if (!data[0] || typeof data[0] !== "object" || Array.isArray(data[0])) {
    return;
  }

  const cols = Object.keys(data[0]);
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  const tbody = table.createTBody();

  cols.forEach((column) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = column;
    head.appendChild(th);
  });

  data.forEach((row) => {
    const tr = tbody.insertRow();

    cols.forEach((column) => {
      const value = row?.[column];

      tr.insertCell().textContent =
        value !== null && typeof value === "object"
          ? JSON.stringify(value)
          : (value ?? "");
    });
  });

  box.appendChild(table);
}

// Shared pie chart: items = [{ name, count, colour }].
// Used by the operator pie (dashboard.js) and the line-sizes pie (train.js).
function drawPie(pie, legend, items) {
  const sum = items.reduce((a, o) => a + o.count, 0);

  if (!sum) {
    pie.style.background = "";
    legend.innerHTML = '<li class="empty-note">No data.</li>';
    return;
  }

  let start = 0;

  const slices = items.map((o) => {
    const from = start;
    start += (o.count / sum) * 100;
    return `${o.colour} ${from}% ${start}%`;
  });

  pie.style.background = `conic-gradient(${slices.join(", ")})`;

  legend.innerHTML = items
    .map((o) =>
      `<li>` +
      `<span class="swatch" style="background:${o.colour}"></span>` +
      `${escHtml(o.name)}` +
      `<b>${o.count}</b>` +
      `<span class="share">${((o.count / sum) * 100).toFixed(1)}%</span>` +
      `</li>`
    )
    .join("");
}