// src/utils/exportTravelSessionsToExcel.ts
import ExcelJS from "exceljs";
import API from "../api/axios";
import { GroupedSession } from "../types/travelSession";
import {
  formatDateTime,
  formatTimeOnly,
  formatDateOnly,
} from "./travelSessionHelpers";

export interface ExportFilters {
  startDate?: string;
  endDate?: string;
  selectedUser?: string;
  appliedSearch?: string;
}

interface SessionDetail {
  sessionNumber: number;
  sessionId: number;
  sessionStartTime: string;
  startDescription: string;
  endDescription: string;
  sessionEndTime: string;
  sessionDistance: string;
  farmersCount: number;
  farmerDescriptions: string;
  finalStatus: string;
}

interface ExportRow {
  "Employee Code": string;
  fullName: string;
  Department: string;
  Role: string;
  "Allocated Area": string;
  Date: string;
  "Payable Distance(km)": number;
  "Payable Amount (₹)": number;
  "Total Distance (km)": number;
  "Total Reimbursement (₹)": number;
  "Start Time": string;
  "End Time": string;
  "Total Sessions": number;
  "Approved Sessions": number;
  "Rejected Sessions": number;
  "Pending Sessions": number;
  "No. of Events": number;
  "Duration (minutes)": number;
  sessionDetails: SessionDetail[];
}

const REIMBURSEMENT_RATE_PER_KM = 3.5;

// Headers that must be written as real numbers (and summed in the totals row)
const NUMERIC_COLUMNS = [
  "Payable Distance(km)",
  "Payable Amount (₹)",
  "Total Distance (km)",
  "Total Reimbursement (₹)",
];

// Helper function to normalize status
function normalizeStatus(status: string | undefined | null): string {
  if (!status) return "PENDING";
  const upperStatus = String(status).toUpperCase().trim();
  if (upperStatus === "APPROVED") return "APPROVED";
  if (upperStatus === "REJECTED") return "REJECTED";
  if (upperStatus === "PENDING") return "PENDING";
  if (upperStatus === "UNDER_REVIEW") return "PENDING";
  return "PENDING";
}

function extractFinalStatus(raw: any): string {
  if (!raw) return "PENDING";

  const candidates = [
    raw.finalStatus,
    raw.final_status,
    raw.approvalStatus,
    raw.approval_status,
    raw?.approval?.finalStatus,
    raw?.approval?.status,
  ];

  for (const candidate of candidates) {
    if (candidate) return normalizeStatus(candidate);
  }

  if (raw.isFinalApproved === true) return "APPROVED";
  if (raw.isFinalApproved === false) return "REJECTED";

  return "PENDING";
}

const DEBUG_LOG_RAW_SESSION = false;

// API Response Interfaces
interface ApiFarmerDetail {
  id: number;
  farmerName: string;
  farmerDescription: string;
  createdAt: string;
}

interface ApiTravelSession {
  sessionId: number;
  user: {
    id: number;
    username: string;
    fullName: string;
    email: string;
    employeeCode: string;
    role: string;
    departmentName?: string;
    allocatedArea?: string;
  };
  startTime: string;
  startDescription: string;
  endDescription: string;
  endTime: string | null;
  status: string;
  isActive: boolean;
  totalDistance: number;
  date: string;
  durationMinutes: number;
  farmerData: {
    count: number;
    data: ApiFarmerDetail[];
  };
  finalStatus?: string;
  isFinalApproved?: boolean | null;
}

interface ApiUserBlock {
  user: {
    id: number;
    username: string;
    fullName: string;
    email: string;
    employeeCode: string;
    role: string;
    departmentName?: string;
    allocatedArea?: string;
  };
  sessions: ApiTravelSession[];
}

interface ApiResponse {
  success: boolean;
  users: {
    count: number;
    data: Array<{
      user: {
        id: number;
        username: string;
        fullName: string;
        email: string;
        employeeCode: string;
        role: string;
        departmentName?: string;
        allocatedArea?: string;
      };
      sessions?: ApiTravelSession[];
    }>;
  };
}

