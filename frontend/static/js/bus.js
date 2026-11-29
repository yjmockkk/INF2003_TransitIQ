// bus.js
// Bus tab: route lookups, record management (CRUD) and the arrivals visual.
// Depends on common.js.

function getBusRoute() {
  const direction = document.getElementById("bus_direction");
  if (!direction.reportValidity()) return;

  call(
    "/api/bus/services/" +
    v("bus_service") +
    "/route?direction=" +
    v("bus_direction")
  );
}

function getDirectConnections() {
  call(
    "/api/bus/analysis/direct-connections?origin_code=" +
    v("origin_code") +
    "&destination_code=" +
    v("destination_code")
  );
}

// ---------- BUS CRUD ----------
const busForms = {
  stop: {
    resource: "stops",
    keys: ["bus_stop_code"],
    fields: ["bus_stop_code", "road_name", "description", "latitude", "longitude"]
  },

  service: {
    resource: "services",
    keys: ["service_no", "direction"],
    fields: [
      "service_no", "direction", "operator", "category",
      "origin_code", "destination_code",
      "am_peak_freq", "am_offpeak_freq", "pm_peak_freq", "pm_offpeak_freq"
    ]
  },

  route: {
    resource: "routes",
    keys: ["service_no", "direction", "stop_seq"],
    fields: [
      "service_no", "direction", "stop_seq", "bus_stop_code", "distance",
      "wd_first_bus", "wd_last_bus", "sat_first_bus", "sat_last_bus",
      "sun_first_bus", "sun_last_bus"
    ]
  }
};

const trackerKey = "transitiq.createdBusRecords.v1";

function loadCreated() {
  const stored = JSON.parse(localStorage.getItem(trackerKey) || "{}");

  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    throw new Error("The saved created-record list is invalid.");
  }

  for (const kind of Object.keys(busForms)) {
    if (!Array.isArray(stored[kind])) stored[kind] = [];
  }

  return stored;
}

function rememberCreated(kind, keys, remove = false) {
  const stored = loadCreated();
  const identity = JSON.stringify(keys);

  stored[kind] = stored[kind].filter(
    (item) => JSON.stringify(item) !== identity
  );

  if (!remove) stored[kind].push(keys);

  localStorage.setItem(trackerKey, JSON.stringify(stored));
}

function itemUrl(kind, keys) {
  return (
    "/api/bus/" +
    busForms[kind].resource +
    "/" +
    keys.map((value) => encodeURIComponent(value)).join("/")
  );
}

function displayResult(version, message, json) {
  if (version !== requestVersion) return;

  document.getElementById("status").textContent = message;
  document.getElementById("out").textContent = JSON.stringify(json, null, 2);

  showTable(json?.data);
}

function fillBusForm(kind, record) {
  for (const field of busForms[kind].fields) {
    document.getElementById(kind + "_" + field).value = record[field] ?? "";
  }
}

async function busCrud(kind, method) {
  const version = ++requestVersion;
  const config = busForms[kind];

  let saved = false;

  document.getElementById("table").replaceChildren();
  document.getElementById("out").textContent = "";

  try {
    const values = Object.fromEntries(
      config.fields.map((field) => [field, raw(kind + "_" + field)])
    );

    const missing = config.keys.filter((key) => !values[key]);

    if (missing.length) {
      throw new Error("Enter the primary key: " + missing.join(", "));
    }

    const keys = config.keys.map((key) => values[key]);
    const url = itemUrl(kind, keys);

    const body = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) =>
          value !== "" && (method === "POST" || !config.keys.includes(key))
      )
    );

    if (method === "PUT" && !Object.keys(body).length) {
      throw new Error("Enter at least one non-key field to update.");
    }

    // Check tracking storage before creating or deleting.
    if (method === "POST" || method === "DELETE") {
      localStorage.setItem(trackerKey, JSON.stringify(loadCreated()));
    }

    document.getElementById("status").textContent = "Loading...";

    if (method === "POST" || method === "PUT") {
      const writeUrl = method === "POST" ? "/api/bus/" + config.resource : url;

      await fetchJson(method, writeUrl, body);
      saved = true;

      if (method === "POST") rememberCreated(kind, keys);

      // Read back the saved database record.
      const json = await fetchJson("GET", url);

      if (version === requestVersion && json.data?.[0]) {
        fillBusForm(kind, json.data[0]);
      }

      displayResult(
        version,
        (method === "POST" ? "Created." : "Updated.") +
          " Showing saved database values.",
        json
      );
    } else if (method === "GET") {
      const json = await fetchJson("GET", url);

      if (version === requestVersion && json.data?.[0]) {
        fillBusForm(kind, json.data[0]);
      }

      displayResult(
        version,
        "Read complete. Showing saved database values.",
        json
      );
    } else if (method === "DELETE") {
      const json = await fetchJson("DELETE", url);
      saved = true;

      rememberCreated(kind, keys, true);

      displayResult(version, "Deleted successfully.", json);
    }
  } catch (error) {
    if (version !== requestVersion) return;

    document.getElementById("status").textContent =
      (saved
        ? "The database change succeeded, but the follow-up step failed: "
        : "Operation failed: ") + error.message;
  }
}

