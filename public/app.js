/* ═══════════════════════════════════════════════════════════════════════
   openscience.fun — main application logic
   ═══════════════════════════════════════════════════════════════════════ */

(() => {
  "use strict";

  // ═════════════════════════════════════════════════════════════════════
  // CONFIGURATION
  // ═════════════════════════════════════════════════════════════════════

  const FIREBASE_CONFIG = {
    apiKey: "your-firebase-web-api-key",
    authDomain: "your-project-id.firebaseapp.com",
    projectId: "your-project-id",
    storageBucket: "your-project-id.firebasestorage.app",
    messagingSenderId: "your-sender-id",
    appId: "your-app-id",
  };

  const COLAB_NOTEBOOK_URL = "https://colab.research.google.com/drive/your-notebook-id";
  const MAX_VISIBLE_CASES = 100;

  // OpenRouter OAuth
  const OR_AUTH_URL = "https://openrouter.ai/auth";
  const OR_KEY_EXCHANGE_URL = "https://openrouter.ai/api/v1/auth/keys";

  // ═════════════════════════════════════════════════════════════════════
  // STATE
  // ═════════════════════════════════════════════════════════════════════

  let db = null;
  let caseIndex = [];
  let selectedCase = null;
  let openrouterApiKey = null;
  let orModels = [];
  let selectedModel = "";

  const $ = (id) => document.getElementById(id);

  // ═════════════════════════════════════════════════════════════════════
  // FIREBASE
  // ═════════════════════════════════════════════════════════════════════

  async function initFirebase() {
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      db = firebase.firestore();
      console.log("[Firebase] Initialized.");
    } catch (e) {
      console.warn("[Firebase] Init failed:", e.message);
    }
  }

  function generateSessionToken() {
    // Crypto-random 12-char alphanumeric token
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    const arr = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(arr, (b) => chars[b % chars.length]).join("");
  }

  async function createJob(sessionToken, jobData) {
    if (!db) {
      console.warn("[Firestore] Not available.");
      return false;
    }
    try {
      await db.collection("jobs").doc(sessionToken).set({
        ...jobData,
        status: "pending",
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      return true;
    } catch (e) {
      console.error("[Firestore] Create failed:", e.message);
      return false;
    }
  }

  // ═════════════════════════════════════════════════════════════════════
  // OPENROUTER OAUTH (PKCE)
  // ═════════════════════════════════════════════════════════════════════

  function generateCodeVerifier(length = 128) {
    const chars =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    const arr = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(arr, (b) => chars[b % chars.length]).join("");
  }

  async function generateCodeChallenge(verifier) {
    const data = new TextEncoder().encode(verifier);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  function saveAppState() {
    const state = {
      selectedCaseId: selectedCase ? selectedCase.id : null,
      gpt55: $("opt-gpt55").checked,
      gemini: $("opt-gemini").checked,
      hybrid: $("opt-hybrid").checked,
      checkGoogle: $("check-google").checked,
      checkRua: $("check-rua").checked,
      checkOpenai: $("check-openai").checked,
      checkGemini: $("check-gemini").checked,
      sliceInterval: $("slice-interval").value,
      planes: $("planes").value,
      windows: $("windows").value,
    };
    sessionStorage.setItem("osf_state", JSON.stringify(state));
  }

  function restoreAppState() {
    const raw = sessionStorage.getItem("osf_state");
    if (!raw) return;
    sessionStorage.removeItem("osf_state");
    try {
      const state = JSON.parse(raw);
      $("opt-gpt55").checked = !!state.gpt55;
      $("opt-gemini").checked = !!state.gemini;
      $("opt-hybrid").checked = !!state.hybrid;
      $("check-google").checked = !!state.checkGoogle;
      $("check-rua").checked = !!state.checkRua;
      $("check-openai").checked = !!state.checkOpenai;
      $("check-gemini").checked = !!state.checkGemini;
      if (state.sliceInterval) $("slice-interval").value = state.sliceInterval;
      if (state.planes) $("planes").value = state.planes;
      if (state.windows) $("windows").value = state.windows;
      // Restore case selection (case index may not be loaded yet)
      if (state.selectedCaseId) {
        _pendingCaseRestore = state.selectedCaseId;
      }
    } catch (e) {
      console.warn("[State] Restore failed:", e.message);
    }
  }

  let _pendingCaseRestore = null;

  async function startOpenRouterOAuth() {
    try {
      // Save all form state before redirecting
      saveAppState();
      const codeVerifier = generateCodeVerifier();
      sessionStorage.setItem("or_code_verifier", codeVerifier);
      const callbackUrl = window.location.origin + window.location.pathname;
      sessionStorage.setItem("or_callback_url", callbackUrl);
      const codeChallenge = await generateCodeChallenge(codeVerifier);
      const authUrl = `${OR_AUTH_URL}?callback_url=${encodeURIComponent(callbackUrl)}&code_challenge=${codeChallenge}&code_challenge_method=S256`;
      window.location.href = authUrl;
    } catch (err) {
      console.error("[OAuth] Failed to start:", err.message);
    }
  }

  async function handleOAuthCallback() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (!code) return false;

    // Without a verifier the code isn't ours: the prompt box signs in with OpenRouter too, and reads its own.
    const codeVerifier = sessionStorage.getItem("or_code_verifier");
    if (!codeVerifier) return false;

    // Clean URL
    const cleanUrl = window.location.origin + window.location.pathname;
    window.history.replaceState({}, "", cleanUrl);
    sessionStorage.removeItem("or_code_verifier");
    sessionStorage.removeItem("or_callback_url");

    try {
      const res = await fetch(OR_KEY_EXCHANGE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          code_verifier: codeVerifier,
          code_challenge_method: "S256",
        }),
      });
      if (!res.ok) {
        console.error("[OAuth] Key exchange failed:", res.status);
        return false;
      }
      const data = await res.json();
      if (!data.key) {
        console.error("[OAuth] No key in response.");
        return false;
      }
      openrouterApiKey = data.key;
      updateOpenRouterUI();
      console.log("[OAuth] OpenRouter connected.");
      return true;
    } catch (err) {
      console.error("[OAuth] Key exchange error:", err.message);
      return false;
    }
  }

  function updateOpenRouterUI() {
    const status = $("openrouter-status");
    const checkbox = $("check-openrouter");
    if (openrouterApiKey) {
      status.innerHTML = 'OpenRouter — <span style="color:var(--green)">connected</span>';
      checkbox.checked = true;
      checkbox.disabled = true;
      // Fetch models and show picker
      fetchModels();
    } else {
      status.innerHTML = 'OpenRouter — <button class="btn btn-small" id="openrouter-connect-btn">Connect</button>';
      checkbox.checked = false;
      checkbox.disabled = true;
      $("openrouter-connect-btn").addEventListener("click", (e) => {
        e.preventDefault();
        startOpenRouterOAuth();
      });
    }
    updateStepStates();
  }

  async function fetchModels() {
    try {
      $("model-list").innerHTML = '<div class="model-list-loading">Loading models...</div>';
      const res = await fetch("https://openrouter.ai/api/v1/models", {
        headers: {
          Authorization: `Bearer ${openrouterApiKey}`,
          "HTTP-Referer": window.location.origin,
          "X-Title": "openscience.fun",
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      orModels = data.data
        .map((m) => ({
          id: m.id,
          name: m.name || m.id,
          context: m.context_length || 0,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      renderModelList();
    } catch (e) {
      console.error("[Models] Fetch failed:", e);
      $("model-list").innerHTML = '<div class="model-list-loading">Failed to load models.</div>';
    }
  }

  function renderModelList(filter = "") {
    const listEl = $("model-list");
    const q = filter.toLowerCase().trim();
    const filtered = q
      ? orModels.filter((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
      : orModels;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="model-list-loading">${orModels.length === 0 ? "Loading models..." : "No matches."}</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((m) => `
        <div class="model-item${m.id === selectedModel ? " selected" : ""}" data-model-id="${m.id}">
          <div>
            <div class="model-item-name">${m.name}</div>
            <div class="model-item-id">${m.id}</div>
          </div>
          <div class="model-item-context">${m.context ? Math.round(m.context / 1000) + "k" : ""}</div>
        </div>`)
      .join("");

    listEl.querySelectorAll(".model-item").forEach((el) => {
      el.addEventListener("click", () => {
        selectedModel = el.dataset.modelId;
        $("hybrid-model").value = selectedModel;
        const m = orModels.find((x) => x.id === selectedModel);
        $("model-selected-name").textContent = m ? m.name : selectedModel;
        renderModelList(filter);
        updateStepStates();
      });
    });
  }

  // ═════════════════════════════════════════════════════════════════════
  // CASE INDEX
  // ═════════════════════════════════════════════════════════════════════

  async function loadCaseIndex() {
    try {
      const resp = await fetch("case_index.json");
      caseIndex = await resp.json();
      console.log(`[Index] Loaded ${caseIndex.length} cases.`);
      $("search-stats").textContent = "";
    } catch (e) {
      console.error("[Index] Failed to load:", e.message);
      $("search-stats").textContent = "Failed to load case index.";
    }
  }

  function filterCases(query) {
    if (!query) return [];
    const q = query.toLowerCase();
    // Match against ID and title (when available)
    return caseIndex.filter((c) => {
      if (c.id.toLowerCase().includes(q)) return true;
      if (c.title && c.title.toLowerCase().includes(q)) return true;
      return false;
    });
  }

  function renderCaseList(cases) {
    const list = $("case-list");
    const truncated = cases.length > MAX_VISIBLE_CASES;
    const visible = truncated ? cases.slice(0, MAX_VISIBLE_CASES) : cases;

    if (visible.length === 0) {
      list.innerHTML = "";
      return;
    }

    list.innerHTML = visible
      .map(
        (c) => `
      <div class="case-item" data-id="${c.id}">
        <span class="case-item-title">${c.title || "title pending"}</span>
      </div>`
      )
      .join("");

    if (truncated) {
      $("search-stats").textContent = `Showing ${MAX_VISIBLE_CASES} of ${cases.length.toLocaleString()} matches — type more to narrow`;
    } else {
      $("search-stats").textContent = `${cases.length} match${cases.length !== 1 ? "es" : ""}`;
    }

    // Attach click handlers
    list.querySelectorAll(".case-item").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.id;
        const c = caseIndex.find((x) => x.id === id);
        if (c) selectCase(c);
      });
    });
  }

  function selectCase(c) {
    selectedCase = c;

    $("selected-case").style.display = "block";
    $("selected-case-detail").innerHTML = `
      ${c.title || "title pending"}
    `;

    // Hide case list
    $("case-list").innerHTML = "";
    $("case-search").value = c.id;
    $("search-stats").textContent = "";

    updateStepStates();
  }

  function clearSelection() {
    selectedCase = null;
    $("selected-case").style.display = "none";
    $("case-search").value = "";
    $("search-stats").textContent = "";
    updateStepStates();
  }

  // ═════════════════════════════════════════════════════════════════════
  // STEP STATE MANAGEMENT
  // ═════════════════════════════════════════════════════════════════════

  function updateStepStates() {
    const hasCase = selectedCase !== null;
    const hasGpt = $("opt-gpt55").checked;
    const hasGemini = $("opt-gemini").checked;
    const hasAnyLMM = hasGpt || hasGemini;
    const hasHybrid = $("opt-hybrid").checked;
    const hasAnyReport = hasAnyLMM || hasHybrid;

    // Step 2: config — enabled if case selected
    $("step-config").classList.toggle("disabled", !hasCase);

    // Hybrid option: only enabled when at least one LMM is selected
    $("opt-hybrid").disabled = !hasAnyLMM;
    if (!hasAnyLMM && hasHybrid) {
      $("opt-hybrid").checked = false;
    }
    $("opt-hybrid-row").style.opacity = hasAnyLMM ? "1" : "0.4";

    // Show model picker only when hybrid checked AND connected
    $("hybrid-model-panel").style.display =
      ($("opt-hybrid").checked && openrouterApiKey) ? "block" : "none";

    // Step 3: prereqs — enabled if case selected + at least one report type
    $("step-prereqs").classList.toggle("disabled", !hasCase || !hasAnyReport);

    // Show/hide relevant prereq rows
    $("check-openai-row").style.display = hasGpt ? "flex" : "none";
    $("check-gemini-row").style.display = hasGemini ? "flex" : "none";
    $("check-openrouter-row").style.display = $("opt-hybrid").checked ? "flex" : "none";

    // Step 4: launch — enabled if prereqs are met
    const prereqsMet = checkPrereqs();
    $("step-launch").classList.toggle("disabled", !hasCase || !hasAnyReport);
    $("launch-btn").disabled = !prereqsMet;
  }

  function checkPrereqs() {
    if (!selectedCase) return false;
    const hasGpt = $("opt-gpt55").checked;
    const hasGemini = $("opt-gemini").checked;
    const hasHybrid = $("opt-hybrid").checked;
    if (!hasGpt && !hasGemini) return false;

    if (!$("check-google").checked) return false;
    if (!$("check-rua").checked) return false;
    if (hasGpt && !$("check-openai").checked) return false;
    if (hasGemini && !$("check-gemini").checked) return false;
    if (hasHybrid && (!openrouterApiKey || !selectedModel)) return false;

    return true;
  }

  // ═════════════════════════════════════════════════════════════════════
  // LAUNCH
  // ═════════════════════════════════════════════════════════════════════

  async function handleLaunch() {
    if (!selectedCase) return;

    const token = generateSessionToken();
    const jobData = {
      caseId: selectedCase.id,
      generateMerlin: false,
      generateGpt55: $("opt-gpt55").checked,
      generateGemini: $("opt-gemini").checked,
      generateHybrid: $("opt-hybrid").checked,
      hybridModel: selectedModel,
      settings: {
        sliceInterval: parseInt($("slice-interval").value, 10),
        planes: $("planes").value,
        windows: $("windows").value,
      },
    };

    // Open window synchronously (in the click handler) to avoid popup blocker
    const colabWindow = window.open("about:blank", "_blank");

    $("launch-btn").disabled = true;
    $("launch-btn-text").textContent = "Creating session...";

    const ok = await createJob(token, jobData);

    if (ok) {
      colabWindow.location = COLAB_NOTEBOOK_URL;
      $("launch-btn-text").textContent = "Notebook opened";
      $("launch-btn").disabled = false;

      // Show token for copy-paste
      $("session-token-display").textContent = token;
      $("session-info").style.display = "block";
    } else {
      colabWindow.close();
      $("launch-btn-text").textContent = "Error — try again";
      $("launch-btn").disabled = false;
    }
  }

  // ═════════════════════════════════════════════════════════════════════
  // EVENT BINDING
  // ═════════════════════════════════════════════════════════════════════

  function bindEvents() {
    // Search input
    let debounce = null;
    $("case-search").addEventListener("input", (e) => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const q = e.target.value.trim();
        if (q.length === 0) {
          $("case-list").innerHTML = "";
          $("search-stats").textContent = "";
          return;
        }
        const matches = filterCases(q);
        renderCaseList(matches);
      }, 120);
    });

    // Clear selection
    $("clear-selection").addEventListener("click", clearSelection);

    // Config checkboxes — Closed LMM 1 and 2 are mutually exclusive
    $("opt-gpt55").addEventListener("change", () => {
      if ($("opt-gpt55").checked) $("opt-gemini").checked = false;
      updateStepStates();
    });
    $("opt-gemini").addEventListener("change", () => {
      if ($("opt-gemini").checked) $("opt-gpt55").checked = false;
      updateStepStates();
    });
    $("opt-hybrid").addEventListener("change", updateStepStates);

    // Prereq checkboxes
    $("check-google").addEventListener("change", updateStepStates);
    $("check-rua").addEventListener("change", updateStepStates);
    $("check-openai").addEventListener("change", updateStepStates);
    $("check-gemini").addEventListener("change", updateStepStates);
    // OpenRouter connect button bound dynamically in updateOpenRouterUI()

    // Model search
    $("model-search").addEventListener("input", (e) => {
      renderModelList(e.target.value);
    });

    // Advanced toggle
    $("toggle-advanced").addEventListener("click", () => {
      const panel = $("advanced-panel");
      const visible = panel.style.display !== "none";
      panel.style.display = visible ? "none" : "flex";
      $("toggle-advanced").textContent = visible
        ? "Advanced settings"
        : "Hide advanced";
    });

    // Launch
    $("launch-btn").addEventListener("click", handleLaunch);

    // Copy token
    $("copy-token-btn").addEventListener("click", () => {
      const token = $("session-token-display").textContent;
      navigator.clipboard.writeText(token).then(() => {
        $("copy-token-btn").textContent = "Copied";
        setTimeout(() => { $("copy-token-btn").textContent = "Copy"; }, 2000);
      });
    });

  }

  // ═════════════════════════════════════════════════════════════════════
  // INIT
  // ═════════════════════════════════════════════════════════════════════

  async function init() {
    bindEvents();
    // Restore form state before OAuth callback (so checkboxes are set)
    restoreAppState();
    await Promise.all([initFirebase(), loadCaseIndex()]);
    // Re-select case if returning from OAuth redirect
    if (_pendingCaseRestore && caseIndex.length > 0) {
      const c = caseIndex.find((x) => x.id === _pendingCaseRestore);
      if (c) selectCase(c);
      _pendingCaseRestore = null;
    }
    // Handle OAuth callback if returning from OpenRouter
    await handleOAuthCallback();
    updateOpenRouterUI();
    updateStepStates();
  }

  init();
})();
