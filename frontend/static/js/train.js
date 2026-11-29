// train.js
// Train tab: search, station body, route visuals, neighbours table, line-sizes pie.
// Depends on common.js.

function searchStations() {
  call("/api/train/stations?q=" + v("q") + "&line=" + v("line"));
}

function stationBody() {
  return {
    station_code: raw("c_code"),
    station_name_english: raw("c_en"),
    station_name_chinese: raw("c_zh"),
    line_code: raw("c_line")
  };
}

// ---------- ROUTE VISUALISATION ----------
// type is "route" (fewest transfers) or "shortest-route" (fewest stops).
function routeUrl(type) {
  return "/api/train/analytics/" + type + "?from=" + v("r_from") + "&to=" + v("r_to");
}

async function showRoute(url) {
  const visualVersion = ++routeRequestVersion;
  const box = document.getElementById("route-visual");

  box.replaceChildren();

  // Reuse the shared request instead of fetching twice.
  const resultPromise = call(url);
  const version = requestVersion;
  const json = await resultPromise;

  if (
    visualVersion !== routeRequestVersion ||
    version !== requestVersion ||
    !json
  ) {
    return;
  }

  try {
    if (json.data?.steps) {
      renderRoute(json);
    } else {
      renderTransfers(json);
    }
  } catch (error) {
    console.error("Route visual failed:", error);
  }
}

function el(tag, className, text) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;

  return element;
}

function renderTransfers(json) {
  const box = document.getElementById("route-visual");
  box.replaceChildren();

  const data = json && json.data;

  const list = Array.isArray(data)
    ? data
    : data && (data.routes || data.options || data.paths);

  if (!Array.isArray(list) || !list.length || !Array.isArray(list[0].lines)) {
    return;
  }

  const best = Math.min(...list.map((option) => option.transfers));
  const shown = list.slice(0, 10);

  box.appendChild(
    el(
      "div",
      "route-summary",
      `${list.length} route option${list.length === 1 ? "" : "s"} · ` +
      `fewest transfers: ${best}`
    )
  );

  shown.forEach((option) => {
    const card = el("div", "opt-card");

    if (option.transfers === best) card.classList.add("opt-best");

    const chain = el("div", "opt-chain");

    option.lines.forEach((line, index) => {
      if (index) chain.appendChild(el("span", "opt-arrow", "→"));

      const pill = el("span", "line-pill", line);
      pill.dataset.line = line;
      chain.appendChild(pill);
    });

    card.appendChild(chain);

    const label =
      option.transfers === 0
        ? "Direct, no transfers"
        : `${option.transfers} transfer${option.transfers === 1 ? "" : "s"}`;

    card.appendChild(el("span", "opt-count", label));

    if (option.transfers === best) {
      card.appendChild(el("span", "opt-tag", "Fewest"));
    }

    box.appendChild(card);
  });

  if (list.length > shown.length) {
    box.appendChild(
      el("div", "opt-more", `+ ${list.length - shown.length} more options not shown`)
    );
  }
}