// Shared workbook builder
async function buildAndDownloadWorkbook(
  rows: ExportRow[],
  filters: ExportFilters = {},
): Promise<void> {
  if (rows.length === 0) {
    throw new Error("No data to export.");
  }

  const sortedData = [...rows].sort(
    (a, b) => new Date(b.Date).getTime() - new Date(a.Date).getTime(),
  );

  const maxSessions = Math.max(...rows.map((r) => r.sessionDetails.length), 1);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Travel Sessions");

  const baseHeaders = [
    "Employee Code",
    "Name",
    "Department",
    "Role",
    "Allocated Area",
    "Date",
    "Payable Distance(km)",
    "Payable Amount (₹)",
    "Total Distance (km)",
    "Total Reimbursement (₹)",
    "Start Time",
    "End Time",
    "Total Sessions",
    "Approved Sessions",
    "Rejected Sessions",
    "Pending Sessions",
    "No. of Events",
    "Duration (minutes)",
  ];

  const sessionHeaders: string[] = [];
  for (let i = 1; i <= maxSessions; i++) {
    sessionHeaders.push(
      `Session ${i} ID`,
      `Session ${i} Start Time`,
      `Session ${i} Start Description`,
      `Session ${i} End Time`,
      `Session ${i} End Description`,
      `Session ${i} Distance (km)`,
      `Session ${i} Status`,
      `Session ${i} Event Description`,
    );
  }

  const allHeaders = [...baseHeaders, ...sessionHeaders];

  sheet.columns = allHeaders.map((header) => ({
    header,
    key: header,
    width: header.toLowerCase().includes("description") ? 30 : 18,
  }));

  // 1-based column index lookup for every header
  const colIndexByHeader = new Map<string, number>();
  allHeaders.forEach((h, i) => colIndexByHeader.set(h, i + 1));

  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1F4E78" },
    };
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  // ---- Data rows ----
  sortedData.forEach((row) => {
    const rowData: Record<string, any> = {};
    baseHeaders.forEach((h) => {
      rowData[h] = (row as any)[h] ?? "";
    });

    if (row.sessionDetails && Array.isArray(row.sessionDetails)) {
      row.sessionDetails.forEach((session) => {
        const prefix = `Session ${session.sessionNumber}`;
        rowData[`${prefix} ID`] = session.sessionId;
        rowData[`${prefix} Start Time`] = session.sessionStartTime;
        rowData[`${prefix} Start Description`] = session.startDescription || "";
        rowData[`${prefix} End Time`] = session.sessionEndTime;
        rowData[`${prefix} End Description`] = session.endDescription || "";
        rowData[`${prefix} Distance (km)`] = session.sessionDistance;
        rowData[`${prefix} Status`] = session.finalStatus || "PENDING";
        rowData[`${prefix} Event Description`] = session.farmerDescriptions;
      });
    }

    const addedRow = sheet.addRow(rowData);

    // Force the numeric columns to hold real numbers, not strings
    NUMERIC_COLUMNS.forEach((h) => {
      const colIdx = colIndexByHeader.get(h);
      if (!colIdx) return;
      const cell = addedRow.getCell(colIdx);
      const raw = cell.value;
      const num = typeof raw === "number" ? raw : parseFloat(String(raw ?? ""));
      cell.value = Number.isFinite(num) ? num : 0;
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    });
  });

  // ---- Totals row using live formulas ----
  const dataStartRow = 2;
  const dataEndRow = 1 + sortedData.length; // header is row 1

  const totalsRowData: Record<string, any> = {};
  baseHeaders.forEach((h) => {
    if (NUMERIC_COLUMNS.includes(h)) {
      totalsRowData[h] = 0; // placeholder, replaced with formula below
    } else if (h === "Employee Code") {
      totalsRowData[h] = "TOTAL";
    } else {
      totalsRowData[h] = "";
    }
  });

  const totalsRow = sheet.addRow(totalsRowData);

  // Live SUBTOTAL formulas — recalculate on edit, ignore filtered-out rows
  NUMERIC_COLUMNS.forEach((h) => {
    const colIdx = colIndexByHeader.get(h);
    if (!colIdx) return;

    const colLetter = sheet.getColumn(colIdx).letter;
    const range = `${colLetter}${dataStartRow}:${colLetter}${dataEndRow}`;
    const cell = totalsRow.getCell(colIdx);

    // SUBTOTAL(109, ...) = SUM of visible cells only.
    // Change 109 → 9 if you want to sum ALL rows regardless of filters.
    cell.value = { formula: `SUBTOTAL(109,${range})` } as any;
    cell.numFmt = "#,##0.00";
    cell.alignment = { horizontal: "right" };
  });

  // Style every cell in the totals row
  totalsRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFD9E1F2" },
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FF1F4E78" } },
    };
  });

  // Freeze the header row
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  // ---- Write & download ----
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const dateStr = new Date().toISOString().slice(0, 10);

  const filterInfo: string[] = [];
  if (filters.startDate) filterInfo.push(`from-${filters.startDate}`);
  if (filters.endDate) filterInfo.push(`to-${filters.endDate}`);
  if (filters.selectedUser) filterInfo.push(`user-${filters.selectedUser}`);
  if (filters.appliedSearch) filterInfo.push(`search-${filters.appliedSearch}`);

  const filename = `travel_sessions_${filterInfo.length ? filterInfo.join("_") : "all"}_${dateStr}.xlsx`;

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 100);
}