async function listCreated(kind) {
  const version = ++requestVersion;

  document.getElementById("status").textContent =
    "Loading created records...";
  document.getElementById("table").replaceChildren();
  document.getElementById("out").textContent = "";

  try {
    const stored = loadCreated();
    const rows = [];

    for (const keys of stored[kind]) {
      try {
        const json = await fetchJson("GET", itemUrl(kind, keys));
        rows.push(...(json.data || []));
      } catch (error) {
        if (error.status === 404) {
          rememberCreated(kind, keys, true);
        } else {
          throw error;
        }
      }
    }

    displayResult(
      version,
      rows.length
        ? "Showing " + rows.length + " record(s) created through this browser."
        : "No records created through this browser yet.",
      { data: rows, count: rows.length }
    );
  } catch (error) {
    if (version !== requestVersion) return;

    document.getElementById("status").textContent =
      "Could not list created records: " + error.message;
  }
}

// ---------- BUS ARRIVAL VISUALISATION ----------
const ARRIVALS_URL = "/api/bus-arrivals/";

const LOAD_INFO = {
  SEA: { cls: "ld-sea", label: "Seats" },
  SDA: { cls: "ld-sda", label: "Standing" },
  LSD: { cls: "ld-lsd", label: "Crowded" }
};

const TYPE_LABEL = {
  SD: "Single deck",
  DD: "Double deck",
  BD: "Bendy"
};

async function showArrivals(code) {
  const version = ++arrivalRequestVersion;
  const box = document.getElementById("arrival-visual");

  // Clear the previous result first, like send() does for the other buttons.
  const pageVersion = ++requestVersion;
  document.getElementById("status").textContent = "";
  document.getElementById("table").replaceChildren();
  document.getElementById("out").textContent = "";
  clearVisuals();

  if (!code) {
    box.innerHTML = '<p class="arr-msg">Enter a bus stop code.</p>';
    return;
  }

  const url = ARRIVALS_URL + encodeURIComponent(code) + "/latest";
  const started = performance.now();

  document.getElementById("status").textContent = "Loading...";
  box.innerHTML = '<p class="arr-msg">Loading arrivals…</p>';

  try {
    const res = await fetch(url);
    const body = await res.json();

    // Stop if another button was clicked while this was loading.
    if (version !== arrivalRequestVersion || pageVersion !== requestVersion) return;

    // Status line and raw JSON, the same as the other buttons.
    const ms = (performance.now() - started).toFixed(0);
    document.getElementById("status").textContent =
      "GET " + url + " → " + res.status + " (" + ms + " ms)";
    document.getElementById("out").textContent = JSON.stringify(body, null, 2);

    if (!res.ok) {
      box.innerHTML =
        '<p class="arr-msg">Couldn\'t load arrivals: ' +
        escHtml(body.error || res.status) +
        "</p>";
      return;
    }

    renderArrivals(body.data, code);
  } catch (error) {
    if (version !== arrivalRequestVersion || pageVersion !== requestVersion) return;

    document.getElementById("status").textContent = "Request failed: " + error.message;
    box.innerHTML =
      '<p class="arr-msg">Couldn\'t load arrivals: ' +
      escHtml(error.message) +
      "</p>";
  }
}

function arrivalChip(bus, ageMin) {
  if (!bus || bus.minutes_away == null) return "";

  const mins = Math.round(bus.minutes_away - ageMin);

  // Same wording as the LTA bus stop displays.
  let time;
  if (mins > 180) {
    time = "—";
  } else if (mins <= 0) {
    time = "Arr";
  } else {
    time = mins + " min";
  }

  const load = LOAD_INFO[bus.load] || { cls: "ld-na", label: bus.load || "" };
  const type = TYPE_LABEL[bus.bus_type] || "";

  return `
    <div class="arr-chip ${load.cls}" title="${escHtml(type)}">
      <span class="arr-time">${time}</span>
      <span class="arr-sub">
        ${escHtml(load.label)} ·
        ${escHtml(type || bus.bus_type || "")}
      </span>
    </div>
  `;
}