function renderRoute(json) {
  const box = document.getElementById("route-visual");
  box.replaceChildren();

  const data = json.data;

  if (!data || !data.steps || !data.steps.length) return;

  // Group the steps into legs, starting a new leg at each line change.
  const legs = [];
  let current = null;

  data.steps.forEach((step, index) => {
    const last = index === data.steps.length - 1;

    if (!current) {
      current = {
        line: step.depart_line || step.arrive_line,
        stations: [step]
      };

      legs.push(current);
      return;
    }

    current.stations.push(step);

    const transfer =
      step.arrive_line &&
      step.depart_line &&
      step.arrive_line !== step.depart_line;

    if (transfer && !last) {
      current = { line: step.depart_line, stations: [step] };
      legs.push(current);
    }
  });

  box.appendChild(
    el(
      "div",
      "route-summary",
      `${data.from.station_name_english} → ` +
      `${data.to.station_name_english} · ` +
      `${data.total_stops} stops · ` +
      `${data.line_changes} line changes`
    )
  );

  legs.forEach((leg, index) => {
    const first = leg.stations[0];
    const end = leg.stations[leg.stations.length - 1];
    const stops = leg.stations.length - 1;

    const card = el("div", "leg-card");
    card.dataset.line = leg.line;
    card.style.setProperty(
      "--leg-colour",
      LINE_COLOURS[leg.line] || "var(--lrt, #748477)"
    );

    const head = el("div", "leg-head");

    head.append(
      el("span", "leg-badge", leg.line),
      el(
        "span",
        "leg-route",
        `${first.station_name_english} → ${end.station_name_english}`
      ),
      el("span", "leg-stops", `${stops} stop${stops === 1 ? "" : "s"}`)
    );

    card.appendChild(head);
    const middle = leg.stations.slice(1, -1);

    if (middle.length) {
      const details = el("details", "leg-details");

      details.appendChild(
        el("summary", "", `Show ${middle.length} stops in between`)
      );

      // Draw the leg as a line: start station, every stop in between, end station.
      const track = el("ol", "line-track");

      leg.stations.forEach((station, i) => {
        const isEnd = i === 0 || i === leg.stations.length - 1;
        const li = el("li", isEnd ? "track-stop track-end" : "track-stop");

        li.append(
          el("span", "track-dot"),
          el("span", "track-name", station.station_name_english),
          el("span", "track-code", station.station_codes)
        );

        track.appendChild(li);
      });

      details.appendChild(track);
      card.appendChild(details);
    }

    box.appendChild(card);

    const next = legs[index + 1];

    if (next) {
      box.appendChild(
        el(
          "div",
          "leg-change",
          `Change at ${end.station_name_english}: ${leg.line} → ${next.line}`
        )
      );
    }
  });
}

// ---------- STATION NEIGHBOURS TABLE ----------
async function showNeighbours() {
  const visualVersion = ++neighbourRequestVersion;
  const box = document.getElementById("neighbour-visual");

  box.replaceChildren();

  const resultPromise = call(
    "/api/train/analytics/stations/" + v("n_code") + "/neighbours"
  );
  const version = requestVersion;
  const json = await resultPromise;

  if (
    visualVersion !== neighbourRequestVersion ||
    version !== requestVersion ||
    !json?.data
  ) {
    return;
  }

  const rows = Array.isArray(json.data) ? json.data : [json.data];

  const columns = [
    ["line_code", "Line"],
    ["station_code", "Station code"],
    ["station_name_english", "Station"],
    ["previous_station", "Previous station"],
    ["next_station", "Next station"]
  ];

  const wrap = el("div", "response-table");
  const table = document.createElement("table");
  const headRow = table.createTHead().insertRow();

  columns.forEach(([, label]) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    headRow.appendChild(th);
  });

  const body = table.createTBody();

  rows.forEach((row) => {
    const tr = body.insertRow();

    columns.forEach(([key]) => {
      tr.insertCell().textContent = row[key] ?? "— (end of line)";
    });
  });

  wrap.appendChild(table);
  box.appendChild(wrap);
}

// ---------- LINE SIZES PIE CHART ----------
const LRT_SHADES = ["#748477", "#98a59b", "#566358"];

const PIE_COLOURS = {
  NSL: "var(--nsl)",
  EWL: "var(--ewl)",
  CG: "color-mix(in srgb, var(--ewl) 55%, white)",
  NEL: "var(--nel)",
  CCL: "var(--ccl)",
  CE: "color-mix(in srgb, var(--ccl) 55%, white)",
  DTL: "var(--dtl)",
  TEL: "var(--tel)"
};

