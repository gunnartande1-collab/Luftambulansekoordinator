/* ============================================================
   OPSIX – SAVNET HELIKOPTER
   JAVASCRIPT 4.1.10-beta
   ============================================================ */

(() => {
  "use strict";

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const $$ = (selector, root = document) =>
    Array.from(root.querySelectorAll(selector));

  const state = {
    pob: null,
    criterion: [],
    checked: {},
    sub: {},
    answers: {
      atcc: null,
      elt: null,
      tracking: null
    },
    events: [],
  };


  let lastCopiedReport = null;
  let lastCopiedTime = null;
  let reportValid = false;

  const CRITERIA = {
    1: "Manglende kontakt og rød på Locus og Nødnett",
    2: "Ingen landingsmelding 10 minutter etter ETA",
    3: "Observasjon eller melding som gir mistanke om havari"
  };

  const ANSWER_TITLES = {
    atcc: "ATCC har hatt kontakt",
    elt: "ELT eller PLB aktivert",
    tracking: "Bedt HRS om mobilsporing"
  };

  /* ==========================================================
     1. SJEKKLISTER
     ========================================================== */

  const PHASES = [
    {
      id: "varsling",
      items: [
        {
          id: "v1",
          title: "Opprett hendelse i AMIS",
          bullets: [
            "Sted: Savnet helikopter",
            "Hastegrad: A",
            "Sett markering for sist kjente posisjon i Transmed",
            "Legg UTM inn i AMIS",
            "Type: Søk og redning",
            "Kopier inn rapporttekst"
          ]
        },
        {
          id: "v2",
          title: "Sett tiltak OPL AMK og ressurs OPL A"
        }
      ]
    },
    {
      id: "kontakt",
      items: [
        {
          id: "k1",
          title: "Anrop ressurs i LA SØR-ØST1, LA RW og eventuelt annen relevant TG × 3",
          report: "Anropt ressurs i LA SØR-ØST1, LA RW og evt. annen relevant TG",
          timed: true
        },
        {
          id: "k2",
          title: "Ring helikopterets DDI 1, DDI 2, GSM og SAT i én konferanse",
          report: "Ringt helikopterets DDI 1, DDI 2, GSM og SAT i én konferanse",
          timed: true
        },
        {
          id: "k3",
          title: "Ring ressurs-ID SAT (håndholdt) og håndradioene til crew",
          report: "Ringt ressursens SAT (håndholdt) og håndradioene til crewet",
          timed: true
        },
        {
          id: "k4",
          title: "Ring crewets private mobiltelefoner",
          report: "Ringt besetningens private mobiltelefoner",
          timed: true
        },
        {
          id: "k5",
          title: "Kontakt Oslo ATCC Supervisor",
          report: "Kontaktet Oslo ATCC Supervisor",
          timed: true,
          extra: "atcc"
        },
        {
          id: "k6",
          title: "Kontakt aktuelle kilder som kan ha informasjon",
          subs: [
            "Lokal AMK",
            "Pasient",
            "Innringer på skadestedet",
            "Andre ressurser"
          ],
          subTimed: true
        }
      ]
    },
    {
      id: "havari",
      items: [
        {
          id: "h1",
          title: "Iverksett SAR-varsling og sett tiltak i AMIS",
          report: "Iverksatt SAR-varsling og satt tiltak i AMIS",
          timed: true,
          extra: "sar"
        },
        {
          id: "h2",
          title: "Varsle nærmeste LA-ressurser i RW til savnet helikopter",
          report: "Varslet nærmeste LA-ressurser i RW til savnet helikopter",
          timed: true,
          bullets: [
            "Flight following i LA SØR-ØST1",
            "Oppdraget i aktuell SAR-TG"
          ]
        },
        {
          id: "h3",
          title: "Varsle NBKO dersom politihelikopter er involvert eller i området",
          report: "Varslet NBKO",
          timed: true,
          note: true
        },
        {
          id: "h4",
          title: "Ring og varsle OPL AMK",
          report: "Ringt og varslet OPL AMK Oslo",
          timed: true
        },
        {
          id: "h5",
          title: "Ring og varsle operativ vakt NLA",
          report: "Ringt og varslet operativ vakt NLA",
          timed: true
        },
        {
          id: "h6",
          title: "Kontakt HDO for status og posisjonslogg",
          report: "Kontaktet HDO for status og posisjonslogg",
          timed: true
        },
        {
          id: "h7",
          title: "Før fortløpende i AMIS og oppdater ressurser og HRS i SAR-TG"
        }
      ]
    },
    {
      id: "dokumentasjon",
      items: [
        {
          id: "d3",
          title: "Aksjonen avsluttet",
          report: "Aksjonen avsluttet",
          timed: true,
          extra: "closure"
        },
        {
          id: "d4",
          title: "Meld avvik med referanse til aksjonsnummeret",
          extra: "deviation"
        }
      ]
    }
  ];

  const ITEM_MAP = new Map();

  PHASES.forEach(phase => {
    phase.items.forEach(item => {
      ITEM_MAP.set(item.id, item);
    });
  });

  /* ==========================================================
     2. HJELPEFUNKSJONER
     ========================================================== */

  function make(tag, className = "", content = null) {
    const element = document.createElement(tag);

    if (className) {
      element.className = className;
    }

    if (content !== null) {
      element.textContent = content;
    }

    return element;
  }

  function value(id) {
    return String($("#" + id)?.value || "").trim();
  }

  function clock(date = new Date()) {
    return (
      String(date.getHours()).padStart(2, "0") +
      ":" +
      String(date.getMinutes()).padStart(2, "0")
    );
  }

  function normalizeText(text) {
    return String(text || "")
      .normalize("NFKC")
      .toLocaleLowerCase("nb-NO")
      .trim();
  }

  /* ==========================================================
     3. INNSTILLINGER – ZOOM OG VISNINGSMODUS
     ========================================================== */

  function setupSettings() {
    const theme = $("#sarTheme");
    const zoom = $("#sarZoom");
    const settings = $(".sar-settings");

    if (!theme || !zoom) return;

    const validThemes = ["dark", "light"];

    const validZoom = [
      "0.8", "0.9", "1", "1.1", "1.25"
    ];

    try {
      const savedTheme = localStorage.getItem(
        "opsix-sar-theme"
      );

      const savedZoom = localStorage.getItem(
        "opsix-sar-zoom"
      );

      theme.value = validThemes.includes(savedTheme)
        ? savedTheme
        : "dark";

      zoom.value = validZoom.includes(savedZoom)
        ? savedZoom
        : "1";

    } catch (error) {
      theme.value = "dark";
      zoom.value = "1";
    }

    function applySettings() {
      const selectedTheme =
        validThemes.includes(theme.value)
          ? theme.value
          : "dark";

      const selectedZoom =
        validZoom.includes(zoom.value)
          ? zoom.value
          : "1";

      document.documentElement.dataset.theme =
        selectedTheme;

      document.body.style.zoom = selectedZoom;

      try {
        localStorage.setItem(
          "opsix-sar-theme",
          selectedTheme
        );

        localStorage.setItem(
          "opsix-sar-zoom",
          selectedZoom
        );

      } catch (error) {
        // Skjemaet fungerer også uten lokal lagring.
      }
    }

    theme.addEventListener("change", applySettings);
    zoom.addEventListener("change", applySettings);

    document.addEventListener("click", event => {
      if (
        settings?.open &&
        !settings.contains(event.target)
      ) {
        settings.open = false;
      }
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && settings?.open) {
        settings.open = false;
        $("summary", settings)?.focus();
      }
    });

    applySettings();
  }

  /* ==========================================================
     4. TELEFONNUMMER OG KLOKKESLETT
     ========================================================== */

  function formatPhoneNumber(raw) {
    const original = String(raw ?? "").trim();

    if (!original) return "";

    const digits = original.replace(/\D/g, "");

    if (
      !/^\d{8}$/.test(digits) ||
      !/^[\d\s().-]+$/.test(original)
    ) {
      return original;
    }

    return (
      digits.slice(0, 3) + " " +
      digits.slice(3, 5) + " " +
      digits.slice(5)
    );
  }

  function formatTimeInput(raw) {
    const text = String(raw || "").trim();

    if (!text) return "";

    let hours;
    let minutes;

    const match = text.match(/^(\d{1,2}):(\d{2})$/);

    if (match) {
      hours = Number(match[1]);
      minutes = Number(match[2]);

    } else if (/^\d{3,4}$/.test(text)) {
      const padded = text.padStart(4, "0");

      hours = Number(padded.slice(0, 2));
      minutes = Number(padded.slice(2));

    } else {
      return text;
    }

    if (hours > 23 || minutes > 59) {
      return text;
    }

    return (
      String(hours).padStart(2, "0") +
      ":" +
      String(minutes).padStart(2, "0")
    );
  }

  /* ==========================================================
     5. TALEGRUPPER OG INDEKS
     ========================================================== */

  const TG = new Map();

  function tgKey(text) {
    return normalizeText(text)
      .replace(/æ/g, "ae")
      .replace(/ø/g, "o")
      .replace(/å/g, "a")
      .replace(/[\s._–—-]+/g, "");
  }

  function registerTg(name, index, aliases = []) {
    for (const alias of [name, ...aliases]) {
      const key = tgKey(alias);
      const existing = TG.get(key);

      if (existing && existing.index !== index) {
        continue;
      }

      TG.set(key, { name, index });
    }
  }

  function initializeTgRegister() {
    const health = [
      ["Oslo", ["osl"], 1010, 20],
      ["Innlandet", ["inn", "innl"], 1710, 20],
      ["Buskerud", ["bus", "busk"], 2210, 16],
      ["Skagerak", ["ska", "skag"], 2610, 10],
      ["Sørlandet", ["sor", "sorl"], 3010, 10]
    ];

    health.forEach(([name, aliases, base, count]) => {
      for (let n = 1; n <= count; n++) {
        const padded = String(n).padStart(2, "0");

        registerTg(
          name + "-" + padded,
          base + n,
          [name, ...aliases].flatMap(alias => [
            alias + n,
            alias + padded
          ])
        );
      }
    });

    [
      ["LA-SØR-ØST1", 1],
      ["LA-SØR-ØST2", 2],
      ["LA-VEST", 3],
      ["LA-MIDT", 4],
      ["LA-NORD", 5],
      ["FKS-01", 60],
      ["FKS-02", 87],
      ["FKS-03", 88],
      ["FKS-04", 89],
      ["HRS-SN-ANROP", 753],
      ["SAR-SJO-1", 751],
      ["SAR-SJO-2", 752],
      ["FINO-HEMS-1", 9219],
      ["FINO-H-70", 9221],
      ["FINO-H-80", 9222]
    ].forEach(([name, index]) => {
      registerTg(name, index);
    });

    const areas = [
      [1, 1070, 1100],
      [2, 1470, 1500],
      [3, 1770, 1800],
      [4, 2670, 2700],
      [5, 3070, 3100],
      [6, 3670, 3700],
      [7, 4370, 4400],
      [8, 5170, 5200],
      [9, 5570, 5600]
    ];

    areas.forEach(([area, bapsBase, sharedBase]) => {
      const prefix = String(area).padStart(2, "0");

      function add(series, number, index) {
        registerTg(
          `${prefix}-${series}-${number}`,
          index,
          [`${area}-${series}-${number}`]
        );
      }

      for (let n = 1; n <= 9; n++) {
        add("BAPS", n, bapsBase + n);
      }

      for (let n = 1; n <= 4; n++) {
        add("SAR", n, sharedBase + 40 + n);
      }

      for (let n = 1; n <= 5; n++) {
        add("SAMV", n, sharedBase + 10 + n);
      }

      for (let n = 1; n <= 2; n++) {
        add("SAMV", "A" + n, sharedBase + 15 + n);
      }

      for (let n = 11; n <= 29; n++) {
        add("SAMVUP", n, sharedBase + 10 + n);
      }
    });

    for (let n = 1; n <= 8; n++) {
      registerTg(`NOSE-EM-${n}`, 9070 + n);
      registerTg(`NOSE-CO-${n}`, 9085 + n);
      registerTg(`NOSE-H-${n}`, 9010 + n);
    }

    [
      ["RYGGE", 101],
      ["SOLA", 102],
      ["FLORØ", 103],
      ["ØRLAND", 104],
      ["BODØ", 105],
      ["BANAK", 106]
    ].forEach(([name, index]) => {
      registerTg(
        `330-${name}-3`,
        index,
        [`330 ${name}`]
      );
    });

    [
      ["1-1", "LSK", 11],
      ["1-2", "LSK", 12],
      ["1-3", "ÅL", 13],
      ["1-4", "ARN", 14],
      ["1-5", "DOM", 15],
      ["3-1", "STV", 31],
      ["3-3", "BGN", 33],
      ["3-5", "FDE", 35],
      ["4-1", "AES", 41],
      ["4-2", "TRD", 42],
      ["5-1", "BNN", 51],
      ["5-2", "EVE", 52],
      ["5-3", "TOS", 53],
      ["5-4", "KKN", 54]
    ].forEach(([id, base, index]) => {
      registerTg(
        `LA RW ${id} ${base}`,
        index,
        [`LA RW ${id}`]
      );
    });
  }

  /* ==========================================================
     6. TALEGRUPPER – SKJEMA OG RAPPORT
     ========================================================== */

  function formatTgField(raw) {
    const text = String(raw || "").trim();

    if (!text) return "";

    const result = TG.get(tgKey(text));

    return result ? result.name : text;
  }

  function formatTg(raw) {
    const text = String(raw || "").trim();

    if (!text) return "";

    const result = TG.get(tgKey(text));

    return result
      ? `${result.name} (indeks ${result.index})`
      : text;
  }

  function getTalkgroups() {
    return [
      value("healthTg"),
      value("BAPS"),
      value("sarTg"),
      ...$$("#otherTgContainer .other-tg-input")
        .map(input => input.value.trim())
    ]
      .filter(Boolean)
      .map(formatTg);
  }

  function isTalkgroupField(target) {
    return (
      ["healthTg", "BAPS", "sarTg"].includes(target.id) ||
      target.classList.contains("other-tg-input")
    );
  }

  function normalizeTalkgroupField(target) {
    if (!isTalkgroupField(target)) return;

    target.value = formatTgField(target.value);
  }

  /* ==========================================================
     7. HELIKOPTER OG CREW
     ========================================================== */

  function normalizeResource(raw) {
    const text = String(raw || "").trim();

    if (!text) return "";

    const match = text.match(
      /^(?:LA|LUFTAMBULANSE)?\s*(\d+)\s*-\s*(\d+)$/i
    );

    return match
      ? `LA ${match[1]}-${match[2]}`
      : text;
  }

  function normalizeRegistration(raw) {
    const original = String(raw || "").trim();
    if (!original) return "";
    const withoutType = original.replace(/^((?:LN[\s-]*)?[A-Z]{3})\s*\([^()]*\)$/i, "$1");
    const clean = withoutType.toUpperCase().replace(/[\s-]/g, "");
    if (/^[A-Z]{3}$/.test(clean)) return "LN-" + clean;
    if (/^LN[A-Z0-9]{3}$/.test(clean)) return "LN-" + clean.slice(2);
    return original.toUpperCase();
  }

  function policeHelicopter() {
    return /^LN-OR[ABC]$/.test(normalizeRegistration(value("registration")));
  }

  // Offentlig typeregister (foreløpig testliste, NLA-oversikt 27.09.2024).
  // Nummerregisteret nedenfor er innebygd i klienten etter ønske fra eier.
  const AIRCRAFT_REGISTER = Object.freeze({
    "LN-ORA": Object.freeze({model: "AW169", callsign: "HEP01"}),
    "LN-ORB": Object.freeze({model: "AW169", callsign: "HEP02"}),
    "LN-ORC": Object.freeze({model: "AW169", callsign: "HEP03"}),
    "LN-OUD": Object.freeze({model: "H135 T3H"}),
    "LN-OUE": Object.freeze({model: "H135 T3H"}),
    "LN-OUF": Object.freeze({model: "H135 T3H"}),
    "LN-OUG": Object.freeze({model: "H135 T3H"}),
    "LN-OUH": Object.freeze({model: "H135 T3H"}),
    "LN-OUJ": Object.freeze({model: "H135 T3H"}),
    "LN-OOO": Object.freeze({model: "H145 D2"}),
    "LN-OOR": Object.freeze({model: "H145 D2"}),
    "LN-OOT": Object.freeze({model: "H145 D2"}),
    "LN-OOX": Object.freeze({model: "H145 D2"}),
    "LN-OOA": Object.freeze({model: "H145 D3"}),
    "LN-OOB": Object.freeze({model: "H145 D3"}),
    "LN-OOU": Object.freeze({model: "H145 D3"}),
    "LN-OTH": Object.freeze({model: "H145 D3"}),
    "LN-OTI": Object.freeze({model: "H145 D3"}),
    "LN-OTJ": Object.freeze({model: "H145 D3"}),
    "LN-OTK": Object.freeze({model: "H145 D3"}),
    "LN-OTN": Object.freeze({model: "H145 D3"}),
    "LN-ODL": Object.freeze({model: "AW139"}),
    "LN-ODM": Object.freeze({model: "AW139"})
  });
  const CONTACT_IDS = Object.freeze({
    aircraftDdi1: "ddi1", aircraftDdi2: "ddi2",
    aircraftGsm: "gsm", aircraftSat: "sat",
    aircraftSatHandheld: "handheld"
  });
  const BASE_IDS = new Set(["1-1","1-2","1-7","1-3","1-4","1-5","3-1","3-3","3-5","4-1","4-2","5-1","5-2","5-3","5-4"]);
  let lastRegistration = "";
  // =============================================================
  // SAMBANDSREGISTER – REDIGER NUMRENE HER VED ENDRINGER.
  // Kilde: innsendt NLA-oversikt, datert 27.09.2024. Kontroller mot
  // gjeldende godkjent oversikt. Ved publisering av denne JavaScript-
  // filen blir alle numrene synlige i kildekoden for alle besøkende.
  // Oppdater sourceDate når en ny godkjent oversikt er innarbeidet.
  // =============================================================
  const BUILTIN_CONTACT_DIRECTORY = {
    "schema": 1,
    "sourceDate": "2024-09-27",
    "aircraft": {
      "LN-OUD": {"ddi1": "87895841", "ddi2": "87895842", "gsm": [{"number": "48276405", "network": ""}], "sat": "00881631405231"},
      "LN-OUE": {"ddi1": "87895851", "ddi2": "87895852", "gsm": [{"number": "94856570", "network": ""}], "sat": "00881622407916"},
      "LN-OUF": {"ddi1": "87895861", "ddi2": "87895862", "gsm": [{"number": "48293931", "network": ""}], "sat": "00881631401815"},
      "LN-OUG": {"ddi1": "87895871", "ddi2": "87895872", "gsm": [{"number": "94866689", "network": ""}], "sat": "00881622406994"},
      "LN-OUH": {"ddi1": "87895881", "ddi2": "87895882", "gsm": [{"number": "48172597", "network": ""}], "sat": "00881622487215"},
      "LN-OUJ": {"ddi1": "87895891", "ddi2": "87895892", "gsm": [{"number": "48002343", "network": ""}], "sat": "00881652415484"},
      "LN-OOA": {"ddi1": "87895991", "ddi2": "87895992", "gsm": [{"number": "90093596", "network": ""}], "sat": "00881652441509"},
      "LN-OOB": {"ddi1": "87895811", "ddi2": "87895812", "gsm": [{"number": "90732638", "network": ""}], "sat": "00881623482972"},
      "LN-OOO": {"ddi1": "87895901", "ddi2": "87895902", "gsm": [{"number": "48057313", "network": ""}], "sat": "00881622407320"},
      "LN-OOR": {"ddi1": "87895921", "ddi2": "87895922", "gsm": [{"number": "48041304", "network": ""}], "sat": "00881622407452"},
      "LN-OOT": {"ddi1": "87895931", "ddi2": "87895932", "gsm": [{"number": "48046956", "network": ""}], "sat": "00881622408000"},
      "LN-OOU": {"ddi1": "87895941", "ddi2": "87895942", "gsm": [{"number": "90511363", "network": ""}], "sat": "00881622407319"},
      "LN-OOX": {"ddi1": "87895951", "ddi2": "87895952", "gsm": [{"number": "94881626", "network": ""}], "sat": "00881622407946"},
      "LN-OTH": {"ddi1": "87895981", "ddi2": "87895982", "gsm": [{"number": "46800484", "network": ""}], "sat": "00881623435158"},
      "LN-OTI": {"ddi1": "87895801", "ddi2": "87895802", "gsm": [{"number": "90774525", "network": ""}], "sat": "00881652412573"},
      "LN-OTJ": {"ddi1": "87895791", "ddi2": "87895792", "gsm": [{"number": "90175498", "network": ""}], "sat": "00881652412689"},
      "LN-OTK": {"ddi1": "87895781", "ddi2": "87895782", "gsm": [{"number": "96042396", "network": "Telenor"}, {"number": "40302853", "network": "Telia"}], "sat": "00881622407321"},
      "LN-OTN": {"ddi1": "87895911", "ddi2": "87895912", "gsm": [{"number": "96043259", "network": "Telenor"}, {"number": "40337230", "network": "Telia"}], "sat": "00881652417438"},
      "LN-ODL": {"ddi1": "87895961", "ddi2": "87895962", "gsm": [{"number": "94865279", "network": ""}], "sat": "00881652417570"},
      "LN-ODM": {"ddi1": "87895971", "ddi2": "87895972", "gsm": [{"number": "47655817", "network": ""}], "sat": "00881652415523"}
    },
    "bases": {
      "1-1": {"handheld": "00881652439199"},
      "1-2": {"handheld": "00881652438921"},
      "1-3": {"handheld": "00881652437925"},
      "1-4": {"handheld": "00881652437949"},
      "1-5": {"handheld": "00881652436549"},
      "3-1": {"handheld": "00881652436512"},
      "3-3": {"handheld": "00881652436564"},
      "3-5": {"handheld": "00881652436543"},
      "4-1": {"handheld": "00881652439261"},
      "4-2": {"handheld": "00881652436485"},
      "5-1": {"handheld": "00881652414469"},
      "5-2": {"handheld": "00881652436572"},
      "5-3": {"handheld": "00881652438079"},
      "5-4": {"handheld": "00881652436533"},
      "1-7": {"uses": ["1-1", "1-2"]}
    }
  };

  function aircraftEntry(raw) {
    return AIRCRAFT_REGISTER[normalizeRegistration(raw)] || {};
  }

  function formatRegistration(raw) {
    const registration = normalizeRegistration(raw);
    const model = aircraftEntry(registration).model;
    return model ? registration + " (" + model + ")" : registration;
  }

  // Kontroller formatet før en hel registerversjon tas i bruk.
  // Alle nummer skal være strenger, slik at innledende nuller beholdes.
  function validateContactDirectory(data) {
    const record = v => v !== null && typeof v === "object" && !Array.isArray(v);
    const exact = (v, keys) => record(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
    const ddi = v => typeof v === "string" && /^\d{8}$/.test(v);
    const sat = v => typeof v === "string" && /^00[1-9]\d{9,14}$/.test(v);
    const parseDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
    const require = condition => { if (!condition) throw new Error("Ugyldig registerformat."); };

    require(exact(data, ["schema","sourceDate","aircraft","bases"]) &&
      data.schema === 1 && parseDate(data.sourceDate) && record(data.aircraft) && record(data.bases));
    const aircraft = Object.create(null), bases = Object.create(null);
    for (const [key, entry] of Object.entries(data.aircraft)) {
      require(/^LN-[A-Z]{3}$/.test(key) && Object.hasOwn(AIRCRAFT_REGISTER,key) && !/^LN-OR[ABC]$/.test(key));
      require(exact(entry, ["ddi1","ddi2","gsm","sat"]) && ddi(entry.ddi1) && ddi(entry.ddi2) && entry.ddi1 !== entry.ddi2 && sat(entry.sat));
      require(Array.isArray(entry.gsm) && entry.gsm.length >= 1 && entry.gsm.length <= 2);
      require(entry.gsm.every(x => exact(x, ["number","network"]) && ddi(x.number) && ["","Telenor","Telia"].includes(x.network)));
      require(new Set(entry.gsm.map(x => x.number)).size === entry.gsm.length);
      if (entry.gsm.length === 2) require(new Set(entry.gsm.map(x => x.network)).size === 2 && entry.gsm.every(x => x.network));
      aircraft[key] = {ddi1: entry.ddi1, ddi2: entry.ddi2, gsm: entry.gsm.map(x => ({number:x.number,network:x.network})), sat: entry.sat};
    }
    for (const [key, entry] of Object.entries(data.bases)) {
      require(BASE_IDS.has(key));
      if (key === "1-7") {
        require(exact(entry, ["uses"]) && Array.isArray(entry.uses) && entry.uses.length === 2 && entry.uses.includes("1-1") && entry.uses.includes("1-2"));
        bases[key] = {uses:["1-1","1-2"]};
      } else {
        require(exact(entry, ["handheld"]) && sat(entry.handheld));
        bases[key] = {handheld:entry.handheld};
      }
    }
    if (bases["1-7"]) require(bases["1-1"] && bases["1-2"]);
    return {sourceDate:data.sourceDate,aircraft,bases};
  }

  // Valider én gang ved oppstart. Et feilaktig register skal ikke stoppe
  // resten av skjemaet eller føre til at feil nummer vises.
  const contactDirectory = (() => {
    try {
      return validateContactDirectory(BUILTIN_CONTACT_DIRECTORY);
    } catch {
      console.error("OPSIX: Sambandsregisteret er ugyldig. Kontaktfeltene står tomme.");
      return null;
    }
  })();

  function displayContact(id, text) {
    const field = $("#"+id);
    if (field && field.value !== text) field.value = text;
  }

  // Ett oppslag for både skjema og rapport, slik at rapporten aldri
  // tar med gamle telefonnumre fra en tidligere registrering eller base.
  function lookupAircraftContacts() {
    const reg = normalizeRegistration(value("registration"));
    const base = normalizeResource(value("resourceId")).match(/^LA (\d+-\d+)$/)?.[1];
    const entry = contactDirectory?.aircraft[reg];
    const b = base && contactDirectory?.bases[base];

    // Håndholdt SAT følger ressurs-ID. Ikke gjett hvilken av 1-1 eller 1-2 LA 1-7 bruker.
    let handheld = "";
    if (b && !policeHelicopter()) {
      handheld = b.uses
        ? b.uses.map(id => "LA " + id + ": " + contactDirectory.bases[id].handheld).join("\n")
        : b.handheld || "";
    }
    return {
      aircraftDdi1: entry ? formatPhoneNumber(entry.ddi1) : "",
      aircraftDdi2: entry ? formatPhoneNumber(entry.ddi2) : "",
      aircraftGsm: entry ? entry.gsm.map(g => formatPhoneNumber(g.number) + (g.network ? " (" + g.network + ")" : "")).join("\n") : "",
      aircraftSat: entry?.sat || "",
      aircraftSatHandheld: handheld
    };
  }

  function updateAircraftContacts() {
    for (const [id, text] of Object.entries(lookupAircraftContacts())) {
      displayContact(id, text);
    }
    const status = $("#sarContactStatus");
    if (status) {
      status.hidden = Boolean(contactDirectory);
      status.textContent = contactDirectory
        ? ""
        : "Sambandsregister utilgjengelig – kontroller numrene i godkjent oversikt.";
    }
  }

  // Automatisk callsign ved faktisk lokal endring av registreringen.
  // Import fra LA2 skal ikke skape nye skrivinger til et annet delt felt.
  // Et manuelt korrigert callsign beholdes ved fokusbytte og synkronisering.
  function registrationChanged() {
    const registration = normalizeRegistration(value("registration"));
    const field = $("#callsign");
    if (registration !== lastRegistration && field && !field.readOnly) {
      const next = aircraftEntry(registration).callsign;
      const previous = aircraftEntry(lastRegistration).callsign;
      if (next) field.value = next;
      else if (previous && field.value === previous) field.value = "";
    }
    updateCrewRoles();
  }

  function updateCrewRoles() {
    lastRegistration = normalizeRegistration(value("registration"));
    updateAircraftContacts();
    const police = policeHelicopter();

    if ($("#rescuerRole")) {
      $("#rescuerRole").textContent =
        police ? "PCM" : "HCM";
    }

    if ($("#doctorRole")) {
      $("#doctorRole").textContent =
        police ? "PCM" : "Lege";
    }

    if ($("#doctorIcon")) {
      $("#doctorIcon").src = police
        ? "../img/redningsmann.svg"
        : "../img/lege.svg";
    }

    $("#rescuerName")?.setAttribute(
      "aria-label",
      police ? "PCM navn" : "HCM navn"
    );

    $("#rescuerPhone")?.setAttribute(
      "aria-label",
      police ? "PCM mobilnummer" : "HCM mobilnummer"
    );

    $("#doctorName")?.setAttribute(
      "aria-label",
      police ? "PCM navn" : "Lege navn"
    );

    $("#doctorPhone")?.setAttribute(
      "aria-label",
      police ? "PCM mobilnummer" : "Lege mobilnummer"
    );
  }

  /* ==========================================================
     8. POB
     ========================================================== */

  function setupPob() {
    $$("#pobChips button").forEach(button => {
      button.addEventListener("click", () => {
        const n = Number(button.dataset.pob);

        state.pob = state.pob === n ? null : n;

        refreshPob();
        maintainPax();
        updateReport();
      });
    });

    refreshPob();
  }

  function refreshPob() {
    $$("#pobChips button").forEach(button => {
      const active =
        Number(button.dataset.pob) === state.pob;

      button.classList.toggle("active", active);

      button.setAttribute(
        "aria-pressed",
        String(active)
      );
    });
  }

  /* ==========================================================
     9. AUTOMATISKE PAX-FELTER
     ========================================================== */

  function createPaxRow() {
    const row = make("div", "sh-person pax-row");
    const role = make("div", "sh-role");
    // Inline SVG: PAX-ikonet er uavhengig av filsti og manglende bildefil.
    const ns = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(ns, "svg");
    icon.setAttribute("class", "pax-icon");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("fill", "none");
    icon.setAttribute("stroke", "currentColor");
    icon.setAttribute("stroke-width", "1.8");
    icon.setAttribute("stroke-linecap", "round");
    icon.setAttribute("stroke-linejoin", "round");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("focusable", "false");
    const head = document.createElementNS(ns, "circle");
    head.setAttribute("cx", "12");
    head.setAttribute("cy", "6");
    head.setAttribute("r", "3");
    const body = document.createElementNS(ns, "path");
    body.setAttribute("d", "M5 21v-3a7 7 0 0 1 14 0v3M5 21h14");
    icon.append(head, body);

    role.append(
      icon,
      make("span", "pax-label", "PAX")
    );

    const name = make("input", "pax-name");

    name.type = "text";
    name.placeholder = "Navn";

    const phone = make("input", "pax-phone");

    phone.type = "tel";
    phone.placeholder = "Mobilnummer";
    phone.dataset.phoneFormat = "true";

    row.append(role, name, phone);

    return row;
  }

  function paxHasContent(row) {
    return Boolean(
      $(".pax-name", row)?.value.trim() ||
      $(".pax-phone", row)?.value.trim()
    );
  }

  function maintainPax() {
    const container = $("#traineeContainer");

    if (!container) return;

    const expectedPax = Math.max(
      0,
      (state.pob ?? 3) - 3
    );

    let rows = $$(".pax-row", container);

    // Fjern bare tomme PAX-felt.
    // Registrerte navn og telefonnummer beholdes.

    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows.length <= expectedPax) break;

      const row = rows[i];

      if (
        !paxHasContent(row) &&
        !row.contains(document.activeElement)
      ) {
        row.remove();
        rows.splice(i, 1);
      }
    }

    // Opprett alle nødvendige PAX-felt umiddelbart.

    while (rows.length < expectedPax) {
      const row = createPaxRow();

      container.appendChild(row);
      rows.push(row);
    }

    rows.forEach((row, index) => {
      const n = index + 1;

      $(".pax-label", row).textContent = "PAX " + n;

      $(".pax-name", row).setAttribute(
        "aria-label",
        `PAX ${n} navn`
      );

      $(".pax-phone", row).setAttribute(
        "aria-label",
        `PAX ${n} mobilnummer`
      );
    });


  }

  /* ==========================================================
     10. DYNAMISKE TALEGRUPPER
     ========================================================== */

  function createOtherTgField() {
    const input = make("input", "other-tg-input");

    input.type = "text";

    input.setAttribute(
      "aria-label",
      "Annen talegruppe"
    );

    return input;
  }

  function maintainOtherTg() {
    const container = $("#otherTgContainer");

    if (!container) return;

    $$(".other-tg-input", container).forEach(input => {
      if (
        !input.value.trim() &&
        input !== document.activeElement
      ) {
        input.remove();
      }
    });

    let inputs = $$(".other-tg-input", container);

    if (
      !inputs.length ||
      inputs[inputs.length - 1].value.trim()
    ) {
      container.appendChild(createOtherTgField());
    }

    inputs = $$(".other-tg-input", container);

    const blanks = inputs.filter(
      input => !input.value.trim()
    );

    if (blanks.length > 1) {
      const keep = blanks.find(
        input => input === document.activeElement
      ) || blanks[blanks.length - 1];

      blanks.forEach(input => {
        if (input !== keep) input.remove();
      });
    }

    $$(".other-tg-input", container).forEach(
      (input, index) => {
        if (index === 0) {
          input.id = "otherTgFirst";
        } else {
          input.removeAttribute("id");
        }
      }
    );
  }

  /* ==========================================================
     11. UTLØSENDE KRITERIUM
     ========================================================== */

  function setupCriteria() {
    $$("#criteriaButtons button").forEach(button => {
      button.addEventListener("click", () => {
        const n = Number(button.dataset.criterion);

        state.criterion =
          state.criterion.includes(n) ? state.criterion.filter(x => x !== n) : [...state.criterion, n].sort();

        refreshCriteria();
        updateReport();
      });
    });

    refreshCriteria();
  }

  function refreshCriteria() {
    $$("#criteriaButtons button").forEach(button => {
      const active =
        state.criterion.includes(Number(button.dataset.criterion));

      button.classList.toggle("active", active);

      button.setAttribute(
        "aria-pressed",
        String(active)
      );
    });

    const wrapper = $("#observationWrapper");

    if (wrapper) {
      wrapper.hidden = !state.criterion.includes(3);
    }
  }

  /* ==========================================================
     12. KOLLAPS AV SJEKKPUNKTER
     ========================================================== */
