// dashboard.js
// "The network at a glance" section at the top of the page.
// Uses fetchJson, escHtml and drawPie from common.js, so load it last.

const LINE_COLOURS = {
  NSL: "var(--nsl)", EWL: "var(--ewl)", CG: "var(--ewl)",
  NEL: "var(--nel)", CCL: "var(--ccl)", CE: "var(--ccl)",
  DTL: "var(--dtl)", TEL: "var(--tel)"
};

// Each operator's brand colour.
const OPERATOR_COLOURS = {
  SBST: "#781D7E", // SBS Transit
  SMRT: "#d42e12", // SMRT
  TTS:  "#3A8B4B", // Tower Transit
  GAS:  "#FFC20E"  // Go-Ahead Singapore
};

// Used if an operator is not in the list above.
const EXTRA_COLOURS = ["#1f5fd0", "#7a7a7a", "#e07b00", "#2a9d8f"];

function setText(id, value) {
  document.getElementById(id).textContent =
    typeof value === "number" ? value.toLocaleString("en-SG") : value;
}

// Bar chart of how many stations each line has.
async function loadLineBars() {
  const box = document.getElementById("g-line-bars");

  try {
    const json = await fetchJson("GET", "/api/train/analytics/line-sizes");
    const lines = json.data;

    if (!lines.length) throw new Error("No rows returned.");

    const max = Math.max(...lines.map((line) => line.total_stations), 1);

    box.replaceChildren();
    setText("g-lines", lines.length);

    for (const line of lines) {
      const colour = LINE_COLOURS[line.line_code] || "var(--lrt)";
      const width = (line.total_stations / max) * 100;
      const bar = document.createElement("div");
      bar.className = "bar-row";

      bar.innerHTML =
        `<span>${escHtml(line.line_code)}</span>` +
        `<div><i style="width:${width}%;--bar:${colour}"></i></div>` +
        `<span>${line.total_stations}</span>`;

      box.appendChild(bar);
    }
  } catch (error) {
    box.innerHTML =
      '<p class="empty-note">Could not load line sizes: ' +
      escHtml(error.message) + "</p>";
  }
}

// The API returns one row per station code, so an interchange
// is counted once for each line it is on.
async function loadStationCount() {
  try {
    const json = await fetchJson("GET", "/api/train/stations");
    setText("g-stations", json.data.length);
  } catch (error) {
    setText("g-stations", "n/a");
    console.warn("Station count failed:", error);
  }
}

async function loadBusStopCount() {
  try {
    const json = await fetchJson("GET", "/api/bus/stats");
    setText("g-bus-stops", Number(json.total_bus_stops));
  } catch (error) {
    setText("g-bus-stops", "n/a");
    console.warn("Bus stop count failed:", error);
  }
}

// One latest reading per station and line.
async function loadCrowdCount() {
  try {
    const json = await fetchJson("GET", "/api/crowd/latest");
    setText("g-crowd", json.count);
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

    // Status "1" is normal service, "2" is disrupted.
    const normal = alert.status === "1";

    pill.textContent = normal ? "Normal service" : "Service disrupted";
    pill.classList.toggle("bad", alert.status === "2");

    // Show the first alert message if there is one.
    const first = alert.messages[0];
    const text = typeof first === "object" ? first.Content : first;

    if (text) {
      note.textContent = text;
    } else if (normal) {
      note.textContent = "No disruptions on any line in the saved alerts.";
    } else {
      note.textContent = alert.status_label;
    }
  } catch (error) {
    pill.textContent = "Unavailable";
    note.textContent = "Could not load the latest alert.";
    console.warn("Service status failed:", error);
  }
}

// Donut chart of bus services per operator.
async function loadOperators() {
  try {
    const json = await fetchJson("GET", "/api/bus/analysis/operator-comparison");
    const operators = [];

    json.data.forEach((row, index) => {
      if (row.total_services > 0) {
        operators.push({
          name: row.operator,
          count: row.total_services,
          colour: OPERATOR_COLOURS[row.operator] ||
            EXTRA_COLOURS[index % EXTRA_COLOURS.length]
        });
      }
    });

    drawPie(
      document.getElementById("g-op-pie"),
      document.getElementById("g-op-legend"),
      operators
    );
  } catch (error) {
    console.warn("Operators failed:", error);
  }
}

loadServiceStatus();
loadLineBars();
loadStationCount();
loadBusStopCount();
loadCrowdCount();
loadOperators();
