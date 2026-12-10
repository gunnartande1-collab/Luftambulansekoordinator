
/* ============================================================
   OPSIX – SAVNET HELIKOPTER
   SAMARBEID 3.1.0
   TRINN 2 – AKSJONER OG DELTAKERE
   ============================================================ */

(() => {
  "use strict";

  const SERVER =
    "https://opsix-sar-savnet-helikopter.gunnartande1.workers.dev";

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const collaboration = {
    mode: null,
    role: null,
    actionCode: null,
    token: null,
    connected: false,
    socket: null,
    busy: false,
    participants: {
      LA1: false,
      LA2: false
    }
  };

  /* ============================================================
     STARTSKJERM
     ============================================================ */

  function createStartScreen() {

    const screen = document.createElement("section");

    screen.id = "sarStartScreen";
    screen.className = "sar-start-screen";

    screen.innerHTML = `
      <div class="sar-start-card">

        <h2>Start aksjon</h2>

        <p class="sar-start-description">
          Velg hvordan du ønsker å arbeide.
        </p>

        <button
          type="button"
          id="sarCreateAction"
          class="sar-start-button sar-create-button"
        >
          Opprett aksjon
        </button>

        <div class="sar-start-divider"></div>

        <label for="sarJoinCode">
          Aksjonskode
        </label>

        <input
          id="sarJoinCode"
          type="text"
          placeholder="Oppgi aksjonskode"
          autocomplete="off"
          spellcheck="false"
          maxlength="40"
        >

        <button
          type="button"
          id="sarJoinAction"
          class="sar-start-button sar-join-button"
          disabled
        >
          Bli med i aksjon
        </button>

        <div class="sar-start-divider"></div>

        <button
          type="button"
          id="sarLocalMode"
          class="sar-start-button sar-local-button"
        >
          Arbeid lokalt uten samarbeid
        </button>

        <p class="sar-start-info">
          Testversjon 3.1.0.
          Kun fiktive opplysninger.
          Skjemadata synkroniseres ikke ennå.
        </p>

        <p
          id="sarStartStatus"
          class="sar-start-status"
          role="status"
          hidden
        ></p>

      </div>
    `;

    return screen;
  }

  /* ============================================================
     SAMARBEIDSLINJE
     ============================================================ */

  function createCollaborationBar() {

    const bar = document.createElement("section");

    bar.id = "sarCollaborationBar";
    bar.className = "sar-collaboration-bar";
    bar.hidden = true;

    bar.innerHTML = `
      <div class="sar-connection">

        <span
          id="sarConnectionDot"
          class="sar-connection-dot"
        ></span>

        <span
          id="sarConnectionStatus"
          role="status"
        >
          Lokal modus
        </span>

      </div>

      <div
        id="sarActionInformation"
        class="sar-action-information"
        hidden
      >

        <span>Aksjonskode:</span>

        <strong id="sarActionCode">–</strong>

        <button
          type="button"
          id="sarCopyCode"
          class="sar-small-button"
        >
          Kopier kode
        </button>

      </div>

      <div
        id="sarParticipants"
        class="sar-participants"
        hidden
      >

        <span
          id="sarParticipantLA1"
          class="sar-participant"
        >
          LA1
        </span>

        <span
          id="sarParticipantLA2"
          class="sar-participant"
        >
          LA2
        </span>

      </div>

      <div class="sar-collaboration-actions">

        <button
          type="button"
          id="sarReconnect"
          class="sar-small-button"
          hidden
        >
          Koble til igjen
        </button>

        <button
          type="button"
          id="sarLeaveAction"
          class="sar-small-button"
        >
          Tilbake
        </button>

      </div>
    `;

    return bar;
  }

  /* ============================================================
     VISNING
     ============================================================ */

  function showStartScreen() {

    const screen = $("#sarStartScreen");
    const bar = $("#sarCollaborationBar");
    const form = $(".app-shell");

    if (screen) screen.hidden = false;
    if (bar) bar.hidden = true;
    if (form) form.hidden = true;
  }

  function showForm() {
     const resetButton = $("#resetButton");

if (resetButton) {

  resetButton.disabled =
    collaboration.mode === "shared";

  resetButton.title =
    collaboration.mode === "shared"
      ? "Tømming er ikke tilgjengelig i testmodus"
      : "Tøm skjema";
}

if (collaboration.mode === "shared") {
  setSyncFieldsEnabled(false);
}

    const screen = $("#sarStartScreen");
    const bar = $("#sarCollaborationBar");
    const form = $(".app-shell");

    if (screen) screen.hidden = true;
    if (bar) bar.hidden = false;
    if (form) form.hidden = false;
  }

  /* ============================================================
     STATUSMELDINGER
     ============================================================ */

  function setStartStatus(message = "") {

    const status = $("#sarStartStatus");

    if (!status) return;

    status.textContent = message;
    status.hidden = !message;
  }

  function normalizeCode(value) {

    return String(value || "")
      .replace(/[\s-]/g, "")
      .toUpperCase();
  }

  function validCode(value) {

    return /^[A-F0-9]{24}$/.test(
      normalizeCode(value)
    );
  }

  function refreshStartButtons() {

    const create = $("#sarCreateAction");
    const join = $("#sarJoinAction");
    const local = $("#sarLocalMode");
    const input = $("#sarJoinCode");

    if (create) {
      create.disabled = collaboration.busy;
    }

    if (join) {
      join.disabled =
        collaboration.busy ||
        !validCode(input?.value);
    }

    if (local) {
      local.disabled = collaboration.busy;
    }

    if (input) {
      input.disabled = collaboration.busy;
    }
  }

  function setBusy(busy) {

    collaboration.busy = busy;

    refreshStartButtons();
  }

  /* ============================================================
     KOMMUNIKASJON MED SERVER
     ============================================================ */

  async function api(path, token = null) {

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 15000);

    try {

      const headers = {
        "Content-Type": "application/json"
      };

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(
        `${SERVER}${path}`,
        {
          method: "POST",
          headers,
          cache: "no-store",
          signal: controller.signal
        }
      );

      let result;

      try {
        result = await response.json();
      } catch {
        throw new Error(
          "Serveren returnerte et ugyldig svar."
        );
      }

      if (!response.ok) {
        throw new Error(
          result.error ||
          "Kunne ikke gjennomføre forespørselen."
        );
      }

      return result;

    } finally {

      clearTimeout(timeout);
    }
  }

  /* ============================================================
     OPPRETT AKSJON – LA1
     ============================================================ */

  async function createAction() {

    if (collaboration.busy) return;

    setBusy(true);

    setStartStatus(
      "Oppretter aksjon..."
    );

    try {

      const result = await api("/api/create");

      if (
        !validCode(result.code) ||
        !result.token ||
        result.role !== "LA1"
      ) {
        throw new Error(
          "Ugyldig svar fra serveren."
        );
      }

      collaboration.mode = "shared";
      collaboration.role = "LA1";
      collaboration.actionCode = result.code;
      collaboration.token = result.token;

      collaboration.connected = false;

      collaboration.participants = {
        LA1: false,
        LA2: false
      };

      setStartStatus("");

      refreshCollaborationBar();

      showForm();

      connectSocket();

    } catch (error) {

      setStartStatus(
        error.name === "AbortError"
          ? "Serveren svarte ikke. Prøv igjen."
          : error.message ||
            "Kunne ikke opprette aksjon."
      );

    } finally {

      setBusy(false);
    }
  }

  /* ============================================================
     BLI MED I AKSJON – LA2
     ============================================================ */

  async function joinAction() {

    if (collaboration.busy) return;

    const code = normalizeCode(
      $("#sarJoinCode")?.value
    );

    if (!validCode(code)) {

      setStartStatus(
        "Oppgi en gyldig aksjonskode."
      );

      return;
    }

    setBusy(true);

    setStartStatus(
      "Kobler til aksjon..."
    );

    try {

      const result = await api(
        `/api/${code}/join`
      );

      if (
        !result.token ||
        result.role !== "LA2"
      ) {
        throw new Error(
          "Ugyldig svar fra serveren."
        );
      }

      collaboration.mode = "shared";
      collaboration.role = "LA2";
      collaboration.actionCode = code;
      collaboration.token = result.token;

      collaboration.connected = false;

      collaboration.participants = {
        LA1: false,
        LA2: false
      };

      setStartStatus("");

      refreshCollaborationBar();

      showForm();

      connectSocket();

    } catch (error) {

      setStartStatus(
        error.name === "AbortError"
          ? "Serveren svarte ikke. Prøv igjen."
          : error.message ||
            "Kunne ikke bli med i aksjonen."
      );

    } finally {

      setBusy(false);
    }
  }

  /* ============================================================
     WEBSOCKET – SANNTIDSTILKOBLING
     ============================================================ */

  function connectSocket() {

    if (
      collaboration.mode !== "shared" ||
      !collaboration.actionCode ||
      !collaboration.token
    ) {
      return;
    }

    if (collaboration.socket) {

      const previous = collaboration.socket;

      collaboration.socket = null;

      try {
        previous.close();
      } catch {}
    }

    collaboration.connected = false;

    collaboration.participants = {
      LA1: false,
      LA2: false
    };

    refreshCollaborationBar();

    const url = new URL(
      `${SERVER}/api/` +
      `${collaboration.actionCode}/connect`
    );

    url.protocol = "wss:";

    url.searchParams.set(
      "token",
      collaboration.token
    );

    let socket;

    try {

      socket = new WebSocket(url);

    } catch {

      refreshCollaborationBar();

      return;
    }

    collaboration.socket = socket;

    const reconnect = $("#sarReconnect");

    if (reconnect) {
      reconnect.hidden = true;
    }

    const status = $("#sarConnectionStatus");

    if (status) {
      status.textContent = "Kobler til...";
    }

    const timeout = setTimeout(() => {

      if (
        collaboration.socket === socket &&
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close();
      }

    }, 15000);

    /* TILKOBLET */

    socket.addEventListener("open", () => {

      clearTimeout(timeout);

      if (collaboration.socket !== socket) {
        return;
      }

collaboration.connected = true;

refreshCollaborationBar();

requestSnapshot();

});

/* MOTTA STATUS FRA SERVER */

    socket.addEventListener("message", event => {

      if (collaboration.socket !== socket) {
        return;
      }

      if (event.data === "pong") return;

      let message;

      try {

        message = JSON.parse(event.data);

      } catch {

        return;
      }

      if (message.type === "presence") {

        collaboration.participants = {
          LA1: message.participants?.LA1 === true,
          LA2: message.participants?.LA2 === true
        };

        refreshCollaborationBar();
      }

     handleSyncMessage(message);
    });

    /* FRAKOBLET */

    socket.addEventListener("close", () => {
       

      clearTimeout(timeout);

      if (collaboration.socket !== socket) {
        return;
      }

      collaboration.connected = false;
       snapshotReceived = false;
       setSyncFieldsEnabled(false);

      collaboration.participants = {
        LA1: false,
        LA2: false
      };

      refreshCollaborationBar();
    });

    /* TILKOBLINGSFEIL */

    socket.addEventListener("error", () => {

      if (collaboration.socket !== socket) {
        return;
      }

      collaboration.connected = false;
       snapshotReceived = false;
       setSyncFieldsEnabled(false);

      collaboration.participants = {
        LA1: false,
        LA2: false
      };

      refreshCollaborationBar();
    });
  }

   
/* ============================================================
   SANNTIDSSYNKRONISERING 3.2.0
   ORDINÆRE SKJEMAFELTER
   ============================================================ */


/* ============================================================
   SANNTIDSSYNKRONISERING 3.3.0
   LØPENDE ENDRINGER OG REDIGERINGSSTATUS
   ============================================================ */

const SYNC_FIELDS = new Set([
  "healthTg",
  "BAPS",
  "sarTg",
  "utmPosition",
  "dmmPosition",
  "placeName",
  "resourceId",
  "registration",
  "callsign",
  "fromLocation",
  "toLocation",
  "plannedRoute",
  "departureTime",
  "etaTime"
]);

const fieldRevisions = new Map();
const fieldTimers = new Map();
const remoteEditors = new Map();
const lastSentValues = new Map();

let applyingRemoteUpdate = false;
let snapshotReceived = false;
let activeEditingField = null;

const SYNC_DELAY = 300;
const EDITING_TIMEOUT = 15000;

/* ============================================================
   SEND MELDING
   ============================================================ */

function sendSyncMessage(data) {

  const socket = collaboration.socket;

  if (
    collaboration.mode !== "shared" ||
    !socket ||
    socket.readyState !== WebSocket.OPEN
  ) {
    return false;
  }

  try {

    socket.send(JSON.stringify(data));

    return true;

  } catch {

    return false;
  }
}

/* ============================================================
   REDIGERINGSSTATUS
   ============================================================ */

function refreshFieldAppearance(key) {

  const field = document.getElementById(key);

  if (!field) return;

  const editor = remoteEditors.get(key);

  const remotelyEdited =
    collaboration.mode === "shared" &&
    Boolean(editor);

  field.classList.toggle(
    "sar-remote-editing",
    remotelyEdited
  );

  field.classList.toggle(
    "sar-local-editing",
    collaboration.mode === "shared" &&
    activeEditingField === key &&
    !remotelyEdited
  );

  field.readOnly =
    collaboration.mode === "shared" &&
    (
      !snapshotReceived ||
      !collaboration.connected ||
      remotelyEdited
    );

  const indicatorId =
    "sar-editor-" + key;

  let indicator =
    document.getElementById(indicatorId);

  if (remotelyEdited) {

    if (!indicator) {

      indicator = document.createElement("span");

      indicator.id = indicatorId;

      indicator.className =
        "sar-editor-indicator";

      field.after(indicator);
    }

    indicator.textContent =
      editor.role + " redigerer";

  } else {

    indicator?.remove();
  }
}

function clearRemoteEditor(key) {

  const editor = remoteEditors.get(key);

  if (editor) {

    clearTimeout(editor.timeout);

    remoteEditors.delete(key);
  }

  refreshFieldAppearance(key);
}

function clearEditingState() {

  for (const timer of fieldTimers.values()) {

    clearTimeout(timer);
  }

  fieldTimers.clear();

  for (const editor of remoteEditors.values()) {

    clearTimeout(editor.timeout);
  }

  remoteEditors.clear();

  lastSentValues.clear();

  activeEditingField = null;

  for (const key of SYNC_FIELDS) {

    refreshFieldAppearance(key);
  }
}

function receiveEditingStatus(message) {

  if (
    !SYNC_FIELDS.has(message.key) ||
    !["LA1", "LA2"].includes(message.role) ||
    message.role === collaboration.role
  ) {
    return;
  }

  clearRemoteEditor(message.key);

  if (message.active !== true) return;

  // Ikke avbryt et felt brukeren allerede
  // har begynt å redigere.

  if (activeEditingField === message.key) {
    return;
  }

  const timeout = setTimeout(() => {

    clearRemoteEditor(message.key);

  }, EDITING_TIMEOUT);

  remoteEditors.set(message.key, {
    role: message.role,
    timeout
  });

  refreshFieldAppearance(message.key);
}

/* ============================================================
   TILGANG TIL FELT
   ============================================================ */

function setSyncFieldsEnabled(enabled) {

  if (!enabled) {

    clearEditingState();
  }

  for (const key of SYNC_FIELDS) {

    const field = document.getElementById(key);

    if (!field) continue;

    if (collaboration.mode === "local") {

      field.readOnly = false;

      field.classList.remove(
        "sar-remote-editing",
        "sar-local-editing"
      );

    } else {

      field.readOnly =
        !enabled || remoteEditors.has(key);
    }
  }
}

/* ============================================================
   HENT EKSISTERENDE AKSJONSSTATUS
   ============================================================ */

function requestSnapshot() {

  snapshotReceived = false;

  fieldRevisions.clear();

  setSyncFieldsEnabled(false);

  sendSyncMessage({
    type: "get-state"
  });
}

/* ============================================================
   MOTTA FELTENDRINGER
   ============================================================ */

function applyRemoteField(key, entry) {

  if (!SYNC_FIELDS.has(key)) return;

  const field = document.getElementById(key);

  if (
    !field ||
    !entry ||
    typeof entry.value !== "string"
  ) {
    return;
  }

  const revision = Number(entry.revision || 0);

  const previousRevision =
    fieldRevisions.get(key) || 0;

  if (revision < previousRevision) return;

  fieldRevisions.set(key, revision);

  // Unngå at eldre bekreftelser fra serveren
  // overskriver teksten vi fortsatt skriver.

  if (
    entry.role === collaboration.role &&
    activeEditingField === key
  ) {
    return;
  }

  if (
    activeEditingField === key &&
    entry.role !== collaboration.role
  ) {
    return;
  }

  lastSentValues.set(key, entry.value);

  if (field.value === entry.value) return;

  applyingRemoteUpdate = true;

  try {

    field.value = entry.value;

    field.dispatchEvent(
      new Event("input", {
        bubbles: true
      })
    );

  } finally {

    applyingRemoteUpdate = false;
  }
}

/* ============================================================
   BEHANDLE SERVERMELDINGER
   ============================================================ */

function handleSyncMessage(message) {

  if (message.type === "snapshot") {

    applyingRemoteUpdate = true;

    try {

      for (const key of SYNC_FIELDS) {

        const entry = message.fields?.[key] || {
          value: "",
          revision: 0
        };

        applyRemoteField(key, entry);
      }

    } finally {

      applyingRemoteUpdate = false;
    }

    snapshotReceived = true;

    setSyncFieldsEnabled(true);

    return;
  }

  if (message.type === "field-update") {

    applyRemoteField(
      message.key,
      message
    );

    return;
  }

  if (message.type === "editing") {

    receiveEditingStatus(message);

    return;
  }

  if (message.type === "presence") {

    for (const [key, editor] of remoteEditors) {

      if (
        message.participants?.[editor.role]
        !== true
      ) {

        clearRemoteEditor(key);
      }
    }

    return;
  }

  if (message.type === "error") {

    window.alert(
      message.message ||
      "Synkroniseringsfeil."
    );
  }
}

/* ============================================================
   KONTROLLER OM FELT KAN REDIGERES
   ============================================================ */

function canEditField(field) {

  return Boolean(
    field &&
    SYNC_FIELDS.has(field.id) &&
    !applyingRemoteUpdate &&
    collaboration.mode === "shared" &&
    collaboration.connected &&
    snapshotReceived &&
    !remoteEditors.has(field.id)
  );
}

/* ============================================================
   SEND FELTVERDI
   ============================================================ */

function sendFieldValue(field) {

  if (!canEditField(field)) return;

  const key = field.id;

  const value = field.value;

  if (lastSentValues.get(key) === value) {
    return;
  }

  const sent = sendSyncMessage({
    type: "field-update",
    key,
    value
  });

  if (sent) {

    lastSentValues.set(key, value);

  } else {

    snapshotReceived = false;

    setSyncFieldsEnabled(false);

    const status = $("#sarConnectionStatus");

    if (status) {

      status.textContent =
        "Frakoblet – endring ikke sendt";
    }
  }
}

/* ============================================================
   START REDIGERING
   ============================================================ */

function startFieldEditing(event) {

  const field = event.target;

  if (!canEditField(field)) return;

  activeEditingField = field.id;

  sendSyncMessage({
    type: "editing",
    key: field.id,
    active: true
  });

  refreshFieldAppearance(field.id);
}

/* ============================================================
   LØPENDE SYNKRONISERING
   ============================================================ */

function queueFieldUpdate(event) {

  const field = event.target;

  if (!canEditField(field)) return;

  const key = field.id;

  if (fieldTimers.has(key)) {

    clearTimeout(fieldTimers.get(key));
  }

  activeEditingField = key;

  sendSyncMessage({
    type: "editing",
    key,
    active: true
  });

  refreshFieldAppearance(key);

  const timer = setTimeout(() => {

    fieldTimers.delete(key);

    sendFieldValue(field);

  }, SYNC_DELAY);

  fieldTimers.set(key, timer);
}

/* ============================================================
   AVSLUTT REDIGERING
   ============================================================ */

function finishFieldEditing(event) {

  const field = event.target;

  if (
    !field ||
    !SYNC_FIELDS.has(field.id) ||
    applyingRemoteUpdate ||
    collaboration.mode !== "shared"
  ) {
    return;
  }

  const key = field.id;

  if (fieldTimers.has(key)) {

    clearTimeout(fieldTimers.get(key));

    fieldTimers.delete(key);
  }

  sendFieldValue(field);

  if (activeEditingField === key) {

    activeEditingField = null;

    sendSyncMessage({
      type: "editing",
      key,
      active: false
    });
  }

  refreshFieldAppearance(key);
}

/* ============================================================
   REGISTRER HENDELSER
   ============================================================ */

function setupSynchronization() {

  const form = $("#missingHelicopterForm");

  if (!form) return;

  form.addEventListener(
    "focusin",
    startFieldEditing
  );

  form.addEventListener(
    "input",
    queueFieldUpdate
  );

  form.addEventListener(
    "change",
    event => {

      sendFieldValue(event.target);
    }
  );

  form.addEventListener(
    "focusout",
    finishFieldEditing
  );

  // Oppretthold redigeringsstatus selv om
  // brukeren tar en pause i skrivingen.

  setInterval(() => {

    if (
      collaboration.mode !== "shared" ||
      !collaboration.connected ||
      !snapshotReceived ||
      !activeEditingField
    ) {
      return;
    }

    sendSyncMessage({
      type: "editing",
      key: activeEditingField,
      active: true
    });

  }, 5000);
}

  /* ============================================================
     LOKAL MODUS
     ============================================================ */

function startLocalMode() {

  clearCollaboration();

  collaboration.mode = "local";

  snapshotReceived = false;

  fieldRevisions.clear();

  setSyncFieldsEnabled(true);

  setStartStatus("");

  refreshCollaborationBar();

  showForm();
}

  /* ============================================================
     STATUSLINJE
     ============================================================ */

  function refreshCollaborationBar() {

    const status = $("#sarConnectionStatus");
    const dot = $("#sarConnectionDot");

    const information = $("#sarActionInformation");
    const participants = $("#sarParticipants");

    const code = $("#sarActionCode");

    const leave = $("#sarLeaveAction");
    const reconnect = $("#sarReconnect");

    const la1 = $("#sarParticipantLA1");
    const la2 = $("#sarParticipantLA2");

    if (!status || !dot) return;

    dot.classList.remove(
      "is-connected",
      "is-disconnected",
      "is-local"
    );

    /* LOKAL MODUS */

    if (collaboration.mode === "local") {

      status.textContent = "Lokal modus";

      dot.classList.add("is-local");

      if (information) {
        information.hidden = true;
      }

      if (participants) {
        participants.hidden = true;
      }

      if (reconnect) {
        reconnect.hidden = true;
      }

      if (leave) {
        leave.textContent = "Tilbake";
      }

      return;
    }

    /* SAMARBEIDSMODUS */

    status.textContent = collaboration.connected
      ? `Tilkoblet som ${collaboration.role} – testmodus`
      : `Frakoblet – ${collaboration.role}`;

    dot.classList.add(
      collaboration.connected
        ? "is-connected"
        : "is-disconnected"
    );

    if (information) {
      information.hidden = false;
    }

    if (participants) {
      participants.hidden = false;
    }

    if (code) {

      code.textContent =
        collaboration.actionCode || "–";
    }

    if (la1) {

      la1.textContent =
        collaboration.role === "LA1"
          ? "LA1 (deg)"
          : "LA1";

      la1.classList.toggle(
        "is-online",
        collaboration.connected &&
        collaboration.participants.LA1
      );

      la1.title =
        collaboration.connected &&
        collaboration.participants.LA1
          ? "LA1 er tilkoblet"
          : "LA1 er ikke bekreftet tilkoblet";
    }

    if (la2) {

      la2.textContent =
        collaboration.role === "LA2"
          ? "LA2 (deg)"
          : "LA2";

      la2.classList.toggle(
        "is-online",
        collaboration.connected &&
        collaboration.participants.LA2
      );

      la2.title =
        collaboration.connected &&
        collaboration.participants.LA2
          ? "LA2 er tilkoblet"
          : "LA2 er ikke bekreftet tilkoblet";
    }

    if (reconnect) {

      reconnect.hidden =
        collaboration.connected;
    }

    if (leave) {

      leave.textContent = "Forlat aksjon";
    }
  }

  /* ============================================================
     KOPIER AKSJONSKODE
     ============================================================ */

  async function copyActionCode() {

    if (!collaboration.actionCode) return;

    const button = $("#sarCopyCode");

    try {

      await navigator.clipboard.writeText(
        collaboration.actionCode
      );

      if (button) {

        button.textContent = "Kopiert";

        setTimeout(() => {

          button.textContent = "Kopier kode";

        }, 2000);
      }

    } catch {

      window.prompt(
        "Kopier aksjonskoden:",
        collaboration.actionCode
      );
    }
  }

  /* ============================================================
     NULLSTILL SAMARBEIDSSTATUS

     Selve skjemaet tømmes ikke.
     ============================================================ */

  function clearCollaboration() {

    const socket = collaboration.socket;

    collaboration.socket = null;

    if (socket) {

      try {
        socket.close(1000);
      } catch {}
    }

    collaboration.mode = null;
    collaboration.role = null;
    collaboration.actionCode = null;
    collaboration.token = null;
    collaboration.connected = false;

    collaboration.participants = {
      LA1: false,
      LA2: false
    };
  }

  /* ============================================================
     FORLAT AKSJON
     ============================================================ */

  async function leaveAction() {

    if (collaboration.mode === "local") {

      clearCollaboration();

      showStartScreen();

      return;
    }

    if (
      collaboration.mode !== "shared" ||
      collaboration.busy
    ) {
      return;
    }

    const isOwner =
      collaboration.role === "LA1";

    const confirmed = window.confirm(

      isOwner

        ? "Du er aksjonseier. Forlater du " +
          "aksjonen nå, mister du tilgangen " +
          "som LA1 i denne testversjonen. " +
          "Aksjonen slettes ikke. Fortsette?"

        : "Ønsker du å forlate aksjonen?"
    );

    if (!confirmed) return;

    setBusy(true);

    const leave = $("#sarLeaveAction");

    if (leave) {
      leave.disabled = true;
    }

    try {

      await api(
        `/api/${collaboration.actionCode}/leave`,
        collaboration.token
      );

      clearCollaboration();

      const input = $("#sarJoinCode");

      if (input) {
        input.value = "";
      }

      showStartScreen();

      setStartStatus(
        "Du har forlatt aksjonen."
      );

    } catch (error) {

      window.alert(
        "Kunne ikke forlate aksjonen: " +
        (error.message || "Ukjent feil.")
      );

    } finally {

      setBusy(false);

      if (leave) {
        leave.disabled = false;
      }
    }
  }

  /* ============================================================
     HENDELSER
     ============================================================ */

  function setupEvents() {

    $("#sarCreateAction")?.addEventListener(
      "click",
      createAction
    );

    $("#sarJoinAction")?.addEventListener(
      "click",
      joinAction
    );

    $("#sarJoinCode")?.addEventListener(
      "input",
      () => {

        setStartStatus("");

        refreshStartButtons();
      }
    );

    $("#sarJoinCode")?.addEventListener(
      "keydown",
      event => {

        if (
          event.key === "Enter" &&
          !$("#sarJoinAction")?.disabled
        ) {

          event.preventDefault();

          joinAction();
        }
      }
    );

    $("#sarLocalMode")?.addEventListener(
      "click",
      startLocalMode
    );

    $("#sarCopyCode")?.addEventListener(
      "click",
      copyActionCode
    );

    $("#sarReconnect")?.addEventListener(
      "click",
      connectSocket
    );

    $("#sarLeaveAction")?.addEventListener(
      "click",
      leaveAction
    );
  }

  /* ============================================================
     OPPSTART
     ============================================================ */

  function initialize() {

    const header = document.querySelector(
      ".sar-header, .opsix-header, header"
    );

    const form = $(".app-shell");

    if (!header || !form) {

      console.error(
        "OPSIX Samarbeid: Fant ikke skjema."
      );

      return;
    }

    if ($("#sarStartScreen")) return;

    const screen = createStartScreen();
    const bar = createCollaborationBar();

    header.after(screen, bar);

 setupEvents();

setupSynchronization();

refreshStartButtons();

showStartScreen();

    console.info(
      "OPSIX Samarbeid 3.1.0 initialisert."
    );
  }

  if (document.readyState === "loading") {

    document.addEventListener(
      "DOMContentLoaded",
      initialize
    );

  } else {

    initialize();
  }

})();