// Legacy export function - Uses GroupedSession which already has status counts
export async function exportTravelSessionsToExcel(
  groupedData: GroupedSession[],
  farmerDataByKey: Record<string, any>,
  filters: ExportFilters = {},
): Promise<void> {
  if (groupedData.length === 0) {
    throw new Error("No grouped sessions to export.");
  }

  const rows: ExportRow[] = groupedData.map((group) => {
    const userDateKey = `${group.userId}-${group.date}`;
    const sessionFarmerData = farmerDataByKey[userDateKey] || [];

    const firstSessionStart = new Date(group.startTime);
    const lastSessionEnd = new Date(group.endTime);
    const totalDuration = Math.round(
      (lastSessionEnd.getTime() - firstSessionStart.getTime()) / 60000,
    );

    // Reimbursable distance (approved sessions only)
    const totalDistanceExcludingFirst = group.reimbursableDistance;
    const reimbursementAmount = (
      (totalDistanceExcludingFirst / 1000) *
      REIMBURSEMENT_RATE_PER_KM
    ).toFixed(2);

    // Total distance & reimbursement across ALL sessions
    const totalDistanceAllSessions = group.sessions.reduce(
      (sum, session) => sum + (session.totalDistance || 0),
      0,
    );
    const totalReimbursementAllSessions = (
      (totalDistanceAllSessions / 1000) *
      REIMBURSEMENT_RATE_PER_KM
    ).toFixed(2);

    const approvedCount = group.approvedSessions || 0;
    const rejectedCount = group.rejectedSessions || 0;
    const pendingCount = group.pendingSessions || 0;

    let totalFarmersMet = 0;
    const sessionDetails: SessionDetail[] = group.sessions.map(
      (session, sessionIndex) => {
        const matchingFarmerData = sessionFarmerData.find(
          (f: any) => f.sessionId === session.sessionId,
        );

        const farmerCount = matchingFarmerData?.farmerData?.count || 0;
        totalFarmersMet += farmerCount;
        const farmers = matchingFarmerData?.farmerData?.data || [];

        const farmerDescriptions = farmers
          .map(
            (farmer: any) =>
              ` ${farmer.farmerName || "Unknown"} - ${farmer.farmerDescription || "No description"}`,
          )
          .join("; ");

        const status = session.finalStatus || "PENDING";

        return {
          sessionNumber: sessionIndex + 1,
          sessionId: session.sessionId,
          sessionStartTime: formatTimeOnly(session.startTime),
          startDescription: session.startDescription || "",
          endDescription: session.endDescription || "",
          sessionEndTime: session.endTime
            ? formatTimeOnly(session.endTime)
            : "Active",
          sessionDistance: (session.totalDistance / 1000).toFixed(2),
          farmersCount: farmerCount,
          farmerDescriptions: farmerDescriptions || "None",
          finalStatus: normalizeStatus(status),
        };
      },
    );

    return {
      "Employee Code": group.employeeCode,
      fullName: group.fullName || "",
      Department: group.sessions[0]?.department || "N/A",
      Role: group.sessions[0]?.role || "N/A",
      "Allocated Area": group.sessions[0]?.allocatedArea || "N/A",
      Date: group.date,
      "Start Time": formatDateTime(group.startTime),
      "End Time": formatDateTime(group.endTime),
      // Real numbers (not strings) so Excel treats them as numeric
      "Payable Distance(km)": Number(
        (totalDistanceExcludingFirst / 1000).toFixed(2),
      ),
      "Payable Amount (₹)": Number(reimbursementAmount),
      "Total Distance (km)": Number(
        (totalDistanceAllSessions / 1000).toFixed(2),
      ),
      "Total Reimbursement (₹)": Number(totalReimbursementAllSessions),
      "Total Sessions": group.totalSessions,
      "Approved Sessions": approvedCount,
      "Rejected Sessions": rejectedCount,
      "Pending Sessions": pendingCount,
      "No. of Events": totalFarmersMet,
      "Duration (minutes)": totalDuration,
      sessionDetails,
    };
  });

  await buildAndDownloadWorkbook(rows, filters);
}

