
/* ============================================================
   OPSIX – SAVNET HELIKOPTER
   SAMARBEID 3.0.0
   TRINN 1 – BRUKERGRENSESNITT
   ============================================================ */

(() => {
  "use strict";

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const collaboration = {
    mode: null,
    role: null,
    actionCode: null,
    connected: false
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
          disabled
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
          disabled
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
          Samarbeidsmodus er under utvikling.
          Lokal modus fungerer som tidligere.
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

        <span id="sarConnectionStatus">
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
    const screen = $("#sarStartScreen");
    const bar = $("#sarCollaborationBar");
    const form = $(".app-shell");

    if (screen) screen.hidden = true;
    if (bar) bar.hidden = false;
    if (form) form.hidden = false;
  }

  /* ============================================================
     LOKAL MODUS
     ============================================================ */

  function startLocalMode() {
    collaboration.mode = "local";
    collaboration.role = null;
    collaboration.actionCode = null;
    collaboration.connected = false;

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
    const leaveButton = $("#sarLeaveAction");

    if (!status || !dot) return;

    dot.classList.remove(
      "is-connected",
      "is-disconnected",
      "is-local"
    );

    if (collaboration.mode === "local") {
      status.textContent = "Lokal modus";

      dot.classList.add("is-local");

      if (information) information.hidden = true;
      if (participants) participants.hidden = true;

      if (leaveButton) {
        leaveButton.textContent = "Tilbake";
      }

      return;
    }

    status.textContent = collaboration.connected
      ? "Tilkoblet"
      : "Ikke tilkoblet";

    dot.classList.add(
      collaboration.connected
        ? "is-connected"
        : "is-disconnected"
    );

    if (information) information.hidden = false;
    if (participants) participants.hidden = false;

    if (code) {
      code.textContent =
        collaboration.actionCode || "–";
    }

    if (leaveButton) {
      leaveButton.textContent = "Forlat aksjon";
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
    } catch (error) {
      console.error(
        "Kunne ikke kopiere aksjonskode:",
        error
      );
    }
  }

  /* ============================================================
     TILBAKE TIL START

     Skjemaet tømmes ikke.
     ============================================================ */

  function leaveAction() {
    if (collaboration.mode === "local") {
      collaboration.mode = null;

      showStartScreen();

      return;
    }

    // Serverstyrt avslutning implementeres senere.
  }

  /* ============================================================
     HENDELSER
     ============================================================ */

  function setupEvents() {
    $("#sarLocalMode")?.addEventListener(
      "click",
      startLocalMode
    );

    $("#sarCopyCode")?.addEventListener(
      "click",
      copyActionCode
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
        "OPSIX Samarbeid: Fant ikke skjema eller toppfelt."
      );

      return;
    }

    if ($("#sarStartScreen")) return;

    const screen = createStartScreen();
    const bar = createCollaborationBar();

    header.after(screen, bar);

    setupEvents();
    showStartScreen();

    console.info(
      "OPSIX Samarbeid 3.0.0 initialisert."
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

