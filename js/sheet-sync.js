window.SheetSyncService = (function () {
  function parseNum(val) {
    if (typeof val === "number") return Number.isFinite(val) ? val : 0;
    if (!val) return 0;
    const cleaned = String(val).replace(/[£,\s]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  function parseGvizTable(text) {
    const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
    if (!match) return [];
    const json = JSON.parse(match[1]);
    const cols = (json.table?.cols || []).map((c, i) => (c.label || c.id || `Col_${i}`).trim());
    const rows = json.table?.rows || [];
    return rows
      .map((r) => {
        const obj = {};
        (r.c || []).forEach((cell, i) => {
          const key = cols[i] || `Col_${i}`;
          obj[key] = cell ? (cell.f !== undefined && cell.f !== null ? cell.f : cell.v) : "";
        });
        return obj;
      })
      .filter((row) => Object.values(row).some((v) => String(v ?? "").trim() !== ""));
  }

  async function fetchSheetTab(sheetId, sheetName) {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return parseGvizTable(text);
  }

  async function syncAll(sheetId, state) {
    const [ledgerRows, monthlyRows, bankRows, minutesRows, resRows, recRows] = await Promise.allSettled([
      fetchSheetTab(sheetId, "Members_Ledger"),
      fetchSheetTab(sheetId, "Monthly_2026"),
      fetchSheetTab(sheetId, "Bank_Summary"),
      fetchSheetTab(sheetId, "Meeting_Minutes"),
      fetchSheetTab(sheetId, "Resolutions_Register"),
      fetchSheetTab(sheetId, "Receipts_And_Tokens")
    ]);

    let updatedAny = false;

    if (ledgerRows.status === "fulfilled" && ledgerRows.value.length) {
      const seenMemberIds = new Set();
      const filteredLedger = ledgerRows.value.filter((r) => {
        const id = parseNum(r.Member_ID);
        const name = String(r.Full_Name || "").trim();
        const lowerName = name.toLowerCase();
        if (!id || id <= 0 || !name) return false;
        if (lowerName.startsWith("total") || lowerName.startsWith("balance") || lowerName.startsWith("grand")) return false;
        if (seenMemberIds.has(id)) return false;
        seenMemberIds.add(id);
        return true;
      });
      state.membersLedger = filteredLedger.map((r, i) => ({
        Member_ID: parseNum(r.Member_ID) || i + 1,
        Full_Name: r.Full_Name || `Member ${i + 1}`,
        WhatsApp_Number: r.WhatsApp_Number || "N/A",
        Email: r.Email || "N/A",
        Status: r.Status || "Active",
        Cap_2024: parseNum(r.Cap_2024),
        Cap_2025: parseNum(r.Cap_2025),
        Levy_2025: parseNum(r.Levy_2025),
        OneOff_2026: parseNum(r.OneOff_2026),
        Cap_2026_YTD: parseNum(r.Cap_2026_YTD),
        Total_Cap_Paid: parseNum(r.Total_Cap_Paid),
        Dues_2024: parseNum(r.Dues_2024),
        Dues_2025: parseNum(r.Dues_2025),
        Dues_2026_YTD: parseNum(r.Dues_2026_YTD),
        Total_Dues_Paid: parseNum(r.Total_Dues_Paid),
        Grand_Total_Paid: parseNum(r.Grand_Total_Paid),
        Cap_Owing_2026: parseNum(r.Cap_Owing_2026),
        Dues_Owing_2026: parseNum(r.Dues_Owing_2026),
        Total_Arrears_2026: parseNum(r.Total_Arrears_2026),
        Owing_Since: r.Owing_Since || "N/A",
        Months_In_Arrears: parseNum(r.Months_In_Arrears),
        Email_Alert_3Plus_Mos: r.Email_Alert_3Plus_Mos || "OK"
      }));
      updatedAny = true;
    }

    if (monthlyRows.status === "fulfilled" && monthlyRows.value.length) {
      const seenMonthlyIds = new Set();
      const filteredMonthly = monthlyRows.value.filter((r) => {
        const id = parseNum(r.Member_ID);
        const name = String(r.Full_Name || "").trim();
        const lowerName = name.toLowerCase();
        if (!id || id <= 0 || !name) return false;
        if (lowerName.startsWith("total") || lowerName.startsWith("balance") || lowerName.startsWith("grand")) return false;
        if (seenMonthlyIds.has(id)) return false;
        seenMonthlyIds.add(id);
        return true;
      });
      state.monthly2026 = filteredMonthly.map((r, i) => {
        const row = {
          Member_ID: parseNum(r.Member_ID) || i + 1,
          Full_Name: r.Full_Name || `Member ${i + 1}`,
          Cap_2026_Total: parseNum(r.Cap_2026_Total),
          Dues_2026_Total: parseNum(r.Dues_2026_Total)
        };
        ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].forEach((m) => {
          row[`Cap_${m}`] = parseNum(r[`Cap_${m}`]);
          row[`Dues_${m}`] = parseNum(r[`Dues_${m}`]);
        });
        return row;
      });
      updatedAny = true;
    }

    if (bankRows.status === "fulfilled" && bankRows.value.length) {
      state.bankSummary = bankRows.value.map((r) => ({
        Category: r.Category || "",
        Description: r.Description || "",
        Date_Ref: r.Date_Ref || "",
        Inflow: parseNum(r.Inflow),
        Outflow: parseNum(r.Outflow),
        Net_Balance: parseNum(r.Net_Balance)
      }));
      updatedAny = true;
    }

    if (minutesRows.status === "fulfilled" && minutesRows.value.length) {
      state.meetingMinutes = minutesRows.value.map((r, idx) => ({
        ...r,
        id: r.Minutes_ID || `MIN-${idx + 1}`,
        File_Name: r.File_Name || r.Document_Link || "—"
      }));
      updatedAny = true;
    }

    if (resRows.status === "fulfilled" && resRows.value.length) {
      state.resolutionsRegister = resRows.value.map((r, idx) => ({
        ...r,
        id: r.Resolution_ID || `RES-${idx + 1}`,
        File_Name: r.File_Name || "—"
      }));
      updatedAny = true;
    }

    if (recRows.status === "fulfilled" && recRows.value.length) {
      state.receiptsAndTokens = recRows.value.map((r, idx) => ({
        ...r,
        id: r.Record_ID || `REC-${idx + 1}`,
        Amount_GBP: parseNum(r.Amount_GBP),
        File_Name: r.File_Name || r.File_Or_Receipt_URL || "—"
      }));
      updatedAny = true;
    }

    return updatedAny;
  }

  return { parseNum, syncAll };
})();