// Fetch all travel sessions from API - accepts userId
async function fetchAllTravelSessionsForExport(
  startDate?: string,
  endDate?: string,
  userId?: string,
): Promise<ApiUserBlock[]> {
  const params: Record<string, string> = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  if (userId) params.userId = userId;

  const response = await API.get<ApiResponse>(
    "/tracking/locationlog/get_all_travel_sessions",
    { params },
  );

  const data = response.data;

  if (!data?.success) {
    throw new Error("Failed to fetch travel sessions for export.");
  }

  const userBlocks: ApiUserBlock[] = [];

  if (data.users?.data && Array.isArray(data.users.data)) {
    data.users.data.forEach((userData) => {
      const user = {
        id: userData.user?.id || 0,
        username: userData.user?.username || "",
        fullName: userData.user?.fullName || "",
        email: userData.user?.email || "",
        employeeCode: userData.user?.employeeCode || "",
        role: userData.user?.role || "N/A",
        departmentName: userData.user?.departmentName || "N/A",
        allocatedArea: userData.user?.allocatedArea || "N/A",
      };

      const sessions = userData.sessions || [];

      if (user.id) {
        userBlocks.push({
          user,
          sessions: sessions.map((session, sIndex) => {
            if (DEBUG_LOG_RAW_SESSION && sIndex === 0) {
              // eslint-disable-next-line no-console
              console.log(
                "[exportTravelSessionsToExcel] raw session keys:",
                Object.keys(session as any),
                session,
              );
            }

            const finalStatus = extractFinalStatus(session);

            return {
              sessionId: session.sessionId || 0,
              user: session.user || user,
              startTime: session.startTime || "",
              startDescription: session.startDescription || "",
              endDescription: session.endDescription || "",
              endTime: session.endTime || null,
              status: session.status || "unknown",
              isActive: session.isActive || false,
              totalDistance: session.totalDistance || 0,
              date: session.date || "",
              durationMinutes: session.durationMinutes || 0,
              farmerData: session.farmerData || { count: 0, data: [] },
              finalStatus: finalStatus,
            };
          }),
        });
      }
    });
  }

  return userBlocks;
}

