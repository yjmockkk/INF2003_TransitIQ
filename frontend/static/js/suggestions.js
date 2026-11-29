// ---------- FIELD SUGGESTIONS ----------
function setupSuggestions(id, getOptions, delay = 0) {
  const input = document.getElementById(id);
  const menu = document.getElementById(`${id}-suggestions`);
  const field = input?.closest(".suggestion-field");
  if (!field || !menu) return;

  let timer;
  let requestId = 0;

  function hideSuggestions() {
    clearTimeout(timer);
    requestId++;
    menu.hidden = true;
  }

  async function renderSuggestions() {
    const currentRequest = ++requestId;
    let values;
    try {
      values = await getOptions(input.value.trim().toUpperCase());
    } catch {
      if (currentRequest === requestId) hideSuggestions();
      return;
    }
    if (currentRequest !== requestId) return;

    const options = values.map((value) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = value;
      button.addEventListener("click", () => {
        input.value = value;
        input.focus();
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        hideSuggestions();
      });
      return button;
    });

    menu.replaceChildren(...options);
    menu.hidden = options.length === 0;
  }

  function showSuggestions() {
    hideSuggestions();
    if (delay) {
      timer = setTimeout(renderSuggestions, delay);
    } else {
      renderSuggestions();
    }
  }

  input.addEventListener("focus", showSuggestions);
  input.addEventListener("click", showSuggestions);
  input.addEventListener("input", showSuggestions);
  field.addEventListener("focusout", (event) => {
    if (!field.contains(event.relatedTarget)) hideSuggestions();
  });
  field.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      input.focus();
      hideSuggestions();
    }
  });

  if (document.activeElement === input) showSuggestions();
}