async function showLineSizes() {
  const visualVersion = ++lineRequestVersion;
  const box = document.getElementById("line-visual");

  box.replaceChildren();

  const resultPromise = call("/api/train/analytics/line-sizes");
  const version = requestVersion;
  const json = await resultPromise;

  if (
    visualVersion !== lineRequestVersion ||
    version !== requestVersion ||
    !Array.isArray(json?.data)
  ) {
    return;
  }

  const wrap = el("div", "pie-wrap");
  const pie = el("div", "pie");
  const legend = el("ul", "pie-legend");

  pie.setAttribute("role", "img");
  pie.setAttribute("aria-label", "Pie chart of stations per line");

  wrap.append(pie, legend);
  box.appendChild(wrap);

  let lrt = 0;

  drawPie(
    pie,
    legend,
    json.data
      .map((row) => ({
        name: row.line_code + " · " + row.line_name_english,
        count: Number(row.total_stations),
        colour:
          PIE_COLOURS[row.line_code] ||
          LRT_SHADES[lrt++ % LRT_SHADES.length]
      }))
      .filter((o) => o.count > 0)
  );
}

// ---------- STATION DETAILS TABLES ----------
function makeTable(columns, rows) {
  const wrap = el("div", "response-table");
  const table = document.createElement("table");
  const headRow = table.createTHead().insertRow();

  columns.forEach(([, label]) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    headRow.appendChild(th);
  });

  const body = table.createTBody();

  rows.forEach((row) => {
    const tr = body.insertRow();
    columns.forEach(([key]) => {
      tr.insertCell().textContent = row[key] ?? "";
    });
  });

  wrap.appendChild(table);
  return wrap;
}

async function showStation() {
  const visualVersion = ++stationRequestVersion;
  const box = document.getElementById("station-visual");

  box.replaceChildren();

  const resultPromise = call("/api/train/stations/" + v("scode"));
  const version = requestVersion;
  const json = await resultPromise;

  if (
    visualVersion !== stationRequestVersion ||
    version !== requestVersion ||
    !json?.data
  ) {
    return;
  }

  const station = json.data;

  // One row per line the station belongs to.
  const lines = (station.lines || []).map((line) => ({
    station_code: station.station_code,
    station_name_english: station.station_name_english,
    station_name_chinese: station.station_name_chinese,
    ...line
  }));

  box.appendChild(el("h4", "", "Station"));
  box.appendChild(
    makeTable(
      [
        ["station_code", "Station code"],
        ["station_name_english", "English name"],
        ["station_name_chinese", "Chinese name"],
        ["line_code", "Line code"],
        ["line_name_english", "Line (English)"],
        ["line_name_chinese", "Line (Chinese)"]
      ],
      lines
    )
  );

  const others = station.interchange_with || [];

  box.appendChild(el("h4", "", "Interchange with"));

  if (others.length) {
    box.appendChild(
      makeTable(
        [
          ["station_code", "Station code"],
          ["line_code", "Line code"],
          ["line_name_english", "Line"]
        ],
        others
      )
    );
  } else {
    box.appendChild(el("p", "empty-note", "Not an interchange station."));
  }
}

// ---------- STATION AND LINE OPTIONS ----------
async function loadTrainOptions() {
  try {
    const response = await fetch("/api/train/stations");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const { data } = await response.json();
    const lineCodes = [...new Set(data.map((row) => row.line_code).filter(Boolean))]
      .sort();
    setupSuggestions("line", (prefix) => lineCodes.filter((code) => code.startsWith(prefix)));
    setupSuggestions("c_line", (prefix) => lineCodes.filter((code) => code.startsWith(prefix)));

    setupSuggestions("q", (prefix) => {
      const line = document.getElementById("line").value.trim().toUpperCase();
      const names = new Set();
      for (const station of data) {
        if (line && station.line_code !== line) continue;
        if (station.station_name_english) names.add(station.station_name_english);
        if (prefix && station.station_name_chinese) names.add(station.station_name_chinese);
      }
      return [...names]
        .filter((name) => name.toUpperCase().startsWith(prefix))
        .sort((a, b) => a.localeCompare(b, "en"));
    });

    const stationCodes = [...new Set(data.map((row) => row.station_code).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

    for (const id of ["scode", "n_code", "r_from", "r_to"]) {
      setupSuggestions(id, (prefix) => stationCodes.filter((code) => code.startsWith(prefix)));
    }
  } catch (error) {
    console.error("Could not load train options:", error);
  }
}

loadTrainOptions();