// Group sessions by user and date
function groupApiSessionsByUserAndDate(userBlocks: ApiUserBlock[]) {
  const groupedMap = new Map<
    string,
    {
      userId: number;
      fullName: string;
      employeeCode: string;
      role: string;
      departmentName: string;
      allocatedArea: string;
      date: string;
      startTime: string;
      endTime: string;
      sessions: ApiTravelSession[];
      approvedCount: number;
      rejectedCount: number;
      pendingCount: number;
      reimbursableDistance: number;
      totalDistanceAllSessions: number;
    }
  >();
  userBlocks.forEach((block) => {
    (block.sessions || []).forEach((session) => {
      if (!session.startTime) return;

      const dateKey = formatDateOnly(session.startTime);
      const groupKey = `${block.user.id}-${dateKey}`;

      const status = normalizeStatus(session.finalStatus);
      const isApproved = status === "APPROVED";
      const isRejected = status === "REJECTED";
      const isPending = status === "PENDING";
      const sessionDistance = session.totalDistance || 0;

      if (!groupedMap.has(groupKey)) {
        groupedMap.set(groupKey, {
          userId: block.user.id,
          fullName: block.user.fullName || "Unknown",
          employeeCode: block.user.employeeCode || "",
          role: session.user?.role || block.user.role || "N/A",
          departmentName:
            session.user?.departmentName || block.user.departmentName || "N/A",
          allocatedArea:
            session.user?.allocatedArea || block.user.allocatedArea || "N/A",
          date: dateKey,
          startTime: session.startTime,
          endTime: session.endTime || session.startTime,
          sessions: [session],
          approvedCount: isApproved ? 1 : 0,
          rejectedCount: isRejected ? 1 : 0,
          pendingCount: isPending ? 1 : 0,
          reimbursableDistance: isApproved ? sessionDistance : 0,
          totalDistanceAllSessions: sessionDistance,
        });
      } else {
        const g = groupedMap.get(groupKey)!;
        g.sessions.push(session);

        if (isApproved) g.approvedCount += 1;
        if (isRejected) g.rejectedCount += 1;
        if (isPending) g.pendingCount += 1;
        if (isApproved) {
          g.reimbursableDistance += sessionDistance;
        }
        g.totalDistanceAllSessions += sessionDistance;

        if (new Date(session.startTime) < new Date(g.startTime)) {
          g.startTime = session.startTime;
        }
        const sessionEndTime = session.endTime || session.startTime;
        if (new Date(sessionEndTime) > new Date(g.endTime)) {
          g.endTime = sessionEndTime;
        }
      }
    });
  });

  return Array.from(groupedMap.values());
}

