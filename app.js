(() => {
  const STATIONS = window.OSPE_STATIONS || [];
  const LEAGUES = window.OSPE_LEAGUES || [];
  const STORAGE_KEY = "zoo1121_ospe_game_v1";
  const IMG_ROOT = window.location.origin + "/zoology-practical-study/images/";

  const state = {
    xp: 0,
    streak: 0,
    bestStreak: 0,
    completed: {},
    muted: false,
    mode: "practice", // "practice" | "circuit"
    pracFilter: "all",
    deck: [],
    deckIdx: 0,
    qIdx: 0,
    qResults: [],
    imgIdx: 0,
    answered: false,
    circuitTimeLeft: 120,
    timerId: null
  };

  // Load saved progress
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved) {
      state.xp = Number(saved.xp) || 0;
      state.streak = Number(saved.streak) || 0;
      state.bestStreak = Number(saved.bestStreak) || 0;
      state.completed = saved.completed || {};
      state.muted = Boolean(saved.muted);
    }
  } catch (_) {}

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        xp: state.xp,
        streak: state.streak,
        bestStreak: state.bestStreak,
        completed: state.completed,
        muted: state.muted
      }));
    } catch (_) {}
  }

  // Web Audio API Sound Engine (zero external files)
  let audioCtx = null;
  function getCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function playTone(freq, startOffset, duration, type = "triangle", vol = 0.16) {
    if (state.muted) return;
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playCorrectSfx() {
    playTone(587.33, 0, 0.11, "triangle", 0.15);
    playTone(880.0, 0.08, 0.18, "triangle", 0.16);
  }

  function playWrongSfx() {
    playTone(220, 0, 0.16, "sawtooth", 0.09);
    playTone(174.6, 0.11, 0.22, "sawtooth", 0.09);
  }

  function playVictorySfx() {
    // Crisp triumphant OSPE station-complete fanfare
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => playTone(n, i * 0.085, 0.28, "triangle", 0.18));
    playTone(1046.5, 0.34, 0.45, "sine", 0.14);
  }

  function playLeagueUpSfx() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    seq.forEach((n, i) => playTone(n, i * 0.09, 0.36, "triangle", 0.2));
    playTone(523.25, 0.45, 0.65, "sine", 0.15);
    playTone(1046.5, 0.45, 0.65, "sine", 0.15);
  }

  function playOspeBell() {
    playTone(1174.66, 0, 0.55, "sine", 0.18);
    playTone(2349.32, 0.01, 0.35, "sine", 0.08);
  }

  // Screen Shake
  function triggerShake() {
    const shell = document.getElementById("appShell");
    shell.classList.remove("shake");
    void shell.offsetWidth;
    shell.classList.add("shake");
    setTimeout(() => shell.classList.remove("shake"), 560);
  }

  // Confetti burst
  function launchConfetti(count = 55) {
    const canvas = document.getElementById("confettiCanvas");
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#2D5016", "#9DB86E", "#D4AF37", "#74A83B", "#F7DC79", "#FAFDF6"];
    const pieces = Array.from({ length: count }, () => ({
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.22,
      vx: (Math.random() - 0.5) * 11,
      vy: -Math.random() * 9 - 3,
      size: 6 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.25
    }));
    let frame = 0;
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.32;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      });
      frame++;
      if (frame < 75) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(tick);
  }

  function showFloatingXp(text) {
    const el = document.createElement("div");
    el.className = "xp-float";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1350);
  }

  // League Helpers
  function getLeagueIndex(xp) {
    let idx = 0;
    for (let i = 0; i < LEAGUES.length; i++) {
      if (xp >= LEAGUES[i].minXp) idx = i;
    }
    return idx;
  }

  function renderBadgeHtml(league) {
    const fallback = encodeURIComponent(league.svg);
    return `<img src="${league.customImg}" alt="${league.name}" onerror="this.onerror=null;this.src='data:image/svg+xml;utf8,${fallback}';" />`;
  }

  function updateHud(animatePulse = false) {
    const idx = getLeagueIndex(state.xp);
    const cur = LEAGUES[idx];
    const next = LEAGUES[idx + 1] || null;

    document.getElementById("curLeagueIcon").innerHTML = renderBadgeHtml(cur);
    document.getElementById("curLeagueName").textContent = cur.name;
    document.getElementById("curLeagueXp").textContent = `${state.xp} XP`;
    document.getElementById("streakText").textContent = `🔥 ${state.streak}`;

    const fill = document.getElementById("chubbyFill");
    const label = document.getElementById("chubbyLabel");
    const nextWrap = document.getElementById("nextLeagueBadge");

    if (next) {
      const span = next.minXp - cur.minXp;
      const gained = Math.max(0, state.xp - cur.minXp);
      const pct = Math.min(100, Math.round((gained / span) * 100));
      fill.style.width = `${pct}%`;
      label.textContent = `${gained} / ${span} XP to ${next.name}`;
      nextWrap.innerHTML = `${renderBadgeHtml(next)}<span class="next-tag">NEXT</span>`;
      nextWrap.title = `Next League: ${next.name} (${next.minXp} XP)`;
    } else {
      fill.style.width = "100%";
      label.textContent = `MAX LEAGUE • ${state.xp} XP`;
      nextWrap.innerHTML = `${renderBadgeHtml(cur)}<span class="next-tag">MAX</span>`;
      nextWrap.title = "Apex Zoologist Reached!";
    }

    if (animatePulse) {
      fill.classList.add("pulse");
      setTimeout(() => fill.classList.remove("pulse"), 500);
    }

    const muteBtn = document.getElementById("muteBtn");
    muteBtn.textContent = state.muted ? "🔇" : "🔊";
    muteBtn.classList.toggle("active", !state.muted);
  }

  function showLeagueModal(league, nextLeague) {
    document.getElementById("leagueModalArt").innerHTML = renderBadgeHtml(league);
    document.getElementById("leagueModalTitle").textContent = `${league.name} League!`;
    document.getElementById("leagueModalSub").textContent = nextLeague
      ? `${league.subtitle} unlocked! Your XP bar now tracks toward ${nextLeague.name} (${nextLeague.minXp} XP).`
      : `${league.subtitle} — You reached the highest ZOO1121 league!`;
    document.getElementById("leagueModalBackdrop").classList.remove("hidden");
    playLeagueUpSfx();
    launchConfetti(90);
  }

  function openLadderModal() {
    const curIdx = getLeagueIndex(state.xp);
    const list = document.getElementById("ladderList");
    list.innerHTML = LEAGUES.map((lg, i) => {
      const cls = i === curIdx ? "current" : (i < curIdx ? "unlocked" : "locked");
      const status = i === curIdx ? "CURRENT" : (i < curIdx ? "UNLOCKED" : `${lg.minXp} XP`);
      return `
        <div class="ladder-row ${cls}">
          <div class="ladder-icon">${renderBadgeHtml(lg)}</div>
          <div style="flex:1">
            <div style="font-weight:700;color:var(--forest-dark);font-size:1rem">${lg.name}</div>
            <div style="font-size:0.82rem;color:var(--muted)">${lg.subtitle}</div>
          </div>
          <div style="font-size:0.78rem;font-weight:800;color:var(--forest)">${status}</div>
        </div>
      `;
    }).join("");
    document.getElementById("ladderModalBackdrop").classList.remove("hidden");
  }

  // Deck & Filter Setup
  function populateFilter() {
    const sel = document.getElementById("pracFilter");
    const seen = new Map();
    STATIONS.forEach(s => {
      if (!seen.has(s.pracId)) seen.set(s.pracId, `${s.pracCode} — ${s.pracTitle}`);
    });
    const opts = [
      `<option value="all">All Practicals (${STATIONS.length} OSPE Stations)</option>`,
      `<option value="unmastered">Uncompleted Stations Only</option>`,
      `<option value="concept">Concept & Procedure Stations Only</option>`
    ];
    for (const [id, label] of seen.entries()) {
      const cnt = STATIONS.filter(s => s.pracId === id).length;
      opts.push(`<option value="${id}">${label} (${cnt})</option>`);
    }
    sel.innerHTML = opts.join("");
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildDeck() {
    stopTimer();
    let pool = STATIONS.slice();
    if (state.pracFilter === "unmastered") {
      pool = pool.filter(s => !state.completed[s.id]);
      if (!pool.length) pool = STATIONS.slice();
    } else if (state.pracFilter === "concept") {
      pool = pool.filter(s => s.type === "concept");
    } else if (state.pracFilter !== "all") {
      pool = pool.filter(s => s.pracId === state.pracFilter);
    }

    if (state.mode === "circuit") {
      state.deck = shuffle(pool).slice(0, Math.min(10, pool.length));
    } else {
      // Put uncompleted first, then shuffled
      const todo = shuffle(pool.filter(s => !state.completed[s.id]));
      const done = shuffle(pool.filter(s => state.completed[s.id]));
      state.deck = [...todo, ...done];
    }
    state.deckIdx = 0;
    loadStation();
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    document.getElementById("timerBadge").classList.add("hidden");
  }

  function startCircuitTimer() {
    stopTimer();
    if (state.mode !== "circuit") return;
    state.circuitTimeLeft = 120;
    const badge = document.getElementById("timerBadge");
    badge.classList.remove("hidden", "urgent");
    const renderT = () => {
      const m = Math.floor(state.circuitTimeLeft / 60);
      const s = state.circuitTimeLeft % 60;
      badge.textContent = `⏱ ${m}:${String(s).padStart(2, "0")}`;
      badge.classList.toggle("urgent", state.circuitTimeLeft <= 20);
    };
    renderT();
    state.timerId = setInterval(() => {
      state.circuitTimeLeft--;
      renderT();
      if (state.circuitTimeLeft <= 0) {
        stopTimer();
        playOspeBell();
        finishStation(true);
      }
    }, 1000);
  }

  function loadStation() {
    if (!state.deck.length) return;
    if (state.deckIdx >= state.deck.length) state.deckIdx = 0;
    state.qIdx = 0;
    state.qResults = [];
    state.imgIdx = 0;
    state.answered = false;
    if (state.mode === "circuit") {
      playOspeBell();
      startCircuitTimer();
    } else {
      stopTimer();
    }
    renderStation();
  }

  function renderStation() {
    const st = state.deck[state.deckIdx];
    const q = st.questions[state.qIdx];
    const card = document.getElementById("stationCard");

    const modeTag = state.mode === "circuit"
      ? `OSPE Bell ${state.deckIdx + 1}/${state.deck.length}`
      : `Station ${state.deckIdx + 1}/${state.deck.length}`;
    const doneMark = state.completed[st.id] ? " ✓" : "";

    const dotsHtml = st.questions.map((_, i) => {
      let cls = "q-dot";
      if (i < state.qResults.length) cls += state.qResults[i] ? " ok" : " bad";
      else if (i === state.qIdx) cls += " current";
      return `<span class="${cls}"></span>`;
    }).join("");

    let visualHtml = "";
    if (st.images && st.images.length) {
      const curSrc = IMG_ROOT + st.images[state.imgIdx];
      const thumbs = st.images.length > 1
        ? `<div class="thumb-row">${st.images.map((im, idx) =>
            `<button type="button" class="thumb-btn ${idx === state.imgIdx ? "active" : ""}" data-thumb="${idx}"><img src="${IMG_ROOT + im}" alt="View ${idx + 1}" loading="lazy" /></button>`
          ).join("")}</div>`
        : "";
      visualHtml = `
        <div class="stage-wrap" id="stageWrap" data-src="${curSrc}">
          <img src="${curSrc}" alt="OSPE Specimen" />
          <span class="zoom-hint">Tap to Zoom</span>
        </div>
        ${thumbs}
      `;
    } else {
      visualHtml = `
        <div class="concept-banner">
          <p class="concept-banner-title">${st.title}</p>
          <p class="concept-banner-sub">${st.pracCode} • ${st.subtitle}</p>
        </div>
      `;
    }

    const letters = ["A", "B", "C", "D"];
    const optsHtml = q.options.map((opt, idx) => `
      <button type="button" class="mcq-btn" data-opt="${idx}">
        <span class="mcq-letter">${letters[idx]}</span>
        <span>${opt}</span>
      </button>
    `).join("");

    card.innerHTML = `
      <div class="station-meta">
        <span class="station-pill">${st.pracCode} • ${modeTag}${doneMark}</span>
        <div class="q-step-dots" title="Sub-question ${state.qIdx + 1} of ${st.questions.length}">${dotsHtml}</div>
      </div>
      ${visualHtml}
      <div class="question-text">Q${state.qIdx + 1}. ${q.q}</div>
      <div class="mcq-list" id="mcqList">${optsHtml}</div>
      <div id="explainSlot"></div>
      <div class="action-row">
        <button type="button" class="secondary-btn" id="skipBtn">Skip</button>
        <button type="button" class="primary-btn hidden" id="nextBtn"></button>
      </div>
    `;

    // Bind thumbnail clicks
    card.querySelectorAll("[data-thumb]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.imgIdx = Number(btn.dataset.thumb);
        renderStation();
      });
    });

    // Bind zoom
    const stageWrap = document.getElementById("stageWrap");
    if (stageWrap) {
      stageWrap.addEventListener("click", () => {
        document.getElementById("lbImg").src = stageWrap.dataset.src;
        document.getElementById("lightbox").classList.remove("hidden");
      });
    }

    // Bind MCQ clicks
    card.querySelectorAll(".mcq-btn").forEach(btn => {
      btn.addEventListener("click", () => handleAnswer(Number(btn.dataset.opt)));
    });

    document.getElementById("skipBtn").addEventListener("click", () => {
      state.deckIdx = (state.deckIdx + 1) % state.deck.length;
      loadStation();
    });
  }

  function handleAnswer(chosenIdx) {
    if (state.answered) return;
    state.answered = true;

    const st = state.deck[state.deckIdx];
    const q = st.questions[state.qIdx];
    const isCorrect = chosenIdx === q.answer;
    state.qResults.push(isCorrect);

    const buttons = document.querySelectorAll("#mcqList .mcq-btn");
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (i === q.answer) b.classList.add("correct");
      else if (i === chosenIdx && !isCorrect) b.classList.add("wrong");
    });

    if (isCorrect) {
      state.streak++;
      if (state.streak > state.bestStreak) state.bestStreak = state.streak;
      playCorrectSfx();
    } else {
      state.streak = 0;
      playWrongSfx();
    }
    saveProgress();
    updateHud(false);

    const explainSlot = document.getElementById("explainSlot");
    if (q.explain) {
      explainSlot.innerHTML = `<div class="explain-box">${isCorrect ? "✓ Correct! " : "✗ Answer: "}${q.explain}</div>`;
    }

    const nextBtn = document.getElementById("nextBtn");
    const isLastQ = state.qIdx >= st.questions.length - 1;
    nextBtn.textContent = isLastQ ? "Complete OSPE Station →" : "Next Sub-Question →";
    nextBtn.classList.remove("hidden");
    nextBtn.onclick = () => {
      if (isLastQ) {
        finishStation(false);
      } else {
        state.qIdx++;
        state.answered = false;
        renderStation();
      }
    };
  }

  function finishStation(timedOut) {
    stopTimer();
    const st = state.deck[state.deckIdx];
    const correctCount = state.qResults.filter(Boolean).length;
    const totalQ = st.questions.length;
    const perfect = correctCount === totalQ && totalQ > 0;

    // Calculate XP
    let earnedXp = correctCount * 15;
    if (perfect) earnedXp += 20;
    if (state.mode === "circuit" && !timedOut) earnedXp += 15;
    if (state.streak >= 5) earnedXp = Math.round(earnedXp * 1.25);
    if (earnedXp === 0) earnedXp = 5; // effort XP for finishing station

    const prevLeagueIdx = getLeagueIndex(state.xp);
    state.xp += earnedXp;
    state.completed[st.id] = Math.max(state.completed[st.id] || 0, Math.round((correctCount / totalQ) * 100));
    const newLeagueIdx = getLeagueIndex(state.xp);

    saveProgress();

    // Juice: Chubby Bar Fill + Screen Shake + Victory Sound!
    updateHud(true);
    triggerShake();
    showFloatingXp(`+${earnedXp} XP${perfect ? " PERFECT!" : ""}`);

    if (newLeagueIdx > prevLeagueIdx) {
      showLeagueModal(LEAGUES[newLeagueIdx], LEAGUES[newLeagueIdx + 1] || null);
    } else {
      playVictorySfx();
      if (perfect) launchConfetti(40);
    }

    // Move to next station
    state.deckIdx++;
    if (state.deckIdx >= state.deck.length) {
      state.deckIdx = 0;
    }
    loadStation();
  }

  // Event wiring
  document.getElementById("pracFilter").addEventListener("change", (e) => {
    state.pracFilter = e.target.value;
    buildDeck();
  });

  document.getElementById("modePracticeBtn").addEventListener("click", () => {
    state.mode = "practice";
    document.getElementById("modePracticeBtn").classList.add("active");
    document.getElementById("modeCircuitBtn").classList.remove("active");
    buildDeck();
  });

  document.getElementById("modeCircuitBtn").addEventListener("click", () => {
    state.mode = "circuit";
    document.getElementById("modeCircuitBtn").classList.add("active");
    document.getElementById("modePracticeBtn").classList.remove("active");
    buildDeck();
  });

  document.getElementById("muteBtn").addEventListener("click", () => {
    state.muted = !state.muted;
    saveProgress();
    updateHud(false);
  });

  document.getElementById("leagueChipBtn").addEventListener("click", openLadderModal);
  document.getElementById("nextLeagueBadge").addEventListener("click", openLadderModal);

  document.getElementById("closeLeagueModalBtn").addEventListener("click", () => {
    document.getElementById("leagueModalBackdrop").classList.add("hidden");
  });

  document.getElementById("closeLadderBtn").addEventListener("click", () => {
    document.getElementById("ladderModalBackdrop").classList.add("hidden");
  });

  document.getElementById("resetProgressBtn").addEventListener("click", () => {
    if (confirm("Reset all XP, leagues, and completed OSPE stations?")) {
      state.xp = 0;
      state.streak = 0;
      state.bestStreak = 0;
      state.completed = {};
      saveProgress();
      updateHud(false);
      document.getElementById("ladderModalBackdrop").classList.add("hidden");
      buildDeck();
    }
  });

  document.getElementById("lbCloseBtn").addEventListener("click", () => {
    document.getElementById("lightbox").classList.add("hidden");
  });

  populateFilter();
  updateHud(false);
  buildDeck();
})();
