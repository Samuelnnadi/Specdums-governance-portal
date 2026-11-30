(function () {
  const { SHEET_ID, ADMIN_PIN, STORAGE_KEY, BACKDROP_IMAGES, TABS } = window.PORTAL_CONFIG;
  const DEFAULT_STATE = window.DEFAULT_PORTAL_STATE;
  const { parseNum, syncAll } = window.SheetSyncService;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        membersLedger: Array.isArray(parsed.membersLedger) && parsed.membersLedger.length ? parsed.membersLedger : DEFAULT_STATE.membersLedger,
        monthly2026: Array.isArray(parsed.monthly2026) && parsed.monthly2026.length ? parsed.monthly2026 : DEFAULT_STATE.monthly2026,
        bankSummary: Array.isArray(parsed.bankSummary) && parsed.bankSummary.length ? parsed.bankSummary : DEFAULT_STATE.bankSummary,
        forecastParams: Array.isArray(parsed.forecastParams) && parsed.forecastParams.length ? parsed.forecastParams : DEFAULT_STATE.forecastParams,
        meetingMinutes: Array.isArray(parsed.meetingMinutes) ? parsed.meetingMinutes : DEFAULT_STATE.meetingMinutes,
        resolutionsRegister: Array.isArray(parsed.resolutionsRegister) ? parsed.resolutionsRegister : DEFAULT_STATE.resolutionsRegister,
        receiptsAndTokens: Array.isArray(parsed.receiptsAndTokens) ? parsed.receiptsAndTokens : DEFAULT_STATE.receiptsAndTokens,
        projects: Array.isArray(parsed.projects) ? parsed.projects : DEFAULT_STATE.projects
      };
    } catch (err) {
      return structuredClone(DEFAULT_STATE);
    }
  }

  let state = loadState();
  let charts = {};

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Ignore storage quota errors
    }
  }

  function showToast(message, isError = false) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.className = `fixed bottom-5 right-5 z-50 max-w-md rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-md transition ${
      isError
        ? "border-rose-400/50 bg-rose-950/90 text-rose-100"
        : "border-sky-400/40 bg-slate-900/95 text-slate-100"
    }`;
    el.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add("hidden"), 3600);
  }

  function formatGBP(val) {
    const num = Number(val);
    if (Number.isNaN(num)) return String(val ?? "£0.00");
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function destroyCharts() {
    Object.values(charts).forEach((ch) => {
      if (ch && typeof ch.destroy === "function") ch.destroy();
    });
    charts = {};
  }

  function initBackgroundSlideshow() {
    const container = document.getElementById("bgSlideshow");
    container.innerHTML = BACKDROP_IMAGES.map(
      (item, idx) => `<div class="bg-slide ${idx === state.backdropIndex ? "active" : ""}" style="background-image:url('${item.url}')"></div>`
    ).join("");
    applyScrim();
  }

  function setBackdropIndex(idx) {
    state.backdropIndex = (idx + BACKDROP_IMAGES.length) % BACKDROP_IMAGES.length;
    const slides = document.querySelectorAll("#bgSlideshow .bg-slide");
    slides.forEach((slide, i) => {
      slide.classList.toggle("active", i === state.backdropIndex);
    });
    saveState();
  }

  function applyScrim() {
    const pct = Number(state.scrimPercent ?? 34);
    document.documentElement.style.setProperty("--bg-scrim-opacity", (pct / 100).toFixed(2));
    const slider = document.getElementById("scrimRange");
    const label = document.getElementById("scrimValueLabel");
    if (slider) slider.value = pct;
    if (label) label.textContent = `${pct}%`;
  }

  function renderCarousel() {
    const tab = TABS[state.carouselIndex % TABS.length];
    document.getElementById("carouselImg").src = tab.image;
    document.getElementById("carouselImg").alt = tab.label;
    document.getElementById("carouselSheetTag").textContent = tab.sheetName;
    document.getElementById("carouselCounter").textContent = `${state.carouselIndex + 1} / ${TABS.length}`;
    document.getElementById("carouselTitle").textContent = tab.label;
    document.getElementById("carouselDesc").textContent = tab.description;

    const openBtn = document.getElementById("carouselOpenBtn");
    openBtn.onclick = () => selectTab(tab.id);

    const dots = document.getElementById("carouselDots");
    dots.innerHTML = TABS.map(
      (t, i) => `<button type="button" data-cidx="${i}" aria-label="Show ${t.label}" class="h-2.5 rounded-full transition-all ${
        i === state.carouselIndex ? "w-6 bg-sky-400" : "w-2.5 bg-slate-600 hover:bg-slate-400"
      }"></button>`
    ).join("");

    dots.querySelectorAll("button[data-cidx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.carouselIndex = Number(btn.dataset.cidx);
        renderCarousel();
        saveState();
      });
    });
  }

  function renderTabNav() {
    const nav = document.getElementById("tabNav");
    nav.innerHTML = TABS.map((tab) => {
      const active = state.activeTab === tab.id;
      return `<button type="button" data-tab="${tab.id}" class="shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
        active
          ? "bg-sky-500 text-slate-950 shadow-md shadow-sky-500/25"
          : "bg-slate-800/75 text-slate-300 border border-slate-700/70 hover:border-sky-400/40 hover:text-white"
      }">${escapeHtml(tab.label)}</button>`;
    }).join("");

    nav.querySelectorAll("button[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => selectTab(btn.dataset.tab));
    });
  }

  function selectTab(tabId) {
    state.activeTab = tabId;
    const idx = TABS.findIndex((t) => t.id === tabId);
    if (idx >= 0) state.carouselIndex = idx;
    saveState();
    renderAll();
  }

  function renderKpis() {
    const members = state.membersLedger;
    const totalContributed = members.reduce((acc, m) => acc + parseNum(m.Grand_Total_Paid), 0);
    const totalDuesPaid = members.reduce((acc, m) => acc + parseNum(m.Total_Dues_Paid), 0);
    const totalOwing2026 = members.reduce((acc, m) => acc + parseNum(m.Total_Arrears_2026), 0);
    const cashRow = state.bankSummary.find((r) => String(r.Description).toLowerCase().includes("current cash balance"));
    const cashBalance = cashRow
      ? parseNum(cashRow.Net_Balance)
      : (state.bankSummary[state.bankSummary.length - 1]?.Net_Balance ?? 5075.13);

    const cards = [
      {
        label: "Total Members Contributed",
        value: formatGBP(totalContributed),
        sub: `${members.length} recorded members (Cap + Levy + Dues)`,
        accent: "text-emerald-300"
      },
      {
        label: "Total Monthly Dues Paid",
        value: formatGBP(totalDuesPaid),
        sub: "Cumulative 2024–2026 monthly dues",
        accent: "text-sky-300"
      },
      {
        label: "Total 2026 Amount Owing",
        value: formatGBP(totalOwing2026),
        sub: "Combined 2026 capital & dues arrears",
        accent: "text-amber-300"
      },
      {
        label: "Bank Cash Balance",
        value: formatGBP(cashBalance),
        sub: `Updated: ${state.lastSyncedAt}`,
        accent: "text-indigo-300"
      }
    ];

    document.getElementById("kpiStrip").innerHTML = cards
      .map(
        (c) => `<div class="glass-card rounded-2xl p-4 shadow-lg">
          <p class="text-xs font-semibold uppercase tracking-wider text-slate-400">${escapeHtml(c.label)}</p>
          <p class="mt-1.5 text-2xl font-extrabold ${c.accent}">${escapeHtml(c.value)}</p>
          <p class="mt-1 text-xs text-slate-300">${escapeHtml(c.sub)}</p>
        </div>`
      )
      .join("");
  }

  function renderMemberAnalysisSection(containerId, chartPrefix) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const members = state.membersLedger;
    const selected = members.find((m) => Number(m.Member_ID) === Number(state.selectedMemberId)) || members[0];
    if (!selected) return;
    state.selectedMemberId = selected.Member_ID;

    const monthlyRow = state.monthly2026.find((r) => Number(r.Member_ID) === Number(selected.Member_ID)) || {};

    container.innerHTML = `
      <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-5">
        <div class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-slate-700/60 pb-4">
          <div>
            <span class="text-[11px] font-bold uppercase tracking-widest text-sky-400">Member Contribution &amp; Arrears Analyzer</span>
            <h3 class="text-lg font-bold text-white mt-0.5">${escapeHtml(selected.Full_Name)}</h3>
            <p class="text-xs text-slate-300">
              Status: <span class="font-semibold text-emerald-300">${escapeHtml(selected.Status)}</span> ·
              Email: <span class="text-slate-200">${escapeHtml(selected.Email)}</span> ·
              WhatsApp: <span class="text-slate-200">${escapeHtml(selected.WhatsApp_Number)}</span>
            </p>
          </div>

          <div class="w-full md:w-80">
            <label for="${chartPrefix}_memberSelect" class="block text-xs font-semibold text-slate-300 mb-1">Select Member to Analyze</label>
            <select id="${chartPrefix}_memberSelect" class="w-full rounded-xl border border-sky-400/40 bg-slate-900 px-3.5 py-2 text-sm font-medium text-white focus:border-sky-300 focus:outline-none">
              ${members
                .map(
                  (m) => `<option value="${m.Member_ID}" ${Number(m.Member_ID) === Number(selected.Member_ID) ? "selected" : ""}>
                    #${m.Member_ID} — ${escapeHtml(m.Full_Name)} (Owing: ${escapeHtml(formatGBP(m.Total_Arrears_2026))})
                  </option>`
                )
                .join("")}
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3.5">
            <p class="text-xs text-slate-400">Grand Total Contributed</p>
            <p class="text-xl font-extrabold text-emerald-300 mt-1">${formatGBP(selected.Grand_Total_Paid)}</p>
            <p class="text-[11px] text-slate-300 mt-0.5">Cap Paid: ${formatGBP(selected.Total_Cap_Paid)}</p>
          </div>
          <div class="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3.5">
            <p class="text-xs text-slate-400">Monthly Dues Paid (Total)</p>
            <p class="text-xl font-extrabold text-sky-300 mt-1">${formatGBP(selected.Total_Dues_Paid)}</p>
            <p class="text-[11px] text-slate-300 mt-0.5">2026 YTD Dues: ${formatGBP(selected.Dues_2026_YTD)}</p>
          </div>
          <div class="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3.5">
            <p class="text-xs text-slate-400">Total Amount Owing (2026)</p>
            <p class="text-xl font-extrabold text-rose-300 mt-1">${formatGBP(selected.Total_Arrears_2026)}</p>
            <p class="text-[11px] text-slate-300 mt-0.5">Cap Owing: ${formatGBP(selected.Cap_Owing_2026)} · Dues Owing: ${formatGBP(selected.Dues_Owing_2026)}</p>
          </div>
          <div class="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3.5">
            <p class="text-xs text-slate-400">Arrears Standing</p>
            <p class="text-xl font-extrabold text-amber-300 mt-1">${escapeHtml(selected.Months_In_Arrears)} Mos</p>
            <p class="text-[11px] text-slate-300 mt-0.5">Since: ${escapeHtml(selected.Owing_Since)} · Alert: ${escapeHtml(selected.Email_Alert_3Plus_Mos)}</p>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
            <h4 class="text-sm font-bold text-white mb-2">Paid vs. Owing Breakdown (${escapeHtml(selected.Full_Name)})</h4>
            <div class="h-64">
              <canvas id="${chartPrefix}_paidVsOwingChart"></canvas>
            </div>
          </div>

          <div class="rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
            <h4 class="text-sm font-bold text-white mb-2">2026 Monthly Capital &amp; Dues Paid (Jan–Dec)</h4>
            <div class="h-64">
              <canvas id="${chartPrefix}_monthlyTrendChart"></canvas>
            </div>
          </div>
        </div>
      </div>
    `;

    const selectEl = document.getElementById(`${chartPrefix}_memberSelect`);
    selectEl.addEventListener("change", (e) => {
      state.selectedMemberId = Number(e.target.value);
      saveState();
      renderTabContent();
    });

    const ctx1 = document.getElementById(`${chartPrefix}_paidVsOwingChart`).getContext("2d");
    if (typeof Chart === "function") {
      charts[`${chartPrefix}_1`] = new Chart(ctx1, {
        type: "bar",
        data: {
          labels: ["Capital Paid", "Monthly Dues Paid", "2026 Cap Owing", "2026 Dues Owing", "Total Arrears"],
          datasets: [
            {
              label: "Amount (£)",
              data: [
                parseNum(selected.Total_Cap_Paid),
                parseNum(selected.Total_Dues_Paid),
                parseNum(selected.Cap_Owing_2026),
                parseNum(selected.Dues_Owing_2026),
                parseNum(selected.Total_Arrears_2026)
              ],
              backgroundColor: ["#10b981", "#38bdf8", "#f59e0b", "#fb7185", "#ef4444"],
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#cbd5e1", font: { size: 11 } }, grid: { color: "rgba(148,163,184,0.12)" } },
            y: { ticks: { color: "#cbd5e1", font: { size: 11 } }, grid: { color: "rgba(148,163,184,0.12)" } }
          }
        }
      });
    }

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const capSeries = months.map((m) => parseNum(monthlyRow[`Cap_${m}`]));
    const duesSeries = months.map((m) => parseNum(monthlyRow[`Dues_${m}`]));

    const ctx2 = document.getElementById(`${chartPrefix}_monthlyTrendChart`).getContext("2d");
    if (typeof Chart === "function") {
      charts[`${chartPrefix}_2`] = new Chart(ctx2, {
        type: "line",
        data: {
          labels: months,
          datasets: [
            {
              label: "Monthly Capital (£)",
              data: capSeries,
              borderColor: "#38bdf8",
              backgroundColor: "rgba(56, 189, 248, 0.2)",
              tension: 0.3,
              fill: true
            },
            {
              label: "Monthly Dues (£)",
              data: duesSeries,
              borderColor: "#34d399",
              backgroundColor: "rgba(52, 211, 153, 0.2)",
              tension: 0.3,
              fill: true
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: "#e2e8f0", font: { size: 11 } } } },
          scales: {
            x: { ticks: { color: "#cbd5e1", font: { size: 11 } }, grid: { color: "rgba(148,163,184,0.12)" } },
            y: { ticks: { color: "#cbd5e1", font: { size: 11 } }, grid: { color: "rgba(148,163,184,0.12)" } }
          }
        }
      });
    }
  }

  function renderTabContent() {
    destroyCharts();
    const area = document.getElementById("tabContentArea");
    const tab = TABS.find((t) => t.id === state.activeTab) || TABS[0];

    if (tab.id === "Members_Ledger") {
      area.innerHTML = `
        <div id="ledgerMemberAnalysis"></div>
        <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 class="text-lg font-bold text-white">All Members Contributions, Dues &amp; 2026 Arrears</h3>
              <p class="text-xs text-slate-300">Click any row to load that member into the analytics view above.</p>
            </div>
            <button id="exportLedgerCsvBtn" type="button" class="rounded-lg border border-slate-600 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/50 hover:text-white transition">
              Download CSV
            </button>
          </div>
          <div class="overflow-x-auto custom-scrollbar rounded-xl border border-slate-700/70">
            <table class="min-w-full text-left text-xs">
              <thead class="bg-slate-900/90 text-slate-300 uppercase tracking-wider">
                <tr>
                  <th class="px-3 py-2.5">ID</th>
                  <th class="px-3 py-2.5">Member Name</th>
                  <th class="px-3 py-2.5">Status</th>
                  <th class="px-3 py-2.5 text-right">Total Cap Paid</th>
                  <th class="px-3 py-2.5 text-right">Total Dues Paid</th>
                  <th class="px-3 py-2.5 text-right">Grand Total Paid</th>
                  <th class="px-3 py-2.5 text-right">Cap Owing 2026</th>
                  <th class="px-3 py-2.5 text-right">Dues Owing 2026</th>
                  <th class="px-3 py-2.5 text-right">Total Arrears 2026</th>
                  <th class="px-3 py-2.5">Owing Since</th>
                  <th class="px-3 py-2.5 text-center">Mos</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800 bg-slate-950/55">
                ${state.membersLedger
                  .map((m) => {
                    const isSel = Number(m.Member_ID) === Number(state.selectedMemberId);
                    return `<tr data-mid="${m.Member_ID}" class="cursor-pointer transition ${
                      isSel ? "bg-sky-500/15 text-white" : "hover:bg-slate-800/60 text-slate-200"
                    }">
                      <td class="px-3 py-2.5 font-mono">${escapeHtml(m.Member_ID)}</td>
                      <td class="px-3 py-2.5 font-semibold">${escapeHtml(m.Full_Name)}</td>
                      <td class="px-3 py-2.5">${escapeHtml(m.Status)}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-emerald-300">${formatGBP(m.Total_Cap_Paid)}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-sky-300">${formatGBP(m.Total_Dues_Paid)}</td>
                      <td class="px-3 py-2.5 text-right font-mono font-bold text-white">${formatGBP(m.Grand_Total_Paid)}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-amber-300">${formatGBP(m.Cap_Owing_2026)}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-amber-200">${formatGBP(m.Dues_Owing_2026)}</td>
                      <td class="px-3 py-2.5 text-right font-mono font-bold text-rose-300">${formatGBP(m.Total_Arrears_2026)}</td>
                      <td class="px-3 py-2.5">${escapeHtml(m.Owing_Since)}</td>
                      <td class="px-3 py-2.5 text-center font-mono">${escapeHtml(m.Months_In_Arrears)}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;

      renderMemberAnalysisSection("ledgerMemberAnalysis", "ledger");

      area.querySelectorAll("tbody tr[data-mid]").forEach((tr) => {
        tr.addEventListener("click", () => {
          state.selectedMemberId = Number(tr.dataset.mid);
          saveState();
          renderTabContent();
        });
      });

      document.getElementById("exportLedgerCsvBtn").addEventListener("click", () => {
        downloadCsv("SPECDUMS_Members_Ledger.csv", state.membersLedger);
      });
      return;
    }

    if (tab.id === "Monthly_2026") {
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const monthlyCapTotals = months.map((m) =>
        state.monthly2026.reduce((sum, r) => sum + parseNum(r[`Cap_${m}`]), 0)
      );
      const monthlyDuesTotals = months.map((m) =>
        state.monthly2026.reduce((sum, r) => sum + parseNum(r[`Dues_${m}`]), 0)
      );

      area.innerHTML = `
        <div id="monthlyMemberAnalysis"></div>

        <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-4">
          <h3 class="text-lg font-bold text-white">Company-Wide 2026 Monthly Capital &amp; Dues Totals</h3>
          <div class="h-64">
            <canvas id="companyMonthlyChart"></canvas>
          </div>
        </div>

        <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-4">
          <h3 class="text-lg font-bold text-white">Monthly 2026 Schedule (Capital &amp; Dues)</h3>
          <div class="overflow-x-auto custom-scrollbar rounded-xl border border-slate-700/70">
            <table class="min-w-full text-left text-xs">
              <thead class="bg-slate-900/90 text-slate-300 uppercase tracking-wider">
                <tr>
                  <th class="px-3 py-2.5">Member</th>
                  ${months.map((m) => `<th class="px-2.5 py-2.5 text-right">Cap ${m}</th>`).join("")}
                  <th class="px-3 py-2.5 text-right">Cap 2026</th>
                  ${months.map((m) => `<th class="px-2.5 py-2.5 text-right">Dues ${m}</th>`).join("")}
                  <th class="px-3 py-2.5 text-right">Dues 2026</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800 bg-slate-950/55">
                ${state.monthly2026
                  .map(
                    (r) => `<tr class="hover:bg-slate-800/60 text-slate-200">
                      <td class="px-3 py-2 font-semibold whitespace-nowrap">${escapeHtml(r.Full_Name)}</td>
                      ${months.map((m) => `<td class="px-2.5 py-2 text-right font-mono">${formatGBP(r[`Cap_${m}`])}</td>`).join("")}
                      <td class="px-3 py-2 text-right font-mono font-bold text-sky-300">${formatGBP(r.Cap_2026_Total)}</td>
                      ${months.map((m) => `<td class="px-2.5 py-2 text-right font-mono">${formatGBP(r[`Dues_${m}`])}</td>`).join("")}
                      <td class="px-3 py-2 text-right font-mono font-bold text-emerald-300">${formatGBP(r.Dues_2026_Total)}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;

      renderMemberAnalysisSection("monthlyMemberAnalysis", "monthly");

      const ctx = document.getElementById("companyMonthlyChart").getContext("2d");
      if (typeof Chart === "function") {
        charts.companyMonthly = new Chart(ctx, {
          type: "bar",
          data: {
            labels: months,
            datasets: [
              {
                label: "Total Capital Collected (£)",
                data: monthlyCapTotals,
                backgroundColor: "rgba(56, 189, 248, 0.75)",
                borderRadius: 6
              },
              {
                label: "Total Dues Collected (£)",
                data: monthlyDuesTotals,
                backgroundColor: "rgba(52, 211, 153, 0.8)",
                borderRadius: 6
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: "#e2e8f0" } } },
            scales: {
              x: { ticks: { color: "#cbd5e1" }, grid: { color: "rgba(148,163,184,0.12)" } },
              y: { ticks: { color: "#cbd5e1" }, grid: { color: "rgba(148,163,184,0.12)" } }
            }
          }
        });
      }
      return;
    }

    if (tab.id === "Bank_Summary") {
      const totalInflows = state.bankSummary.reduce((s, r) => s + parseNum(r.Inflow), 0);
      const totalOutflows = state.bankSummary.reduce((s, r) => s + parseNum(r.Outflow), 0);
      area.innerHTML = `
        <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 class="text-lg font-bold text-white">Bank Summary — Inflows, Outflows &amp; Net Balance</h3>
              <p class="text-xs text-slate-300">Cumulative Inflows: <span class="text-emerald-300 font-semibold">${formatGBP(totalInflows)}</span> · Cumulative Outflows: <span class="text-rose-300 font-semibold">${formatGBP(totalOutflows)}</span></p>
            </div>
          </div>
          <div class="overflow-x-auto custom-scrollbar rounded-xl border border-slate-700/70">
            <table class="min-w-full text-left text-xs">
              <thead class="bg-slate-900/90 text-slate-300 uppercase tracking-wider">
                <tr>
                  <th class="px-3 py-2.5">Category</th>
                  <th class="px-3 py-2.5">Description</th>
                  <th class="px-3 py-2.5">Date / Ref</th>
                  <th class="px-3 py-2.5 text-right">Inflow</th>
                  <th class="px-3 py-2.5 text-right">Outflow</th>
                  <th class="px-3 py-2.5 text-right">Net Balance</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800 bg-slate-950/55">
                ${state.bankSummary
                  .map(
                    (r) => `<tr class="hover:bg-slate-800/60 text-slate-200">
                      <td class="px-3 py-2.5 font-medium text-sky-300">${escapeHtml(r.Category)}</td>
                      <td class="px-3 py-2.5 font-semibold">${escapeHtml(r.Description)}</td>
                      <td class="px-3 py-2.5 text-slate-300">${escapeHtml(r.Date_Ref)}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-emerald-300">${parseNum(r.Inflow) ? formatGBP(r.Inflow) : "—"}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-rose-300">${parseNum(r.Outflow) ? formatGBP(r.Outflow) : "—"}</td>
                      <td class="px-3 py-2.5 text-right font-mono font-bold text-white">${formatGBP(r.Net_Balance)}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
      return;
    }

    if (tab.id === "Forecast_Model") {
      const getParamVal = (key, fallback) => {
        const found = (state.forecastParams || []).find((p) => String(p.Parameter || "").trim() === key);
        return found ? parseNum(found.Value) || fallback : fallback;
      };
      const ledgerCapTotal = state.membersLedger.reduce((s, m) => s + parseNum(m.Total_Cap_Paid), 0);
      const activeShareholdersCount = state.membersLedger.filter((m) => String(m.Status || "").toLowerCase().startsWith("active")).length;
      const baseCap = getParamVal("Current_Monthly_Cap_Per_Member", 200);
      const propCap = getParamVal("Proposed_Monthly_Cap_Per_Member", 300);
      const baseDues = getParamVal("Current_Monthly_Dues_Per_Member", 10);
      const propDues = getParamVal("Proposed_Monthly_Dues_Per_Member", 15);
      const activeCount = activeShareholdersCount || getParamVal("Active_Shareholders", 15);
      const startCap = ledgerCapTotal || getParamVal("Current_Total_Capital", 116895.14);
      const unitCost = getParamVal("Total_Cost_Per_Property", 97000);
      const goal = getParamVal("Target_Portfolio_Goal_Value", 500000);

      const labels = ["Yr 1", "Yr 2", "Yr 3", "Yr 4", "Yr 5"];
      const baseSeries = [1, 2, 3, 4, 5].map((y) => Math.round(startCap + y * 12 * activeCount * (baseCap + baseDues)));
      const propSeries = [1, 2, 3, 4, 5].map((y) => Math.round(startCap + y * 12 * activeCount * (propCap + propDues)));

      area.innerHTML = `
        <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-5">
          <div>
            <h3 class="text-lg font-bold text-white">60-Month Property Portfolio Forecast Model</h3>
            <p class="text-xs text-slate-300">Unit Cost: ${formatGBP(unitCost)} · Target Portfolio Goal: ${formatGBP(goal)}</p>
          </div>

          <div class="h-64 rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
            <canvas id="forecastChart"></canvas>
          </div>

          <div class="overflow-x-auto custom-scrollbar rounded-xl border border-slate-700/70">
            <table class="min-w-full text-left text-xs">
              <thead class="bg-slate-900/90 text-slate-300 uppercase tracking-wider">
                <tr>
                  <th class="px-3 py-2.5">Parameter</th>
                  <th class="px-3 py-2.5">Value</th>
                  <th class="px-3 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800 bg-slate-950/55">
                ${state.forecastParams
                  .map(
                    (p) => `<tr class="hover:bg-slate-800/60 text-slate-200">
                      <td class="px-3 py-2.5 font-mono text-sky-300">${escapeHtml(p.Parameter)}</td>
                      <td class="px-3 py-2.5 font-bold text-white">${escapeHtml(p.Value)}</td>
                      <td class="px-3 py-2.5 text-slate-300">${escapeHtml(p.Notes)}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;

      const ctx = document.getElementById("forecastChart").getContext("2d");
      if (typeof Chart === "function") {
        charts.forecast = new Chart(ctx, {
          type: "line",
          data: {
            labels,
            datasets: [
              {
                label: "Baseline Monthly Plan (£200 Cap + £10 Dues)",
                data: baseSeries,
                borderColor: "#38bdf8",
                backgroundColor: "rgba(56,189,248,0.15)",
                tension: 0.3,
                fill: true
              },
              {
                label: "Proposed Monthly Plan (£300 Cap + £15 Dues)",
                data: propSeries,
                borderColor: "#34d399",
                backgroundColor: "rgba(52,211,153,0.15)",
                tension: 0.3,
                fill: true
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: "#e2e8f0" } } },
            scales: {
              x: { ticks: { color: "#cbd5e1" }, grid: { color: "rgba(148,163,184,0.12)" } },
              y: { ticks: { color: "#cbd5e1" }, grid: { color: "rgba(148,163,184,0.12)" } }
            }
          }
        });
      }
      return;
    }

    if (tab.id === "Meeting_Minutes") {
      renderRecordManagerTab({
        title: "Meeting Minutes",
        subtitle: "Members can add new minutes, upload attachments, and download records. Only Admins (PIN 2026) can delete.",
        collectionKey: "meetingMinutes",
        csvName: "SPECDUMS_Meeting_Minutes.csv",
        columns: [
          { key: "Minutes_ID", label: "ID" },
          { key: "Meeting_Date", label: "Date" },
          { key: "Meeting_Type", label: "Meeting Type" },
          { key: "Chair", label: "Chair" },
          { key: "Quorum_Count", label: "Quorum" },
          { key: "Status", label: "Status" },
          { key: "Summary", label: "Summary" },
          { key: "File_Name", label: "Attachment" }
        ],
        formFields: [
          { name: "Minutes_ID", label: "Minutes ID", placeholder: "MIN-2026-02", required: true },
          { name: "Meeting_Date", label: "Meeting Date", type: "date", required: true },
          { name: "Meeting_Type", label: "Meeting Type", placeholder: "General Meeting / Board Meeting", required: true },
          { name: "Chair", label: "Chair", placeholder: "Chair Name", required: true },
          { name: "Secretary", label: "Secretary", placeholder: "Secretary Name", required: true },
          { name: "Quorum_Count", label: "Quorum Count", type: "number", placeholder: "12", required: true },
          { name: "Status", label: "Status", placeholder: "Draft / Approved", required: true },
          { name: "Summary", label: "Summary", placeholder: "Key decisions and notes...", required: true }
        ]
      });
      return;
    }

    if (tab.id === "Resolutions_Register") {
      renderRecordManagerTab({
        title: "Resolutions Register",
        subtitle: "Members can add resolutions, upload supporting files, and download records. Only Admins (PIN 2026) can delete.",
        collectionKey: "resolutionsRegister",
        csvName: "SPECDUMS_Resolutions_Register.csv",
        columns: [
          { key: "Resolution_ID", label: "ID" },
          { key: "Meeting_Date", label: "Date" },
          { key: "Resolution_Title", label: "Resolution Title" },
          { key: "Resolution_Type", label: "Type" },
          { key: "Statutory_Basis", label: "Statutory Basis" },
          { key: "Votes_For", label: "For", align: "right" },
          { key: "Votes_Against", label: "Against", align: "right" },
          { key: "Outcome", label: "Outcome" },
          { key: "Action_Owner", label: "Action Owner" },
          { key: "File_Name", label: "Attachment" }
        ],
        formFields: [
          { name: "Resolution_ID", label: "Resolution ID", placeholder: "RES-2026-04", required: true },
          { name: "Meeting_Date", label: "Meeting Date", type: "date", required: true },
          { name: "Resolution_Title", label: "Resolution Title", placeholder: "Title of resolution", required: true },
          { name: "Resolution_Type", label: "Resolution Type", placeholder: "Ordinary / Special Resolution", required: true },
          { name: "Statutory_Basis", label: "Statutory Basis", placeholder: "CA 2006 / Articles", required: true },
          { name: "Votes_For", label: "Votes For", type: "number", placeholder: "12", required: true },
          { name: "Votes_Against", label: "Votes Against", type: "number", placeholder: "0", required: true },
          { name: "Abstentions", label: "Abstentions", type: "number", placeholder: "0", required: true },
          { name: "Outcome", label: "Outcome", placeholder: "Passed / Rejected", required: true },
          { name: "Action_Owner", label: "Action Owner", placeholder: "Board / Secretary", required: true }
        ]
      });
      return;
    }

    if (tab.id === "Receipts_And_Tokens") {
      renderRecordManagerTab({
        title: "Receipts & Verification Tokens",
        subtitle: "Members can add receipts or tokens, upload receipt files, and download records. Only Admins (PIN 2026) can delete.",
        collectionKey: "receiptsAndTokens",
        csvName: "SPECDUMS_Receipts_And_Tokens.csv",
        columns: [
          { key: "Record_ID", label: "ID" },
          { key: "Date", label: "Date" },
          { key: "Category", label: "Category" },
          { key: "Title_Or_Reference", label: "Title / Reference" },
          { key: "Member_Or_Vendor", label: "Member / Vendor" },
          { key: "Amount_GBP", label: "Amount", align: "right", format: formatGBP },
          { key: "Verification_Token", label: "Token" },
          { key: "Status", label: "Status" },
          { key: "File_Name", label: "Attachment" }
        ],
        formFields: [
          { name: "Record_ID", label: "Record ID", placeholder: "REC-2026-04", required: true },
          { name: "Date", label: "Date", type: "date", required: true },
          { name: "Category", label: "Category", placeholder: "Expense Receipt / Verification Token", required: true },
          { name: "Title_Or_Reference", label: "Title / Reference", placeholder: "Invoice or filing reference", required: true },
          { name: "Member_Or_Vendor", label: "Member / Vendor", placeholder: "Vendor or member name", required: true },
          { name: "Amount_GBP", label: "Amount (£)", type: "number", step: "0.01", placeholder: "0.00", required: true },
          { name: "Verification_Token", label: "Verification Token", placeholder: "TKN-2026-...", required: true },
          { name: "Status", label: "Status", placeholder: "Verified / Pending", required: true }
        ]
      });
      return;
    }

    if (tab.id === "Projects") {
      renderRecordManagerTab({
        title: "Property & Refurbishment Projects",
        subtitle: "Members can add project updates, upload drawings/scopes, and download records. Only Admins (PIN 2026) can delete.",
        collectionKey: "projects",
        csvName: "SPECDUMS_Projects.csv",
        columns: [
          { key: "Project_ID", label: "ID" },
          { key: "Project_Name", label: "Project Name" },
          { key: "Location", label: "Location" },
          { key: "Budget_GBP", label: "Budget", align: "right", format: formatGBP },
          { key: "Spent_GBP", label: "Spent", align: "right", format: formatGBP },
          { key: "Status", label: "Status" },
          { key: "Lead_Owner", label: "Lead Owner" },
          { key: "Notes", label: "Notes" },
          { key: "File_Name", label: "Attachment" }
        ],
        formFields: [
          { name: "Project_ID", label: "Project ID", placeholder: "PRJ-2026-03", required: true },
          { name: "Project_Name", label: "Project Name", placeholder: "Property name or works", required: true },
          { name: "Location", label: "Location", placeholder: "City / Postcode / Area", required: true },
          { name: "Budget_GBP", label: "Budget (£)", type: "number", step: "0.01", placeholder: "10000", required: true },
          { name: "Spent_GBP", label: "Spent (£)", type: "number", step: "0.01", placeholder: "0", required: true },
          { name: "Status", label: "Status", placeholder: "Active Planning / In Progress / Completed", required: true },
          { name: "Lead_Owner", label: "Lead Owner", placeholder: "Lead owner", required: true },
          { name: "Notes", label: "Notes", placeholder: "Project details...", required: true }
        ]
      });
    }
  }

  function renderRecordManagerTab(cfg) {
    const area = document.getElementById("tabContentArea");
    const rows = state[cfg.collectionKey] || [];

    area.innerHTML = `
      <div class="glass-panel rounded-2xl p-5 shadow-xl space-y-4">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 class="text-lg font-bold text-white">${escapeHtml(cfg.title)}</h3>
            <p class="text-xs text-slate-300 mt-0.5">${escapeHtml(cfg.subtitle)}</p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button id="addNewRecordBtn" type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 transition">
              + Add New
            </button>

            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition">
              Upload File
              <input id="uploadFileInput" type="file" class="hidden" />
            </label>

            <button id="downloadCsvBtn" type="button" class="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400/50 hover:text-white transition">
              Download CSV
            </button>
          </div>
        </div>

        <div class="overflow-x-auto custom-scrollbar rounded-xl border border-slate-700/70">
          <table class="min-w-full text-left text-xs">
            <thead class="bg-slate-900/90 text-slate-300 uppercase tracking-wider">
              <tr>
                ${cfg.columns.map((col) => `<th class="px-3 py-2.5 ${col.align === "right" ? "text-right" : ""}">${escapeHtml(col.label)}</th>`).join("")}
                <th class="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800 bg-slate-950/55">
              ${
                rows.length
                  ? rows
                      .map(
                        (row, idx) => `<tr class="hover:bg-slate-800/60 text-slate-200">
                          ${cfg.columns
                            .map((col) => {
                              const raw = row[col.key];
                              const display = col.format ? col.format(raw) : raw;
                              return `<td class="px-3 py-2.5 ${col.align === "right" ? "text-right font-mono" : ""}">${escapeHtml(display ?? "—")}</td>`;
                            })
                            .join("")}
                          <td class="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                            <button type="button" data-dl-idx="${idx}" class="rounded bg-slate-800 border border-slate-600 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:border-sky-400">
                              Download
                            </button>
                            ${
                              state.isAdmin
                                ? `<button type="button" data-del-idx="${idx}" class="rounded bg-rose-500/20 border border-rose-400/40 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/35">
                                    Delete
                                  </button>`
                                : `<button type="button" data-locked-del="1" class="rounded bg-slate-900 border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400 hover:text-amber-200" title="Admin PIN 2026 required">
                                    Admin Delete
                                  </button>`
                            }
                          </td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="${cfg.columns.length + 1}" class="px-4 py-8 text-center text-slate-400">No records in ${escapeHtml(cfg.title)} yet. Click "+ Add New" to create one.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("addNewRecordBtn").addEventListener("click", () => openAddRecordModal(cfg));

    document.getElementById("uploadFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const newRec = {
        id: `UPL-${Date.now()}`,
        Minutes_ID: `MIN-${new Date().getFullYear()}-${String(rows.length + 1).padStart(2, "0")}`,
        Resolution_ID: `RES-${new Date().getFullYear()}-${String(rows.length + 1).padStart(2, "0")}`,
        Record_ID: `REC-${new Date().getFullYear()}-${String(rows.length + 1).padStart(2, "0")}`,
        Project_ID: `PRJ-${new Date().getFullYear()}-${String(rows.length + 1).padStart(2, "0")}`,
        Meeting_Date: new Date().toISOString().slice(0, 10),
        Date: new Date().toISOString().slice(0, 10),
        Meeting_Type: "Uploaded Document",
        Resolution_Title: file.name,
        Resolution_Type: "Attachment",
        Statutory_Basis: "Company Records",
        Votes_For: 0,
        Votes_Against: 0,
        Abstentions: 0,
        Outcome: "Uploaded",
        Action_Owner: "Portal Upload",
        Chair: "Member Upload",
        Secretary: "Portal",
        Quorum_Count: 0,
        Category: "Uploaded File",
        Title_Or_Reference: file.name,
        Member_Or_Vendor: "Portal Upload",
        Amount_GBP: 0,
        Verification_Token: `TKN-UPL-${Date.now().toString().slice(-6)}`,
        Project_Name: file.name,
        Location: "SPECDUMS Records",
        Budget_GBP: 0,
        Spent_GBP: 0,
        Lead_Owner: "Member Upload",
        Notes: `Uploaded file (${Math.max(1, Math.round(file.size / 1024))} KB)`,
        Status: "Uploaded",
        Summary: `Uploaded file ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB).`,
        File_Name: file.name
      };
      state[cfg.collectionKey].unshift(newRec);
      saveState();
      renderTabContent();
      showToast(`Uploaded "${file.name}" into ${cfg.title}.`);
      e.target.value = "";
    });

    document.getElementById("downloadCsvBtn").addEventListener("click", () => {
      downloadCsv(cfg.csvName, state[cfg.collectionKey]);
    });

    area.querySelectorAll("button[data-dl-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.dlIdx);
        const item = state[cfg.collectionKey][idx];
        if (!item) return;
        const blob = new Blob([JSON.stringify(item, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${item.id || cfg.collectionKey + "_" + (idx + 1)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`Downloaded record ${item.id || idx + 1}.`);
      });
    });

    area.querySelectorAll("button[data-del-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!state.isAdmin) {
          openPinModal();
          return;
        }
        const idx = Number(btn.dataset.delIdx);
        state[cfg.collectionKey].splice(idx, 1);
        saveState();
        renderTabContent();
        renderKpis();
        showToast("Record deleted by Admin.");
      });
    });

    area.querySelectorAll("button[data-locked-del]").forEach((btn) => {
      btn.addEventListener("click", () => openPinModal());
    });
  }

  let activeModalConfig = null;
  function openAddRecordModal(cfg) {
    activeModalConfig = cfg;
    document.getElementById("addRecordTitle").textContent = `Add to ${cfg.title}`;
    const form = document.getElementById("addRecordForm");
    form.innerHTML =
      cfg.formFields
        .map(
          (f) => `<div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">${escapeHtml(f.label)}</label>
            <input name="${f.name}" type="${f.type || "text"}" ${f.step ? `step="${f.step}"` : ""} placeholder="${escapeHtml(f.placeholder || "")}" ${f.required ? "required" : ""} class="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none" />
          </div>`
        )
        .join("") +
      `<div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Optional Attachment File</label>
        <input name="attachmentFile" type="file" class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300" />
      </div>
      <div class="flex items-center justify-end gap-2 pt-2">
        <button type="button" id="cancelAddRecordBtn" class="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white">Cancel</button>
        <button type="submit" class="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400">Save Record</button>
      </div>`;

    document.getElementById("cancelAddRecordBtn").addEventListener("click", closeAddRecordModal);
    document.getElementById("addRecordModal").classList.remove("hidden");
    document.getElementById("addRecordModal").classList.add("flex");
  }

  function closeAddRecordModal() {
    activeModalConfig = null;
    document.getElementById("addRecordModal").classList.add("hidden");
    document.getElementById("addRecordModal").classList.remove("flex");
  }

  document.getElementById("closeAddRecordBtn").addEventListener("click", closeAddRecordModal);

  document.getElementById("addRecordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeModalConfig) return;
    const fd = new FormData(e.target);
    const entry = { id: `REC-${Date.now()}` };
    activeModalConfig.formFields.forEach((f) => {
      const val = fd.get(f.name);
      entry[f.name] = f.type === "number" ? parseNum(val) : String(val ?? "");
    });
    const fileObj = fd.get("attachmentFile");
    entry.File_Name = fileObj && fileObj.name ? fileObj.name : "—";

    state[activeModalConfig.collectionKey].unshift(entry);
    saveState();

    if (state.appsScriptUrl) {
      try {
        await fetch(state.appsScriptUrl, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sheetId: SHEET_ID,
            sheetName: activeModalConfig.collectionKey,
            action: "append",
            row: entry
          })
        });
      } catch (err) {
        // Keep local entry even if webhook fails
      }
    }

    const savedTitle = activeModalConfig.title;
    closeAddRecordModal();
    renderTabContent();
    renderKpis();
    showToast(`Added new item to ${savedTitle}.`);
  });

  function openPinModal() {
    document.getElementById("adminPinInput").value = "";
    document.getElementById("adminPinModal").classList.remove("hidden");
    document.getElementById("adminPinModal").classList.add("flex");
    document.getElementById("adminPinInput").focus();
  }

  function closePinModal() {
    document.getElementById("adminPinModal").classList.add("hidden");
    document.getElementById("adminPinModal").classList.remove("flex");
  }

  document.getElementById("cancelPinBtn").addEventListener("click", closePinModal);
  document.getElementById("adminPinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const pin = document.getElementById("adminPinInput").value.trim();
    if (pin === ADMIN_PIN) {
      state.isAdmin = true;
      saveState();
      closePinModal();
      updateAdminBadge();
      renderTabContent();
      showToast("Admin mode unlocked (PIN 2026). Delete actions enabled.");
    } else {
      showToast("Incorrect PIN. Use 2026 for Admin access.", true);
    }
  });

  function updateAdminBadge() {
    const label = document.getElementById("adminStatusLabel");
    const btn = document.getElementById("adminToggleBtn");
    if (state.isAdmin) {
      label.textContent = "Admin Unlocked (Lock)";
      btn.className = "inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 transition";
    } else {
      label.textContent = "Member View (PIN: 2026)";
      btn.className = "inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition";
    }
  }

  document.getElementById("adminToggleBtn").addEventListener("click", () => {
    if (state.isAdmin) {
      state.isAdmin = false;
      saveState();
      updateAdminBadge();
      renderTabContent();
      showToast("Switched back to Member View.");
    } else {
      openPinModal();
    }
  });

  function downloadCsv(filename, rows) {
    if (!Array.isArray(rows) || !rows.length) {
      showToast("No rows available to export.", true);
      return;
    }
    const headers = Array.from(
      rows.reduce((set, r) => {
        Object.keys(r).forEach((k) => {
          if (k !== "id") set.add(k);
        });
        return set;
      }, new Set())
    );

    const csvLines = [
      headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(","),
      ...rows.map((r) =>
        headers.map((h) => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(",")
      )
    ];

    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filename}.`);
  }

  async function syncWithGoogleSheet() {
    const icon = document.getElementById("syncIcon");
    const badge = document.getElementById("syncStatusBadge");
    icon.classList.add("animate-spin");

    try {
      const updatedAny = await syncAll(SHEET_ID, state);
      state.lastSyncedAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      saveState();
      renderAll();

      if (updatedAny) {
        badge.innerHTML = `<span class="h-2 w-2 rounded-full bg-emerald-400"></span>Live Sheet Synced (${state.lastSyncedAt})`;
        showToast("Synced latest data from Google Sheet.");
      } else {
        badge.innerHTML = `<span class="h-2 w-2 rounded-full bg-sky-400"></span>Snapshot Active (${state.lastSyncedAt})`;
        showToast("Using preloaded sheet data (ensure Google Sheet sharing is set to anyone with link to pull live GViz).");
      }
    } catch (err) {
      showToast("Could not pull live GViz feed; displaying saved sheet data.", true);
    } finally {
      icon.classList.remove("animate-spin");
    }
  }

  function renderAll() {
    try {
      renderTabNav();
      renderCarousel();
      renderKpis();
      renderTabContent();
      updateAdminBadge();
    } catch (err) {
      showToast("Rendering preview with safe fallback.", true);
    }
  }

  document.getElementById("nextBackdropBtn").addEventListener("click", () => {
    setBackdropIndex(state.backdropIndex + 1);
  });

  document.getElementById("carouselPrevBtn").addEventListener("click", () => {
    state.carouselIndex = (state.carouselIndex - 1 + TABS.length) % TABS.length;
    renderCarousel();
    saveState();
  });

  document.getElementById("carouselNextBtn").addEventListener("click", () => {
    state.carouselIndex = (state.carouselIndex + 1) % TABS.length;
    renderCarousel();
    saveState();
  });

  document.getElementById("syncNowBtn").addEventListener("click", syncWithGoogleSheet);

  document.getElementById("scrimRange").addEventListener("input", (e) => {
    state.scrimPercent = Number(e.target.value);
    applyScrim();
    saveState();
  });

  const scriptInput = document.getElementById("appsScriptUrlInput");
  scriptInput.value = state.appsScriptUrl || "";
  document.getElementById("saveSyncConfigBtn").addEventListener("click", () => {
    state.appsScriptUrl = scriptInput.value.trim();
    saveState();
    syncWithGoogleSheet();
  });

  setInterval(() => {
    setBackdropIndex(state.backdropIndex + 1);
  }, 9000);

  setInterval(() => {
    state.carouselIndex = (state.carouselIndex + 1) % TABS.length;
    renderCarousel();
  }, 7500);

  initBackgroundSlideshow();
  renderAll();
  setTimeout(() => {
    syncWithGoogleSheet().catch(() => {});
  }, 250);
})();