function renderArrivals(doc, code) {
  const box = document.getElementById("arrival-visual");
  const fetched = new Date(doc.fetched_at);
  const ageMin = Math.max(0, (Date.now() - fetched) / 60000);

  // Saved sample snapshots can be days old. Taking their age off
  // every arrival would show "Arr" for every bus, so for a snapshot
  // older than 15 minutes show the times as they were recorded.
  const isOld = ageMin > 15;
  const shiftMin = isOld ? 0 : ageMin;

  let ageText;

  if (isOld) {
    ageText =
      "from " +
      fetched.toLocaleString("en-SG", {
        timeZone: "Asia/Singapore",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }) +
      " (times as recorded)";
  } else if (ageMin < 1) {
    ageText = "just now";
  } else {
    ageText = Math.round(ageMin) + " min ago";
  }

  const name = doc.bus_stop_name ? " – " + doc.bus_stop_name : "";

  // Sort by service number, e.g. 3, 10, 10e, 39.
  const services = doc.services.slice();
  services.sort((a, b) => {
    const diff = parseInt(a.service_no) - parseInt(b.service_no);
    if (diff !== 0) return diff;
    return a.service_no.localeCompare(b.service_no);
  });

  let html = `
    <div class="arr-head">
      <div>
        <strong>Stop ${escHtml(code)}${escHtml(name)}</strong>
        <span class="arr-updated">Snapshot ${escHtml(ageText)}</span>
      </div>
      <button id="refresh-arrivals" type="button">Refresh</button>
    </div>
  `;

  if (!services.length) {
    html += '<p class="arr-msg">No buses in this snapshot.</p>';
  } else {
    html += '<div class="arr-grid">';

    for (const service of services) {
      const chips = (service.next_buses || [])
        .map((bus) => arrivalChip(bus, shiftMin))
        .join("");

      html += `
        <div class="arr-card">
          <div class="arr-svc">${escHtml(service.service_no)}</div>
          <div class="arr-chips">
            ${chips || '<span class="arr-msg">No data</span>'}
          </div>
        </div>
      `;
    }

    html += "</div>";
  }

  box.innerHTML = html;

  document
    .getElementById("refresh-arrivals")
    .addEventListener("click", () => showArrivals(code));
}
// ---------- BUS FIELD SUGGESTIONS ----------
const busRecordOptions = {
  service_direction: ["1", "2"],
  route_direction: ["1", "2"],
  service_operator: ["GAS", "SBST", "SMRT", "TTS"],
  service_category: ["CITY_LINK", "EXPRESS", "FEEDER", "TRUNK"],
};

for (const [id, options] of Object.entries(busRecordOptions)) {
  setupSuggestions(id, (prefix) => options.filter((option) => option.startsWith(prefix)));
}

async function fetchBusSuggestionRows(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { data } = await response.json();
  return data;
}

function setupBusListSuggestions(id, path, key) {
  let values;
  setupSuggestions(id, async (prefix) => {
    if (!values) {
      const rows = await fetchBusSuggestionRows(path);
      values = [...new Set(rows.map((row) => row[key]).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    }
    return values.filter((value) => value.toUpperCase().startsWith(prefix));
  }, 150);
}

setupBusListSuggestions("arr_stop", "/api/bus-arrivals/stops", "bus_stop_code");
setupBusListSuggestions("bus_service", "/api/bus/services", "service_no");

for (const id of ["bus_q", "origin_code", "destination_code"]) {
  setupSuggestions(id, async (query) => {
    if (!query && id !== "bus_q") {
      // Example stop codes from the bundled dataset.
      return ["08057", "14009", "22009", "46009", "54009", "67009", "75009"];
    }

    const params = new URLSearchParams({ q: query, limit: "20" });
    const rows = await fetchBusSuggestionRows(`/api/bus/stops?${params}`);

    if (id === "bus_q") {
      return [...new Set(rows.map((row) => row.description || row.bus_stop_code))];
    }
    return rows.map((row) => row.bus_stop_code);
  }, 150);
}