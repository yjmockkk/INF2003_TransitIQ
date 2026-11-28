// dashboard.js
// "The network at a glance" dashboard at the top of the page.
// Depends on common.js (fetchJson, escHtml, drawPie). Load it last,
// because it starts loading data as soon as the file runs.

const LINE_COLOURS = {
  NSL: "var(--nsl)", EWL: "var(--ewl)", CG: "var(--ewl)",
  NEL: "var(--nel)", CCL: "var(--ccl)", CE: "var(--ccl)",
  DTL: "var(--dtl)", TEL: "var(--tel)"
};

// Brand colours used.
const OPERATOR_BRANDS = {
  SBST: "#781D7E", // SBS Transit
  SMRT: "#d42e12", // SMRT
  TTS:  "#3A8B4B", // Tower Transit
  GAS:  "#FFC20E"  // Go-Ahead Singapore
};

// Fallback colours for operators that are not in OPERATOR_BRANDS.
const OPERATOR_COLOURS = ["#1f5fd0", "#7a7a7a", "#e07b00", "#2a9d8f"];

function operatorColour(name, index) {
  return (
    OPERATOR_BRANDS[String(name).toUpperCase()] ||
    OPERATOR_COLOURS[index % OPERATOR_COLOURS.length]
  );
}

function rowsOf(json) {
  const data = json?.data;

  if (Array.isArray(data)) return data;

  if (data && typeof data === "object") {
    return Object.entries(data).map(([key, value]) =>
      value !== null && typeof value === "object" && !Array.isArray(value)
        ? { key, ...value }
        : { key, value }
    );
  }

  return [];
}

function labelOf(row) {
  return String(
    row.line_name ?? row.line_code ?? row.line ??
    row.operator ?? row.name ?? row.key ?? ""
  );
}

function countOf(row) {
  for (const [key, value] of Object.entries(row)) {
    if (/code|name|(^|_)id$|^key$|^line$|operator|colou?r/i.test(key)) continue;

    if (Array.isArray(value)) return value.length;

    if (value !== "" && value !== null && typeof value !== "object") {
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
  }

  return 0;
}

function setText(id, value) {
  document.getElementById(id).textContent =
    typeof value === "number" ? value.toLocaleString("en-SG") : value;
}

// Pass e.g. [{ name: "SBS Transit", count: 389, colour: "#1f5fd0" }]
function drawOperators(ops) {
  drawPie(
    document.getElementById("g-op-pie"),
    document.getElementById("g-op-legend"),
    ops
  );
}

async function loadLineBars() {
  const box = document.getElementById("g-line-bars");

  try {
    const json = await fetchJson("GET", "/api/train/analytics/line-sizes");
    const rows = rowsOf(json);

    if (!rows.length) throw new Error("No rows returned.");

    const max = Math.max(...rows.map(countOf), 1);

    box.replaceChildren();
    setText("g-lines", rows.length);

    rows.forEach((row) => {
      const code = String(row.line_code ?? row.line ?? row.key ?? "");
      const bar = document.createElement("div");
      bar.className = "bar-row";

      bar.innerHTML =
        `<span>${escHtml(labelOf(row))}</span>` +
        `<div><i style="width:${(countOf(row) / max) * 100}%;` +
        `--bar:${LINE_COLOURS[code] || "var(--lrt)"}"></i></div>` +
        `<span>${countOf(row)}</span>`;

      box.appendChild(bar);
    });
  } catch (error) {
    box.innerHTML =
      '<p class="empty-note">Could not load line sizes: ' +
      escHtml(error.message) + "</p>";
  }
}

// One row per station code, so interchanges count once for each line code.
async function loadStationCount() {
  try {
    const json = await fetchJson("GET", "/api/train/stations");
    setText("g-stations", rowsOf(json).length);
  } catch (error) {
    setText("g-stations", "n/a");
    console.warn("Station count failed:", error);
  }
}

async function loadBusStopCount() {
  try {
    const json = await fetchJson("GET", "/api/bus/stats");
    const total = json.total_bus_stops ?? json.data?.total_bus_stops;
    setText("g-bus-stops", total != null ? Number(total) : "n/a");
  } catch (error) {
    setText("g-bus-stops", "n/a");
    console.warn("Bus stop count failed:", error);
  }
}

// One latest reading per station and line.
async function loadCrowdCount() {
  try {
    const json = await fetchJson("GET", "/api/crowd/latest");
    setText("g-crowd", json.count ?? rowsOf(json).length);
  } catch (error) {
    setText("g-crowd", "n/a");
    console.warn("Crowd count failed:", error);
  }
}

async function loadServiceStatus() {
  const pill = document.getElementById("g-status");
  const note = document.getElementById("g-status-note");

  try {
    const json = await fetchJson("GET", "/api/crowd/alerts/latest");
    const alert = json.data;

    if (!alert) {
      pill.textContent = "No data";
      pill.classList.remove("bad");
      note.textContent = "No train service alert has been saved yet.";
      return;
    }

    const normal = alert.status === "1";

    pill.textContent = normal ? "Normal service" : "Service disrupted";
    pill.classList.toggle("bad", alert.status === "2");

    const first = (alert.messages || [])[0];
    const text =
      first && typeof first === "object"
        ? (first.Content ?? JSON.stringify(first))
        : first;

    note.textContent =
      text ||
      (normal
        ? "No disruptions on any line in the saved alerts."
        : alert.status_label);
  } catch (error) {
    pill.textContent = "Unavailable";
    note.textContent = "Could not load the latest alert.";
    console.warn("Service status failed:", error);
  }
}

async function loadOperators() {
  try {
    const json = await fetchJson("GET", "/api/bus/analysis/operator-comparison");

    drawOperators(
      rowsOf(json)
        .map((row, index) => ({
          name: labelOf(row),
          count: countOf(row),
          colour: operatorColour(labelOf(row), index)
        }))
        .filter((o) => o.count > 0)
    );
  } catch (error) {
    console.warn("Operators failed:", error);
  }
}

function initGlance() {
  loadServiceStatus();
  loadLineBars();
  loadStationCount();
  loadBusStopCount();
  loadCrowdCount();
  loadOperators();
}

initGlance();