// Build rows from API data
function buildRowsFromApiData(
  userBlocks: ApiUserBlock[],
  filters: Pick<ExportFilters, "appliedSearch"> = {},
): ExportRow[] {
  let filteredBlocks = userBlocks;

  if (filters.appliedSearch) {
    const query = filters.appliedSearch.toLowerCase();
    filteredBlocks = filteredBlocks.filter(
      (b) =>
        (b.user.fullName || "").toLowerCase().includes(query) ||
        (b.user.employeeCode || "").toLowerCase().includes(query),
    );
  }

  if (filteredBlocks.length === 0) {
    return [];
  }

  const groups = groupApiSessionsByUserAndDate(filteredBlocks);

  return groups.map((group) => {
    const sortedSessions = [...group.sessions]
      .filter((s) => s && s.startTime)
      .sort(
        (a, b) =>
          new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
      );

    if (sortedSessions.length === 0) {
      return {
        "Employee Code": group.employeeCode,
        fullName: group.fullName,
        Department: group.departmentName,
        Role: group.role,
        "Allocated Area": group.allocatedArea,
        Date: group.date,
        "Payable Distance(km)": 0,
        "Payable Amount (₹)": 0,
        "Total Distance (km)": 0,
        "Total Reimbursement (₹)": 0,
        "Start Time": "N/A",
        "End Time": "N/A",
        "Total Sessions": 0,
        "Approved Sessions": 0,
        "Rejected Sessions": 0,
        "Pending Sessions": 0,
        "No. of Events": 0,
        "Duration (minutes)": 0,
        sessionDetails: [],
      };
    }

    const totalDistanceExcludingFirst = group.reimbursableDistance;
    const reimbursementAmount = (
      (totalDistanceExcludingFirst / 1000) *
      REIMBURSEMENT_RATE_PER_KM
    ).toFixed(2);

    const totalReimbursementAllSessions = (
      (group.totalDistanceAllSessions / 1000) *
      REIMBURSEMENT_RATE_PER_KM
    ).toFixed(2);

    const firstSessionStart = new Date(group.startTime);
    const lastSessionEnd = new Date(group.endTime);
    const totalDuration = Math.round(
      (lastSessionEnd.getTime() - firstSessionStart.getTime()) / 60000,
    );

    const approvedCount = group.approvedCount;
    const rejectedCount = group.rejectedCount;
    const pendingCount = group.pendingCount;

    let totalFarmersMet = 0;
    const sessionDetails: SessionDetail[] = sortedSessions.map(
      (session, sessionIndex) => {
        const farmerCount = session.farmerData?.count || 0;
        totalFarmersMet += farmerCount;
        const farmers = session.farmerData?.data || [];

        const farmerDescriptions = farmers
          .map(
            (farmer) =>
              ` ${farmer.farmerName || "Unknown"} - ${farmer.farmerDescription || "No description"}`,
          )
          .join("; ");

        const status = normalizeStatus(session.finalStatus);

        return {
          sessionNumber: sessionIndex + 1,
          sessionId: session.sessionId || 0,
          sessionStartTime: session.startTime
            ? formatTimeOnly(session.startTime)
            : "N/A",
          startDescription: session.startDescription || "",
          endDescription: session.endDescription || "",
          sessionEndTime: session.endTime
            ? formatTimeOnly(session.endTime)
            : "Active",
          sessionDistance: session.totalDistance
            ? (session.totalDistance / 1000).toFixed(2)
            : "0.00",
          farmersCount: farmerCount,
          farmerDescriptions: farmerDescriptions || "None",
          finalStatus: status,
        };
      },
    );

    return {
      "Employee Code": group.employeeCode,
      fullName: group.fullName,
      Department: group.departmentName,
      Role: group.role,
      "Allocated Area": group.allocatedArea,
      Date: group.date,
      // Real numbers (not strings) so Excel treats them as numeric
      "Payable Distance(km)": Number(
        (totalDistanceExcludingFirst / 1000).toFixed(2),
      ),
      "Payable Amount (₹)": Number(reimbursementAmount),
      "Total Distance (km)": Number(
        (group.totalDistanceAllSessions / 1000).toFixed(2),
      ),
      "Total Reimbursement (₹)": Number(totalReimbursementAllSessions),
      "Start Time": formatDateTime(group.startTime),
      "End Time": formatDateTime(group.endTime),
      "Total Sessions": sortedSessions.length,
      "Approved Sessions": approvedCount,
      "Rejected Sessions": rejectedCount,
      "Pending Sessions": pendingCount,
      "No. of Events": totalFarmersMet,
      "Duration (minutes)": totalDuration,
      sessionDetails,
    };
  });
}

// Main export function - passes selectedUser to API
export async function exportAllTravelSessionsFromAPI(
  startDate: string,
  endDate: string,
  filters: ExportFilters = {},
): Promise<void> {
  if (!startDate || !endDate) {
    throw new Error(
      "Please select both a start date and an end date before exporting.",
    );
  }

  const userBlocks = await fetchAllTravelSessionsForExport(
    startDate,
    endDate,
    filters.selectedUser,
  );

  if (userBlocks.length === 0) {
    throw new Error("No travel sessions found for the selected date range.");
  }

  const rows = buildRowsFromApiData(userBlocks, {
    appliedSearch: filters.appliedSearch,
  });

  if (rows.length === 0) {
    throw new Error("No travel sessions found with the current filters.");
  }

  await buildAndDownloadWorkbook(rows, { startDate, endDate, ...filters });
}