function sarAnswered() {
  return ["Ja","Nei"].includes(state.answers.elt)&&["Ja","Nei"].includes(state.answers.tracking);
}
function anyContact() {
  return [0,1,2,3].some(n => Boolean(state.sub["k6:"+n]));
}
function mainChecked(id) {
  // SAR requires a deliberate manual check, independent of each answer.
  return Boolean(state.checked[id]) || (id==="k6"&&anyContact());
}
function phaseComplete(id) {
  if (id==="criterion") return state.criterion.length>0;
  const phase=PHASES.find(p=>p.id===id);
  if(!phase)return false;
  return phase.items.every(item=>{
    if(!mainChecked(item.id))return false;
    if(item.id==="k5")return ["Ja","Nei"].includes(state.answers.atcc);
    if(item.id==="h1")return sarAnswered();
    if(item.id==="d3")return Boolean(value("closureReason"));
    if(item.id==="d4")return Boolean(value("deviationNumber"));
    return true;
  });
}
function refreshPhaseCompletion() {
  const sections=[["criterion",$("#phase-criterion")],...PHASES.map(p=>[p.id,$("#phase-"+p.id)?.closest("details")])];
  for(const [id,section] of sections){
    // Update the green title only; never change details.open or move focus.
    // Native summary activation (mouse / Enter / Space) is the sole toggle.
    if(section)section.classList.toggle("sar-phase-complete",phaseComplete(id));
  }
}

  /* ==========================================================
     13. BYGG SJEKKLISTER
     ========================================================== */

  function buildChecklist() {
    PHASES.forEach(phase => {
      const container = $("#phase-" + phase.id);

      if (!container) return;

      container.replaceChildren();

      phase.items.forEach(item => {
        container.appendChild(
          createChecklistRow(item)
        );
      });
    });
  }

  function createChecklistRow(item) {
    const row = make("div", "sh-check-row");

    row.dataset.row = item.id;

    const main = make("div", "sh-check-main");
    const label = make("label", "sh-check-label");
    const checkbox = make("input");

    checkbox.type = "checkbox";
    checkbox.dataset.check = item.id;

    label.append(
      checkbox,
      make("span", "", item.title)
    );

    main.appendChild(label);

    if (item.timed) {
      const time = make("span", "sh-time");

      time.dataset.time = item.id;
      main.appendChild(time);
    }

    row.appendChild(main);

    /* MERKNAD */

    if (item.note) {
      const note = make(
        "textarea",
        "sh-nbko-note"
      );

      note.rows = 1;
      note.placeholder = "Merknad";
      note.dataset.note = item.id;

      note.setAttribute(
        "aria-label",
        "Merknad – " + item.title
      );

      row.appendChild(note);
    }

    /* KULEPUNKTER */

    if (item.bullets?.length) {
      const detail = make("div", "sh-detail");
      const list = make("ul", "sh-bullet-list");

      item.bullets.forEach(text => {
        list.appendChild(make("li", "", text));
      });

      detail.appendChild(list);
      row.appendChild(detail);
    }

    /* KONTAKT AKTUELLE KILDER */

    if (item.subs?.length) {
      const detail = make("div", "sh-detail");

      item.subs.forEach((text, index) => {
        const isOtherResource =
          item.id === "k6" && index === 3;

        const sub = make(
          isOtherResource ? "div" : "label",
          isOtherResource
            ? "sh-sub sh-other-resource"
            : "sh-sub"
        );

        const check = make("input");

        check.type = "checkbox";
        check.dataset.sub = item.id + ":" + index;

        check.setAttribute(
          "aria-label",
          text
        );

        sub.appendChild(check);

        if (isOtherResource) {
          const other = make(
            "input",
            "sh-inline-note sh-resource-input"
          );

          other.type = "text";
          other.id = "otherContactResource";
          other.placeholder = "Andre ressurser?";

          other.setAttribute(
            "aria-label",
            "Navn på annen kontaktet ressurs"
          );

          sub.appendChild(other);

        } else {
          sub.appendChild(make("span", "", text));
        }

        if (item.subTimed) {
          const time = make("span", "sh-time");

          time.dataset.subtime =
            item.id + ":" + index;

          sub.appendChild(time);
        }

        detail.appendChild(sub);
      });

      row.appendChild(detail);
    }

    /* OSLO ATCC */

    if (item.extra === "atcc") {
      const panel = make(
        "div",
        "sh-atcc-question"
      );

      panel.appendChild(
        createChoiceGroup(
          "atcc",
          "Har Oslo ATCC hatt kontakt med helikopteret?",
          ["Ja", "Nei"]
        )
      );

      const detail = make("div");

      detail.id = "atccDetail";
      detail.hidden = true;

      const detailLabel = make(
        "label",
        "sh-field-label",
        "Beskrivelse og tidspunkt for siste kontakt"
      );

      detailLabel.htmlFor = "atccDescription";

      const description = make("textarea");

      description.id = "atccDescription";
      description.rows = 2;

      detail.append(detailLabel, description);
      panel.appendChild(detail);

      row.appendChild(panel);
    }

    /* SAR */

    if (item.extra === "sar") {
      row.appendChild(createSarInformation());
    }

    /* AVSLUTNING */

    if (item.extra === "closure") {
      const closure = make("div", "sh-closure");

      const label = make(
        "label",
        "",
        "Begrunnelse for avslutning"
      );

      label.htmlFor = "closureReason";

      const description = make("textarea");

      description.id = "closureReason";
      description.rows = 3;
      description.placeholder =
        "Skriv begrunnelse for avslutning";

      closure.append(label, description);
      row.appendChild(closure);
    }

    /* AVVIK */

    if (item.extra === "deviation") {
      const closure = make("div", "sh-closure");

      const label = make(
        "label",
        "",
        "Avviksnummer / referanse"
      );

      label.htmlFor = "deviationNumber";

      const input = make("input");

      input.id = "deviationNumber";
      input.type = "text";

      closure.append(label, input);
      row.appendChild(closure);
    }

    return row;
  }

  /* ==========================================================
     14. SAR-SPØRSMÅL
     ========================================================== */

  function createSarInformation() {
    const detail = make("div", "sh-detail");
    const list = make("ul", "sh-bullet-list");

    list.appendChild(
      make("li", "", "Gi informasjon fra rapportteksten")
    );

    list.appendChild(
      make("li", "", "Oppgi hvilke LA-ressurser som er varslet")
    );

    const elt = make("li");

    elt.appendChild(
      createChoiceGroup(
        "elt",
        "ELT eller PLB aktivert?",
        ["Ja", "Nei"]
      )
    );

    elt.appendChild(
      createSarDescription("elt")
    );

    list.appendChild(elt);

    const tracking = make("li");

    tracking.appendChild(
      createChoiceGroup(
        "tracking",
        "Bedt HRS om mobilsporing?",
        ["Ja", "Nei"]
      )
    );

    tracking.appendChild(
      createSarDescription("tracking")
    );

    list.appendChild(tracking);

    detail.appendChild(list);

    return detail;
  }

  function createSarDescription(key) {
    const wrapper = make(
      "div",
      "sh-sar-description"
    );

    wrapper.id = key + "Detail";
    wrapper.hidden = true;

    const label = make(
      "label",
      "sh-field-label",
      "Beskrivelse / opplysninger"
    );

    label.htmlFor = key + "Description";

    const textarea = make("textarea");

    textarea.id = key + "Description";
    textarea.rows = 2;
    textarea.placeholder = "Utdyp svaret";

    wrapper.append(label, textarea);

    return wrapper;
  }

  function createChoiceGroup(key, title, options) {
    const row = make("div", "sh-question-row");

    row.appendChild(make("span", "", title));

    const buttons = make(
      "div",
      "sh-answer-buttons"
    );

    options.forEach(option => {
      const button = make("button", "", option);

      button.type = "button";
      button.dataset.answer = key;
      button.dataset.value = option;

      buttons.appendChild(button);
    });

    row.appendChild(buttons);

    return row;
  }

  /* ==========================================================
     15. TIDSREGISTRERING
     ========================================================== */

  function mainEventKey(id) {
    return "i:" + id;
  }

  function subEventKey(id, index) {
    return "s:" + id + ":" + index;
  }

  function answerEventKey(key) {
    return "answer:" + key;
  }

  function addEvent(key, title, note = "") {
    state.events.push({
      id: crypto.randomUUID(),
      key,
      title,
      note,
      time: new Date()
    });
  }

  function eventsFor(key) {
    return state.events
      .filter(event => event.key === key)
      .sort(
        (a, b) =>
          a.time.getTime() - b.time.getTime()
      );
  }

  function removeEventsFor(key) {
    state.events = state.events.filter(
      event => event.key !== key
    );
  }

  function getNote(id) {
    return String(
      $(`[data-note="${id}"]`)?.value || ""
    ).trim();
  }

  /* ==========================================================
     16. HOVEDPUNKTER
     ========================================================== */

  function changeMainCheckbox(id, checked) {
    const item = ITEM_MAP.get(id);

    if (!item) return;

    if (
      checked &&
      id === "d3" &&
      !value("closureReason")
    ) {
      alert("Skriv begrunnelse for avslutning først.");

      refreshChecklist();
      $("#closureReason")?.focus();

      return;
    }

    if (
      checked &&
      id === "d4" &&
      !value("deviationNumber")
    ) {
      alert("Skriv inn avviksnummer eller referanse først.");

      refreshChecklist();
      $("#deviationNumber")?.focus();

      return;
    }

    state.checked[id] = checked;

    if (item.timed) {
      const key = mainEventKey(id);

      if (!checked) {
        removeEventsFor(key);

      } else if (!eventsFor(key).length) {
        addEvent(
          key,
          item.report || item.title,
          id === "d3"
            ? value("closureReason")
            : getNote(id)
        );
      }
    }

    /* ATCC – eksisterende logikk */

    if (id === "k5") {
      if (checked && state.answers.atcc) {
        removeEventsFor(mainEventKey("k5"));
      }

      if (!checked && state.answers.atcc) {
        state.answers.atcc = null;

        removeEventsFor(
          answerEventKey("atcc")
        );
      }
    }

    /*
      Kontaktkilder:
      Gjenåpning av hovedpunktet skal ikke
      slette underpunkter eller klokkeslett.
    */

    refreshChecklist();
    updateReport();
  }

  /* ==========================================================
     17. UNDERPUNKTER
     ========================================================== */

  function changeSubCheckbox(key, checked) {
    const [id, indexText] = key.split(":");

    const item = ITEM_MAP.get(id);
    const index = Number(indexText);

    if (!item || !item.subs?.[index]) {
      return;
    }

    if (
      checked &&
      id === "k6" &&
      index === 3 &&
      !value("otherContactResource")
    ) {
      alert("Skriv inn hvilken ressurs som er kontaktet.");

      refreshChecklist();
      $("#otherContactResource")?.focus();

      return;
    }

    state.sub[key] = checked;

    if (item.subTimed) {
      const eventKey = subEventKey(id, index);

      removeEventsFor(eventKey);

      if (checked) {
        const title =
          id === "k6" && index === 3
            ? "Kontaktet: " + value("otherContactResource")
            : "Kontaktet: " + item.subs[index];

        addEvent(eventKey, title);
      }
    }

    // Main k6 is derived from the subpoints; no extra shared write or lock.

    refreshChecklist();
    updateReport();
  }

  /* ==========================================================
     18. JA / NEI / UAVKLART
     ========================================================== */

  function answerDescription(key) {
    return $("#" + key + "Description");
  }

  function changeAnswer(key, selected) {
    if (!(key in state.answers) || !["Ja", "Nei"].includes(selected)) return;
    const previous = state.answers[key];
    if (previous === selected) return;
    const eventKey = answerEventKey(key);
    const description = answerDescription(key);
    // Keep the former answer and its notes exactly as recorded.
    const latest = eventsFor(eventKey).at(-1);
    if (latest && previous && (previous==="Ja" || description?.value.trim())) latest.note = description?.value.trim() || "";
    if (key === "atcc") {
      state.checked.k5 = true;
      removeEventsFor(mainEventKey("k5"));
    }
    if (description) description.value = "";
    state.answers[key] = selected;
    addEvent(eventKey, ANSWER_TITLES[key] + ": " + selected);
    refreshChecklist();
    updateReport();
  }

  /* ==========================================================
     19. AVSLUTNING OG AVVIK
     ========================================================== */

  function updateClosureFromText() {
    const reason = value("closureReason");
    const hasReason = Boolean(reason);

    const wasChecked = Boolean(state.checked.d3);

    state.checked.d3 = hasReason;

    const eventKey = mainEventKey("d3");

    if (hasReason) {
      if (!eventsFor(eventKey).length) {
        addEvent(
          eventKey,
          "Aksjonen avsluttet",
          reason
        );
      }

      const event = eventsFor(eventKey)[0];

      if (event) {
        event.note = reason;
      }

    } else {
      if (wasChecked || eventsFor(eventKey).length) {
        removeEventsFor(eventKey);
      }
    }

    refreshChecklist();
    updateReport();
  }

  function updateDeviationFromText() {
    state.checked.d4 = Boolean(
      value("deviationNumber")
    );

    refreshChecklist();
    updateReport();
  }

  /* ==========================================================
     20. SJEKKLISTEHENDELSER
     ========================================================== */

  function setupChecklistEvents() {
    document.addEventListener("keydown", event => {
      const target=event.target;
      if(event.key!=="Enter"||event.repeat||event.isComposing||!target.matches?.('#missingHelicopterForm input[type="checkbox"]'))return;
      event.preventDefault();
      if(!target.disabled&&!target.readOnly)target.click();
    });

    document.addEventListener("change", event => {
      const target = event.target;

      if (!target.closest(".sh-phase")) {
        return;
      }

      if (target.dataset.check) {
        changeMainCheckbox(
          target.dataset.check,
          target.checked
        );

      } else if (target.dataset.sub) {
        changeSubCheckbox(
          target.dataset.sub,
          target.checked
        );
      }
    });

    document.addEventListener("click", event => {
      const button = event.target.closest("button");

      if (
        !button ||
        !button.closest(".sh-phase")
      ) {
        return;
      }

      if (button.dataset.answer) {
        changeAnswer(
          button.dataset.answer,
          button.dataset.value
        );
      }
    });
  }

  /* ==========================================================
     21. OPPDATER SJEKKLISTEN
     ========================================================== */

  function refreshChecklist() {
    PHASES.forEach(phase => {
      phase.items.forEach(item => {
        const row = $(`[data-row="${item.id}"]`);

        if (!row) return;

        const checked = mainChecked(item.id);
        

        const checkbox = $(
          `[data-check="${item.id}"]`,
          row
        );

        if (checkbox) {
          checkbox.checked = checked;
        }

        row.classList.toggle(
          "is-done",
          checked
        );

        /* UNDERPUNKTER */

        $$("[data-sub]", row).forEach(sub => {
          const key = sub.dataset.sub;
          const active = Boolean(state.sub[key]);

          sub.checked = active;

          const time = $(
            `[data-subtime="${key}"]`,
            row
          );

          if (time) {
            const event = eventsFor("s:" + key)[0];

            time.textContent =
              active && event
                ? clock(event.time)
                : "";
          }
        });

        /* HOVEDPUNKT – TID */

        const time = $(
          `[data-time="${item.id}"]`,
          row
        );

        if (time) {
          const events = eventsFor(
            mainEventKey(item.id)
          );

          const latest = events[events.length - 1];

          if (
            item.id === "k5" &&
            state.answers.atcc
          ) {
            const atccEvent = eventsFor(
              answerEventKey("atcc")
            ).at(-1);

            time.textContent = atccEvent
              ? clock(atccEvent.time)
              : "";

          } else {
            time.textContent =
              latest ? clock(latest.time) : "";
          }
        }
      });
    });

    /* SVARKNAPPER */

    $$("[data-answer]").forEach(button => {
      const active =
        state.answers[button.dataset.answer] ===
        button.dataset.value;

      button.classList.toggle("active", active);

      button.setAttribute(
        "aria-pressed",
        String(active)
      );
    });

    /* ATCC */

    const atcc = $("#atccDetail");

    if (atcc) {
      atcc.hidden = state.answers.atcc !== "Ja";
    }

    /* ELT OG MOBILSPORING */

    for (const key of ["elt", "tracking"]) {
      const detail = $("#" + key + "Detail");

      if (detail) {
        detail.hidden = state.answers[key] !== "Ja";
      }
    }
  }

  /* ==========================================================
     22. SKJEMAHENDELSER
     ========================================================== */

  function autoGrowTextarea(textarea) {
    if (!textarea) return;

    textarea.style.height = "auto";

    textarea.style.height =
      Math.max(30, textarea.scrollHeight) + "px";
  }

  function setupFormEvents() {
    const form = $("#missingHelicopterForm");

    if (!form) return;

    form.addEventListener("submit", event => {
      event.preventDefault();
    });

    form.addEventListener("input", event => {
      const target = event.target;

      if (target.id === "registration") {
        registrationChanged();
      }
      if (target.id === "resourceId") updateAircraftContacts();

      if (target.closest("#traineeContainer")) {
        maintainPax();
      }

      if (target.closest("#otherTgContainer")) {
        maintainOtherTg();
      }

      if (["atccDescription", "eltDescription", "trackingDescription"].includes(target.id)) {
        const key = target.id.replace("Description", "");
        const latest = eventsFor(answerEventKey(key)).at(-1);
        if (latest && state.answers[key] && state.answers[key]==="Ja") latest.note = target.value.trim();
      }

      if (
        target.classList.contains("sh-nbko-note")
      ) {
        autoGrowTextarea(target);
      }

      if (target.id === "closureReason") {
        updateClosureFromText();
        return;
      }

      if (target.id === "deviationNumber") {
        updateDeviationFromText();
        return;
      }

      if (
        target.id === "otherContactResource" &&
        state.sub["k6:3"]
      ) {
        const event = eventsFor(
          subEventKey("k6", 3)
        )[0];

        if (event) {
          event.title =
            "Kontaktet: " +
            (
              value("otherContactResource") ||
              "Annen ressurs – ikke angitt"
            );
        }
      }

      updateReport();
    });

    /* NORMALISERING VED FOKUSSKIFTE */

    form.addEventListener("focusout", event => {
      const target = event.target;

      if (isTalkgroupField(target)) {
        normalizeTalkgroupField(target);
      }

      if (target.id === "registration") {
        if (!target.readOnly) {
          target.value = formatRegistration(target.value);
          registrationChanged();
        }
      }

      const isPhoneField =
        [
          "pilotPhone",
          "rescuerPhone",
          "doctorPhone"
        ].includes(target.id) ||
        target.classList.contains("pax-phone");

      if (isPhoneField) {
        target.value = formatPhoneNumber(
          target.value
        );
      }

      if (target.id === "resourceId" && !target.readOnly) {
        target.value = normalizeResource(target.value);
        updateAircraftContacts();
      }

      if (
        target.id === "departureTime" ||
        target.id === "etaTime"
      ) {
        target.value = formatTimeInput(
          target.value
        );
      }

      if (target.closest("#traineeContainer")) {
        maintainPax();
      }

      if (target.closest("#otherTgContainer")) {
        maintainOtherTg();
      }

      updateReport();
    });
  }

  /* ==========================================================
     23. CREW OG PAX I RAPPORT
     ========================================================== */

  function personLine(role, nameId, phoneId) {
    const name = value(nameId);

    const phone = formatPhoneNumber(
      value(phoneId)
    );

    return (
      role + ": " +
      [name, phone]
        .filter(Boolean)
        .join(" - ")
    );
  }

  function paxLines() {
    return $$("#traineeContainer .pax-row")
      .map((row, index) => {
        const name =
          $(".pax-name", row)?.value.trim() || "";

        const phone = formatPhoneNumber(
          $(".pax-phone", row)?.value.trim() || ""
        );

        return (
          "PAX " + (index + 1) + ": " +
          (
            [name, phone]
              .filter(Boolean)
              .join(" - ") ||
            "Ikke registrert"
          )
        );
      });
  }

  /* ==========================================================
     24. RAPPORTGENERATOR
     ========================================================== */

  function generateReport() {
    const police = policeHelicopter();
    const separator = "---------------";
    const contacts = lookupAircraftContacts();
    // Flere verdier i samme felt (LA 1-7, OTK/OTN) på én lesbar rapportlinje.
    const reportContact = id => contacts[id].split("\n").filter(Boolean).join(" / ");
    const lines = [
      "SAVNET HELIKOPTER",
      "TG: " + getTalkgroups().join(" // "),
      separator,
      "SISTE KJENTE POSISJON",
      "UTM: " + value("utmPosition"),
      "Grader og desimalminutter: " + value("dmmPosition"),
      "Stedsnavn og kommune: " + value("placeName"),
      ...((value("utmPosition") || value("dmmPosition") || looksDecimal(value("placeName"))) && !(value("utmPosition") && value("dmmPosition"))
        ? ["MERK: Ufullstendig/ikke konvertert posisjon - kontroller."] : []),
      separator,
      "HELIKOPTER",
      "Ressurs ID: " + normalizeResource(value("resourceId")),
      "Reg. nr: " + formatRegistration(value("registration")),
      "Callsign (HD): " + value("callsign"),
      "DDI 1: " + reportContact("aircraftDdi1"),
      "DDI 2: " + reportContact("aircraftDdi2"),
      "GSM: " + reportContact("aircraftGsm"),
      "Satellitt: " + reportContact("aircraftSat"),
      "Satellitt håndholdt: " + reportContact("aircraftSatHandheld"),
      "POB: " + (state.pob ?? "")
    ];
    const paxCount=$$("#traineeContainer .pax-row").length;
    if(state.pob!==null&&state.pob<3)lines.push("MERK: POB under 3 - faktisk besetning må avklares.");
    else if(state.pob!==null&&paxCount>Math.max(0,state.pob-3))lines.push("MERK: Avvik mellom POB og registrerte PAX.");
    else if(state.pob===null&&paxCount>0)lines.push("MERK: POB ikke valgt - PAX-opplysninger er beholdt.");
    const pax=paxLines();
    lines.push(
      separator,
      "FLIGHT FOLLOWING",
      "Fra: " + value("fromLocation"),
      "Til: " + value("toLocation"),
      "Planlagt flyrute: " + value("plannedRoute"),
      "Avgangstid: " + formatTimeInput(value("departureTime")),
      "ETA landing: " + formatTimeInput(value("etaTime")),
      separator,
      "CREW MANIFEST",
      personLine("Pilot", "pilotName", "pilotPhone"),
      personLine(police ? "PCM" : "HCM", "rescuerName", "rescuerPhone"),
      personLine(police ? "PCM" : "Lege", "doctorName", "doctorPhone"),
      ...(pax.length?pax:["PAX: "]),
      separator,
      "Utløsende kriterium for savnet helikopter:",
      ...[...state.criterion].sort().map(n=>CRITERIA[n])
    );
    if(state.criterion.includes(3))lines.push("Observasjoner: "+value("observations"));
    lines.push(separator,"Kronologisk aksjonslogg:");
    // Global time order, including later changes of SAR answers.
    const events=[...state.events].sort((a,b)=>a.time.getTime()-b.time.getTime()||a.id.localeCompare(b.id));
    for(const event of events){
      if(["i:v1","i:v2","i:h7"].includes(event.key))continue;
      if(event.key.startsWith("answer:")){
        lines.push(clock(event.time)+" - "+event.title+(event.note?". "+event.note:""));
        continue;
      }
      let note=event.note;
      if(event.key===mainEventKey("h3"))note=getNote("h3");
      if(event.key===mainEventKey("d3")){
        if(!state.checked.d3)continue;
        note=value("closureReason")||note;
      }
      if(event.key===mainEventKey("k5")&&state.answers.atcc)continue;
      lines.push(clock(event.time)+" - "+event.title+(note?" - "+note:""));
    }
    // Old untimed checklist confirmations cannot be given invented times.
    const completed={
      k6:"Kontaktet aktuelle kilder som kan ha informasjon",
      h1:"Iverksatt SAR-varsling og satt tiltak i AMIS",
      h2:"Varslet nærmeste LA-ressurser i RW til savnet helikopter"
    };
    for(const [id,title] of Object.entries(completed)){
      if(id==="k6"&&anyContact())continue; // individual timed contacts already listed
      if(eventsFor(mainEventKey(id)).length)continue; // new timestamps already logged
      if(mainChecked(id))lines.push("Ikke tidsfestet: "+title);
    }
    if(state.checked.d4||value("deviationNumber"))lines.push("Avviksnummer: "+(value("deviationNumber")||"Ikke angitt"));
    return lines.join("\n").replace(/[\u2010-\u2015\u2212]/g,"-").replace(/[\u00a0\u202f]/g," ");
  }

  /* ==========================================================
     25. KOPIERINGSSTATUS
     ========================================================== */

  function refreshCopyStatus() {
    const output = $("#reportOutput");
    const status = $("#reportStatus");
    const button = $("#copyButton");
    const label = $("#copyButtonText");

    if (!output || !status || !button || !label) {
      return;
    }

    const isCopied =
      lastCopiedReport !== null &&
      lastCopiedReport === output.value;

    button.classList.toggle(
      "is-copied",
      isCopied
    );

    button.classList.remove("is-error");

    label.textContent = isCopied
      ? "Rapport kopiert"
      : "Kopier tekst";

    status.hidden = !lastCopiedTime;
    if (!lastCopiedTime) {
      status.textContent = "";

    } else if (isCopied) {
      status.textContent =
        "Sist kopiert kl. " +
        clock(lastCopiedTime);

    } else {
      status.textContent =
        "Endret siden siste kopiering kl. " +
        clock(lastCopiedTime);
    }
  }

  /* ==========================================================
     26. OPPDATER RAPPORT
     ========================================================== */

  function updateReport() {
    const output = $("#reportOutput");

    if (!output) return;

    try {
      refreshFilledFields();
      refreshPhaseCompletion();
      const next=generateReport();
      if(output.value!==next){
        const top=output.scrollTop,left=output.scrollLeft;
        const selection=[output.selectionStart,output.selectionEnd];
        output.value=next;
        if(document.activeElement===output&&Number.isInteger(selection[0]))output.setSelectionRange(Math.min(selection[0],next.length),Math.min(selection[1],next.length));
        output.scrollTop=top;output.scrollLeft=left;
      }

      reportValid = true;

      $("#copyButton").disabled = false;
      $("#printButton").disabled = false;

      refreshCopyStatus();

    } catch (error) {
      console.error("Rapportfeil:", error);

      reportValid = false;

      $("#copyButton").disabled = true;
      $("#printButton").disabled = true;

      const status = $("#reportStatus");

      if (status) {
        status.hidden = false;
        status.textContent =
          "Rapportfeil – kontroller skjemaet";
      }
    }
  }

  /* ==========================================================
     27. KOPIER RAPPORT
     ========================================================== */

  async function copyReport() {
    const output = $("#reportOutput");
    const button = $("#copyButton");
    const label = $("#copyButtonText");

    if (!output || !button || !label || !reportValid) {
      return;
    }

    const textToCopy = output.value;

    let copied = false;

    try {
      if (
        navigator.clipboard &&
        window.isSecureContext
      ) {
        await navigator.clipboard.writeText(
          textToCopy
        );

        copied = true;

      } else {
        output.focus();
        output.select();

        copied = document.execCommand("copy");

        output.setSelectionRange(0, 0);
      }

    } catch (error) {
      console.error("Kopiering feilet:", error);
    }

    if (copied) {
      lastCopiedReport = textToCopy;
      lastCopiedTime = new Date();

      if (reportValid) {
        refreshCopyStatus();
      }

    } else {
      button.classList.remove("is-copied");
      button.classList.add("is-error");

      label.textContent = "Kopiering feilet";
    }
  }

  /* ==========================================================
     28. SKRIV UT RAPPORT
     ========================================================== */

  function printReport() {
    if (!reportValid) return;

    const report =
      $("#reportOutput")?.value || "";

    const win = window.open("", "_blank");

    if (!win) {
      alert("Nettleseren blokkerte utskriftsvinduet.");
      return;
    }

    const doc = win.document;

    doc.open();

    doc.write(
      "<!doctype html><html lang='no'><head>" +
      "<meta charset='UTF-8'>" +
      "<title>Savnet helikopter – rapport</title>" +
      "<style>" +
      "body{font-family:Arial,sans-serif;margin:18mm}" +
      "pre{white-space:pre-wrap;overflow-wrap:anywhere;" +
      "font:11px Consolas,monospace;line-height:1.55}" +
      "</style></head><body>" +
      "<h2>Savnet helikopter</h2>" +
      "<pre id='printText'></pre>" +
      "</body></html>"
    );

    doc.close();

    doc.getElementById(
      "printText"
    ).textContent = report;

    win.focus();
    win.print();
  }

  /* ==========================================================
     29. TØM SKJEMA
     ========================================================== */

  function resetAll(skipConfirm = false) {
    if (
      !skipConfirm && !confirm(
        "Vil du tømme hele skjemaet og alle registreringer?"
      )
    ) {
      return;
    }

    $("#missingHelicopterForm")?.reset();
    positionImported();

    state.pob = null;
    state.criterion = [];
    state.checked = {};
    state.sub = {};

    state.answers = {
      atcc: null,
      elt: null,
      tracking: null
    };

    state.events = [];

    lastCopiedReport = null;
    lastCopiedTime = null;

    $("#traineeContainer")?.replaceChildren();
    $("#otherTgContainer")?.replaceChildren();

    maintainPax();
    maintainOtherTg();

    refreshPob();
    refreshCriteria();
    updateCrewRoles();
    refreshChecklist();

    /* Åpne alle sjekklister og underpunkter */

    $$(".sh-phase").forEach(phase => {
      phase.open = true;
    });

    updateReport();

    $$(".sh-nbko-note").forEach(
      autoGrowTextarea
    );

    window.scrollTo({
      top: 0,
      behavior: "auto"
    });
  }

  /* ==========================================================
     30. TILBAKEMELDING
     ========================================================== */

  function sendFeedback() {
    const subject = encodeURIComponent(
      "Tilbakemelding – Savnet helikopter"
    );

    const body = encodeURIComponent(
      "Hei!\n\n" +
      "Jeg har følgende tilbakemelding på skjemaet:\n\n"
    );

    window.location.href =
      "mailto:b32838@ous-hf.no" +
      "?subject=" + subject +
      "&body=" + body;
  }

  /* ==========================================================
     31. KNAPPER
     ========================================================== */

  function setupButtons() {
    $("#copyButton")?.addEventListener(
      "click",
      copyReport
    );

    $("#printButton")?.addEventListener(
      "click",
      printReport
    );

    $("#emailReportButton")?.addEventListener(
      "click",
      sendFeedback
    );
  }

  /* ==========================================================
     32. OPPSTART
     ========================================================== */


  /* WGS84 / UTM – lokal konvertering, ingen nettverkskall. */
  const RAD = Math.PI / 180;
  const FLATTENING = 1 / 298.257223563;
  const ECC = Math.sqrt(FLATTENING * (2 - FLATTENING));
  const N = FLATTENING / (2 - FLATTENING);
  const A = 6378137 / (1 + N) * (1 + N**2/4 + N**4/64 + N**6/256);
  const K = 0.9996;
  const ALPHA = [
    N/2-2*N**2/3+5*N**3/16+41*N**4/180-127*N**5/288+7891*N**6/37800,
    13*N**2/48-3*N**3/5+557*N**4/1440+281*N**5/630-1983433*N**6/1935360,
    61*N**3/240-103*N**4/140+15061*N**5/26880+167603*N**6/181440,
    49561*N**4/161280-179*N**5/168+6601661*N**6/7257600,
    34729*N**5/80640-3418889*N**6/1995840,
    212378941*N**6/319334400
  ];
  const BETA = [
    N/2-2*N**2/3+37*N**3/96-N**4/360-81*N**5/512+96199*N**6/604800,
    N**2/48+N**3/15-437*N**4/1440+46*N**5/105-1118711*N**6/3870720,
    17*N**3/480-37*N**4/840-209*N**5/4480+5569*N**6/90720,
    4397*N**4/161280-11*N**5/504-830251*N**6/7257600,
    4583*N**5/161280-108847*N**6/3991680,
    20648693*N**6/638668800
  ];
  function zoneFor(lat,lon) {
    let zone = Math.min(60, Math.floor((lon+180)/6)+1);
    if(lat>=56&&lat<64&&lon>=3&&lon<12) zone=32;
    if(lat>=72&&lat<84&&lon>=0&&lon<42) zone=lon<9?31:lon<21?33:lon<33?35:37;
    return zone;
  }
  function toUtm(lat,lon,zone=zoneFor(lat,lon)) {
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -80||lat > 84||Math.abs(lon)>180||zone<1||zone>60) throw Error("Posisjonen er utenfor UTM-området.");
    const phi=lat*RAD, lam=(lon-(zone*6-183))*RAD;
    if(Math.abs(lam)>15*RAD) throw Error("UTM-sonen ligger for langt fra posisjonen.");
    const taup=Math.sinh(Math.asinh(Math.tan(phi))-ECC*Math.atanh(ECC*Math.sin(phi)));
    const xi=Math.atan2(taup,Math.cos(lam));
    const eta=Math.asinh(Math.sin(lam)/Math.hypot(taup,Math.cos(lam)));
    let x=xi,y=eta;
    ALPHA.forEach((a,i)=>{const j=2*(i+1);x+=a*Math.sin(j*xi)*Math.cosh(j*eta);y+=a*Math.cos(j*xi)*Math.sinh(j*eta);});
    return {zone,hemi:lat<0?"S":"N",east:500000+K*A*y,north:K*A*x+(lat<0?10000000:0)};
  }
  function fromUtm(zone,hemi,east,north) {
    if(!Number.isInteger(zone)||zone<1||zone>60||east < -1500000 || east > 2500000||north<0||north>10000000) throw Error("Kontroller UTM-sone, øst og nord.");
    const x=(north-(hemi==="S"?10000000:0))/(K*A),y=(east-500000)/(K*A);
    let xi=x,eta=y;
    BETA.forEach((b,i)=>{const j=2*(i+1);xi-=b*Math.sin(j*x)*Math.cosh(j*y);eta-=b*Math.cos(j*x)*Math.sinh(j*y);});
    const taup=Math.sin(xi)/Math.hypot(Math.sinh(eta),Math.cos(xi));
    let phi=Math.atan(taup);
    for(let i=0;i<12;i++)phi=Math.atan(Math.sinh(Math.asinh(taup)+ECC*Math.atanh(ECC*Math.sin(phi))));
    const lat=phi/RAD,lon=(zone*6-183)+Math.atan2(Math.sinh(eta),Math.cos(xi))/RAD;
    if(lat < -80||lat > 84||Math.abs(lon)>180||Math.abs(lon-(zone*6-183))>15||(hemi==="N"&&lat<0)||(hemi==="S"&&lat>0)) throw Error("Kontroller UTM-verdiene og halvkulen.");
    return {lat,lon};
  }
  function parseUtm(text) {
    const t=text.normalize("NFKC").trim().toUpperCase().replace(/Ø/g,"E");
    // Kartverket / Transmed: Ø 5 958 66, N 66 450 92 UTM32N.
    const tagged=t.match(/^E(?:AST)?\s+(-?\d[\d\s]*?(?:\.\d+)?)(?:\s*,\s*|\s+)N(?:ORTH)?\s+(\d[\d\s]*?(?:\.\d+)?)\s+UTM\s*(\d{1,2})\s*([NS])$/);
    let zone,band,east,north;
    if(tagged){
      zone=Number(tagged[3]);band=tagged[4];
      east=Number(tagged[1].replace(/\s/g,""));north=Number(tagged[2].replace(/\s/g,""));
    }else{
      const m=t.replace(/^UTM\s*/,"").replace(/,/g,".").match(/^(\d{1,2})\s*([C-HJ-NP-X])\s+(-?\d{1,7}(?:\.\d+)?)\s+(\d{1,8}(?:\.\d+)?)$/);
      if(!m)throw Error("Kontroller UTM: sone, øst og nord.");
      [,zone,band,east,north]=m;zone=Number(zone);east=Number(east);north=Number(north);
    }
    if(!Number.isFinite(east)||!Number.isFinite(north))throw Error("Ugyldig UTM-koordinat.");
    const hemi=band==="S"?"S":band==="N"?"N":band>="N"?"N":"S";
    const pos=fromUtm(zone,hemi,east,north);
    if(!["N","S"].includes(band)){
      const i="CDEFGHJKLMNPQRSTUVWX".indexOf(band),lo=-80+i*8,hi=band==="X"?84:lo+8;
      if(pos.lat<lo-0.00002||pos.lat>hi+0.00002)throw Error("UTM-beltet stemmer ikke med nordverdien.");
    }
    return {...pos,utm:{zone,hemi,east,north}};
  }
  function parseDmm(text) {
    const t=text.normalize("NFKC").toUpperCase().replace(/Ø/g,"E").replace(/,/g,".").replace(/[°º′’'"]/g," ").replace(/\s+/g," ").trim();
    let m=t.match(/^([NS])\s*(\d{1,2})\s+(\d{1,2}(?:\.\d+)?)\s*([EW])\s*(\d{1,3})\s+(\d{1,2}(?:\.\d+)?)$/);
    if(!m){const q=t.match(/^(\d{1,2})\s+(\d{1,2}(?:\.\d+)?)\s*([NS])\s+(\d{1,3})\s+(\d{1,2}(?:\.\d+)?)\s*([EW])$/);if(q)m=[q[0],q[3],q[1],q[2],q[6],q[4],q[5]];}
    if(!m)throw Error("Kontroller grader, desimalminutter og himmelretning.");
    const [,ns,d1,m1,ew,d2,m2]=m;
    if(+m1>=60||+m2>=60||+d1>90||+d2>180||(+d1===90&&+m1>0)||(+d2===180&&+m2>0))throw Error("Ugyldige grader eller minutter.");
    const lat=(+d1+ +m1/60)*(ns==="S"?-1:1),lon=(+d2+ +m2/60)*(ew==="W"?-1:1);
    return {lat,lon,utm:toUtm(lat,lon)};
  }
  function parseDecimal(text) {
    const t=text.trim();
    const m=t.match(/^([+-]?\d{1,3}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)$/)
      ||t.match(/^([+-]?\d{1,3}[.,]\d+)\s+([+-]?\d{1,3}[.,]\d+)$/);
    if(!m)throw Error("Bruk breddegrad, lengdegrad fra Google Maps.");
    const lat=Number(m[1].replace(",",".")),lon=Number(m[2].replace(",","."));
    return {lat,lon,utm:toUtm(lat,lon)};
  }
  function looksDecimal(text){return /^[\s+\-\d.,]+$/.test(text.trim())&&(/[,.]/.test(text));}
  function fmtUtm(u){
    const group=n=>{
      const s=String(Math.round(Math.abs(n))).padStart(5,"0");
      return (n<0?"-":"")+[s.slice(0,-5),s.slice(-5,-2),s.slice(-2)].filter(Boolean).join(" ");
    };
    return "Ø "+group(u.east)+", N "+group(u.north)+" UTM"+u.zone+u.hemi;
  }
  function fmtDmm({lat,lon}){
    function part(v,pos,neg,width){
      const whole=Math.round(Math.abs(v)*60000);
      return String(Math.floor(whole/60000)).padStart(width,"0")+"° "+(whole%60000/1000).toFixed(3).padStart(6,"0")+"' "+(v<0?neg:pos);
    }
    return part(lat,"N","S",2)+" "+part(lon,"Ø","W",2);
  }
  const COORD_IDS=["utmPosition","dmmPosition"];
  const POSITION_IDS=[...COORD_IDS,"placeName"];
  let positionStamp="",lookupController=null,positionDirty=false,positionSource=null;
  function positionStatus(message){const e=$("#positionStatus");if(e&&e.textContent!==message)e.textContent=message;}
  function positionImported(){lookupController?.abort();lookupController=null;positionStamp=COORD_IDS.map(value).join("|");positionDirty=false;positionSource=null;positionStatus("");}
  function refreshFilledFields(){
    $$("#missingHelicopterForm input:not([type=checkbox]),#missingHelicopterForm textarea").forEach(e=>e.classList.toggle("sar-filled",!!e.value.trim()));
  }
  function positionChanged(){updateReport();document.dispatchEvent(new Event("sar:changed"));}
  function validLookup(stamp,controller,timedOut=false){
    return (!controller.signal.aborted||timedOut)&&lookupController===controller&&positionStamp===stamp&&!positionDirty&&!$("#placeName").readOnly&&!value("placeName");
  }
  // SSR's point results are sorted by category, NOT globally by distance.
  // Fetch every available page in the chosen radius before ranking by distance.
  // Category + distance is a heuristic for readable overview-map names.
  // Do not include streets, individual farms, buildings, small streams,
  // small hills or minor terrain details.
  const REGIONAL_TYPES=new Set(["by","tettsted","bydel","statistisk tettsted","tettsteddel","bygdelag bygd","bygdelag","bygd","administrativ bydel","grend","tettbebyggelse"]);
  const LANDMARK_TYPES=new Set(["innsjø","vann","vatn","gruppe av vann","fjell","topp","fjelltopp","fjellområde","dal","dalføre","fjord","øy","øy i sjø","øygruppe","halvøy","halvøy i sjø","isbre","vidde","skogområde","landskapsområde"]);
  function typeKey(text){return String(text||"").toLowerCase().replace(/[^a-zæøå0-9]+/g,"");}
  const regionalKeys=new Set([...REGIONAL_TYPES].map(typeKey));
  const landmarkKeys=new Set([...LANDMARK_TYPES].map(typeKey));
  function choosePlace(rows){
    const candidates=[];
    for(const item of rows){
      const type=typeKey(item.navneobjekttype);
      const regional=regionalKeys.has(type);
      if(!regional&&!landmarkKeys.has(type))continue;
      if(item.stedstatus&&String(item.stedstatus).toLowerCase()!=="aktiv")continue;
      const names=(item.stedsnavn||[]).filter(n=>n.skrivemåte&&/vedtatt|godkjent/i.test(n.skrivemåtestatus||"")&&!/historisk|privat|avslått/i.test(n.skrivemåtestatus||"")&&!/historisk/i.test(n.navnestatus||""));
      const name=names.find(n=>/hovednavn/i.test(n.navnestatus||""))||names[0];
      if(name&&Number.isFinite(item.meterFraPunkt)&&item.meterFraPunkt>=0){
        // A modest bias towards settlements, NOT an absolute exclusion of nature.
        // Example: nearby hill/lake wins over a village many km away.
        const smallSettlement=["grend","tettbebyggelse"].includes(type);
        const bias=smallSettlement?1000:regional?0:350;
        candidates.push({name:name.skrivemåte,distance:item.meterFraPunkt,score:item.meterFraPunkt+bias,regional});
      }
    }
    candidates.sort((a,b)=>a.score-b.score||a.distance-b.distance||a.name.localeCompare(b.name,"nb-NO"));
    return candidates[0]||null;
  }
  async function lookupMunicipality(pos,signal){
    const params=new URLSearchParams({nord:pos.lat.toFixed(7),ost:pos.lon.toFixed(7),koordsys:"4326"});
    const r=await fetch("https://api.kartverket.no/kommuneinfo/v1/punkt?"+params,{signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
    if(!r.ok)throw Error("Kommuneoppslag feilet ("+r.status+").");
    const data=await r.json();
    if(typeof data.kommunenavn!=="string"||!data.kommunenavn.trim())throw Error("Ingen kommune funnet.");
    return data.kommunenavn.trim();
  }
  function placeText(candidate,municipality){
    const area=municipality?municipality.replace(/\s+kommune$/i,"")+" kommune":"";
    // Position belongs to the municipality of the coordinate, not necessarily
    // the municipality of the nearest named feature.
    if(candidate)return "Nær "+candidate.name+(area?" - posisjon i "+area:" (kommune ikke avklart)");
    return area;
  }
  async function fetchPlaces(pos,radius,signal){
    const params=new URLSearchParams({nord:pos.lat.toFixed(7),ost:pos.lon.toFixed(7),koordsys:"4326",radius:String(radius),treffPerSide:"500",side:"1",
      filtrer:"metadata,navn.navneobjekttype,navn.meterFraPunkt,navn.stedstatus,navn.stedsnavn"});
    async function page(side){
      const q=new URLSearchParams(params);q.set("side",String(side));
      const r=await fetch("https://api.kartverket.no/stedsnavn/v1/punkt?"+q,{signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
      if(!r.ok)throw Error("Stedsnavnoppslag feilet ("+r.status+").");
      const data=await r.json();
      if(!Array.isArray(data.navn))throw Error("Uventet svar fra Kartverket.");
      return data;
    }
    const first=await page(1),rows=[...first.navn];
    // metadata can be an estimate; keep fetching until an actual short page.
    if(rows.length<500)return {rows,truncated:false};
    for(let side=2;side<=10;side++){
      const result=await page(side);
      rows.push(...result.navn);
      if(result.navn.length<500)return {rows,truncated:false};
    }
    return {rows,truncated:true};
  }
  async function lookupPlace(pos,stamp){
    if(value("placeName"))return;
    lookupController?.abort();
    const controller=new AbortController();lookupController=controller;
    let timedOut=false;
    const timeout=setTimeout(()=>{timedOut=true;controller.abort();},15000);
    try{
      positionStatus("Søker etter stedsnavn …");
      // Run the searches independently: even if the name lookup fails, the
      // independently verified municipality can be shown without guessing.
      const namesRequest=(async()=>{
        let result=await fetchPlaces(pos,5000,controller.signal);
        for(const radius of [2000,1000,500]){
          if(!result.truncated)break;
          result=await fetchPlaces(pos,radius,controller.signal);
        }
        return choosePlace(result.rows);
      })();
      const [named,municipal]=await Promise.allSettled([namesRequest,lookupMunicipality(pos,controller.signal)]);
      if(!validLookup(stamp,controller,timedOut))return;
      const candidate=named.status==="fulfilled"?named.value:null;
      const municipality=municipal.status==="fulfilled"?municipal.value:"";
      if(!candidate&&!municipality){
        positionStatus(named.status==="rejected"||municipal.status==="rejected"?"Stedsnavnoppslag feilet. Skriv område.":"Ingen egnet stedsnavn funnet. Skriv område.");
        return;
      }
      $("#placeName").value=placeText(candidate,municipality);
      if(candidate){
        const distance=candidate.distance<1000?candidate.distance+" m":(candidate.distance/1000).toFixed(1).replace(".",",")+" km";
        positionStatus("Kartverket: "+distance+" til navnepunkt. "+(municipality?"Kontroller.":"Kommune ikke avklart."));
      }else positionStatus("Kun kommune funnet. Fyll eventuelt inn kjent stedsnavn.");
      positionChanged();
    }catch(e){
      if(lookupController===controller&&positionStamp===stamp&&!positionDirty&&!value("placeName"))positionStatus("Stedsnavnoppslag feilet. Skriv område.");
    }finally{clearTimeout(timeout);if(lookupController===controller)lookupController=null;}
  }
  function applyPosition(pos){
    lookupController?.abort();
    $("#utmPosition").value=fmtUtm(pos.utm);
    $("#dmmPosition").value=fmtDmm(pos);
    $("#placeName").value="";
    positionDirty=false;positionSource=null;positionStamp=COORD_IDS.map(value).join("|");
    positionStatus("");positionChanged();lookupPlace(pos,positionStamp);
  }
  function parsePosition(id,text){
    if(id==="utmPosition")return parseUtm(text);
    if(id==="dmmPosition")return parseDmm(text);
    return parseDecimal(text);
  }
  function commitPosition(id){
    if(!POSITION_IDS.includes(id)||!positionDirty||id!==positionSource)return;
    const source=$("#"+id);
    if(source.readOnly)return;
    positionDirty=false;positionSource=null;
    const raw=source.value.trim();
    if(!raw){positionImported();positionChanged();return;}
    if(id==="placeName"&&!looksDecimal(raw)){positionStatus("");positionChanged();return;}
    try{applyPosition(parsePosition(id,raw));}
    catch(e){
      if(id==="placeName"){for(const k of COORD_IDS)$("#"+k).value="";}
      positionStatus(e.message);positionChanged();
    }
  }
  function setupPosition(){
    for(const id of POSITION_IDS){
      const source=$("#"+id);
      source.addEventListener("input",()=>{
        lookupController?.abort();lookupController=null;
        positionDirty=true;positionSource=id;
        if(COORD_IDS.includes(id)){
          $("#"+COORD_IDS.find(x=>x!==id)).value="";
          $("#placeName").value="";
          positionStatus("Konverteres ved Enter eller når du går ut.");
        }else if(looksDecimal(source.value)){
          for(const k of COORD_IDS)$("#"+k).value="";
          positionStatus("Konverteres ved Enter eller når du går ut.");
        }else positionStatus("");
        positionChanged();
      });
      source.addEventListener("paste",event=>{
        if(source.readOnly)return;
        const raw=event.clipboardData?.getData("text/plain")?.trim();
        if(!raw||id==="placeName"&&!looksDecimal(raw))return;
        try{
          const pos=parsePosition(id,raw);
          event.preventDefault();applyPosition(pos);
        }catch{
          // Invalid input is left editable and validated when leaving the field.
        }
      });
      source.addEventListener("blur",()=>commitPosition(id));
      source.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();commitPosition(id);source.blur();}});
    }
  }

  // Samarbeidsadapter: kun data som faktisk hører sammen deler revisjon.
  // POB og PAX, posisjon, ATCC og avslutningsgrunn er atomiske grupper.
  const ITEM_TEXT = { k5: "atccDescription", d3: "closureReason",
    d4: "deviationNumber", h3: "note:h3" };
  const TEXT_KEY = { atccDescription: "item:k5", closureReason: "item:d3",
    deviationNumber: "item:d4", otherContactResource: "sub:k6:3",
    eltDescription: "answer:elt", trackingDescription: "answer:tracking" };
  function sharedKey(el) {
    if (!el?.closest?.('#missingHelicopterForm')) return null;
    if (Object.hasOwn(CONTACT_IDS,el.id)) return null;
    if (["utmPosition","dmmPosition","placeName"].includes(el.id)) return 'position';
    if (el.closest('#traineeContainer') || el.matches('[data-pob]')) return 'crew';
    if (el.closest('#otherTgContainer')) return 'talkgroups';
    if (el.matches('[data-criterion]')) return 'criterion';
    if (el.dataset.check) return 'item:'+el.dataset.check;
    if (el.dataset.sub) return 'sub:'+el.dataset.sub;
    if (el.dataset.answer) return el.dataset.answer==='atcc'?'item:k5':'answer:'+el.dataset.answer;
    if (Object.hasOwn(TEXT_KEY,el.id)) return TEXT_KEY[el.id];
    if (el.dataset.note==='h3') return 'item:h3';
    if (el.matches('input:not([type=checkbox]),textarea')) return el.id ? 'field:'+el.id : null;
    return null;
  }
  function eventGroup(key) {
    if(key==='answer:atcc')return 'item:k5';
    if(key.startsWith('i:'))return 'item:'+key.slice(2);
    if(key.startsWith('s:'))return 'sub:'+key.slice(2);
    return key;
  }
  function groupEvents(key) {
    return state.events.filter(e=>eventGroup(e.key)===key);
  }
  function itemText(id) {
    const field=ITEM_TEXT[id];
    return field==='note:h3'?getNote('h3'):field?value(field):'';
  }
  function exportShared() {
    const pax=$$('.pax-row').map(r=>[$('.pax-name',r).value,$('.pax-phone',r).value]);
    const expected=Math.max(0,(state.pob??3)-3);
    // Omit surplus empty rows even while one is focused; these are only local UI.
    for(let i=pax.length-1;i>=0&&pax.length>expected;i--)if(pax[i].every(v=>!v.trim()))pax.splice(i,1);
    const result = {crew:{pob:state.pob,pax},
      criterion:[...state.criterion].sort(),position:{utmPosition:value("utmPosition"),dmmPosition:value("dmmPosition"),placeName:value("placeName")},
      talkgroups:$$('.other-tg-input').map(e=>e.value).filter(v=>v.trim())};
    for(const [id,item] of ITEM_MAP){
      const key='item:'+id;
      result[key]={checked:!!state.checked[id],answer:id==='k5'?state.answers.atcc:null,text:itemText(id),events:groupEvents(key)};
      for(let n=0;n<(item.subs?.length||0);n++){
        const sub=id+':'+n,k='sub:'+sub;
        result[k]={checked:!!state.sub[sub],text:sub==='k6:3'?value('otherContactResource'):'',events:groupEvents(k)};
      }
    }
    for(const name of ['elt','tracking']){
      const key='answer:'+name;
      result[key]={answer:state.answers[name],text:value(name+'Description'),events:groupEvents(key)};
    }
    $$('#missingHelicopterForm input,#missingHelicopterForm textarea').forEach(e=>{const k=sharedKey(e);if(k?.startsWith('field:'))result[k]=e.value;});
    return JSON.parse(JSON.stringify(result));
  }
  function importShared(data) {
    function put(id,v){const el=document.getElementById(id);if(el&&el.value!==v)el.value=v;}
    function putEvents(key,events){
      state.events=state.events.filter(e=>eventGroup(e.key)!==key);
      state.events.push(...events.map(e=>({...e,time:new Date(e.time)})));
    }
    for(const [k,v] of Object.entries(data)) {
      if(k.startsWith('field:'))put(k.slice(6),v);
      if(k.startsWith('item:')){
        const id=k.slice(5);state.checked[id]=v.checked;
        if(id==='k5')state.answers.atcc=v.answer;
        if(ITEM_TEXT[id]==='note:h3'){const el=$('[data-note="h3"]');if(el&&el.value!==v.text)el.value=v.text;}
        else if(ITEM_TEXT[id])put(ITEM_TEXT[id],v.text);
        putEvents(k,v.events);
      }
      if(k.startsWith('sub:')){
        const id=k.slice(4);state.sub[id]=v.checked;
        if(id==='k6:3')put('otherContactResource',v.text);
        putEvents(k,v.events);
      }
      if(k.startsWith('answer:')){
        const id=k.slice(7);state.answers[id]=v.answer;put(id+'Description',v.text);putEvents(k,v.events);
      }
    }
    if(data.position){for(const id of ["utmPosition","dmmPosition","placeName"])put(id,data.position[id]);positionImported();}
    if('criterion' in data)state.criterion=data.criterion;
    if(data.crew){
      state.pob=data.crew.pob;
      const c=$('#traineeContainer'),rows=$$('.pax-row',c);
      // Preserve existing elements and focus wherever possible.
      for(let i=0;i<data.crew.pax.length;i++){
        const row=rows[i]||createPaxRow(),[name,phone]=data.crew.pax[i];
        if(!rows[i])c.append(row);
        if($('.pax-name',row).value!==name)$('.pax-name',row).value=name;
        if($('.pax-phone',row).value!==phone)$('.pax-phone',row).value=phone;
      }
      rows.slice(data.crew.pax.length).forEach(r=>r.remove());
      maintainPax();refreshPob();
    }
    if('talkgroups' in data){
      const c=$('#otherTgContainer'),inputs=$$('.other-tg-input',c);
      data.talkgroups.forEach((v,i)=>{const e=inputs[i]||createOtherTgField();if(!inputs[i])c.append(e);if(e.value!==v)e.value=v;});
      inputs.slice(data.talkgroups.length).forEach(e=>e.remove());
      maintainOtherTg();
    }
    if('criterion' in data)refreshCriteria();
    if('field:registration' in data)updateCrewRoles();
    else if('field:resourceId' in data)updateAircraftContacts();
    refreshChecklist();if('item:h3' in data)$$('.sh-nbko-note').forEach(autoGrowTextarea);updateReport();
  }
  function sharedLabel(key){
    if(key.startsWith('item:'))return ITEM_MAP.get(key.slice(5))?.title||key;
    if(key.startsWith('sub:')){const [,id,n]=key.split(':');return ITEM_MAP.get(id)?.subs?.[Number(n)]||key;}
    if(key.startsWith('answer:'))return ANSWER_TITLES[key.slice(7)]||key;
    if(key==='crew')return 'POB / PAX';
    if(key==='position')return 'Posisjon';
    if(key==='criterion')return 'Utløsende kriterium';
    if(key==='talkgroups')return 'Andre talegrupper';
    const id=key.slice(6),el=document.getElementById(id);
    return el?.getAttribute('aria-label')||document.querySelector('label[for="'+id+'"]')?.textContent.trim()||id;
  }
  window.OpsixSAR = {exportShared,importShared,sharedKey,sharedLabel,
    reset:()=>resetAll(true),commitPosition:()=>commitPosition(document.activeElement?.id)};

  function initialize() {
    if (
      !$("#missingHelicopterForm") ||
      !$("#reportOutput")
    ) {
      console.error(
        "Savnet helikopter: Fant ikke skjema eller rapport."
      );

      return;
    }

    try {
      setupSettings();

      initializeTgRegister();
      buildChecklist();

      maintainPax();
      maintainOtherTg();

      setupPob();
      setupCriteria();
      setupFormEvents();
      setupPosition();
      setupChecklistEvents();
      setupButtons();

      updateCrewRoles();
      refreshChecklist();
      updateReport();

      console.info(
        "OPSIX – Savnet helikopter 4.1.10-beta initialisert."
      );

    } catch (error) {
      console.error(
        "Savnet helikopter – oppstartsfeil:",
        error
      );

      reportValid = false;

      const copyButton = $("#copyButton");
      const printButton = $("#printButton");

      if (copyButton) copyButton.disabled = true;
      if (printButton) printButton.disabled = true;

      const status = $("#reportStatus");

      if (status) {
        status.hidden = false;
        status.textContent =
          "Feil ved oppstart – kontroller konsollen";
      }
    }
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