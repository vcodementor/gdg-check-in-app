"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  PackageCheck,
  RefreshCw,
  Ticket,
  UserCheck,
} from "lucide-react";
import { AppShell } from "../../../components/AppShell";
import { createClient } from "@/utils/supabase/client";

type Desk = { desk_id: number; name: string; active: boolean };
type Attendee = {
  id: number;
  order_id: string | null;
  ticket_id: string;
  name: string;
  email: string | null;
  ticket_type: string | null;
  assigned_desk: number | null;
  status: string;
  checked_in_at: string | null;
  completed_at: string | null;
};

const BRAND_ACCENTS = [
  { fill: "var(--blue)", soft: "var(--pastel-blue)" },
  { fill: "var(--green)", soft: "var(--pastel-green)" },
  { fill: "var(--yellow)", soft: "var(--pastel-yellow)" },
  { fill: "var(--red)", soft: "var(--pastel-red)" },
] as const;

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";
}

function getTicketPillStyle(ticketType: string | null) {
  const value = (ticketType ?? "").toLowerCase();
  if (value.includes("vip") || value.includes("all")) {
    return { background: "var(--pastel-green)", color: "var(--ink)" };
  }
  if (value.includes("speak")) {
    return { background: "var(--pastel-red)", color: "var(--ink)" };
  }
  if (value.includes("staff") || value.includes("org")) {
    return { background: "var(--pastel-yellow)", color: "var(--ink)" };
  }
  return { background: "var(--pastel-blue)", color: "var(--ink)" };
}

export default function DashboardPage() {
  const [desks, setDesks] = useState<Desk[]>([]);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [selectedDesk, setSelectedDesk] = useState("all");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const supabase = createClient();
      const [{ data: deskRows }, { data: attendeeRows }] = await Promise.all([
        supabase.from("desks").select("desk_id,name,active").eq("active", true).order("desk_id"),
        supabase
          .from("attendees")
          .select("id,order_id,name,email,ticket_type,assigned_desk,status,checked_in_at,completed_at")
          .order("checked_in_at", { ascending: false })
          .limit(5000),
      ]);
      setDesks((deskRows as Desk[]) ?? []);
      const normalized = ((attendeeRows as Omit<Attendee, "ticket_id">[]) ?? []).map((attendee) => ({
        ...attendee,
        ticket_id: attendee.order_id ?? String(attendee.id),
      }));
      setAttendees(normalized);
      setUpdatedAt(new Date());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const startTimer = window.setTimeout(() => {
      void load();
    }, 0);
    const supabase = createClient();
    const channel = supabase
      .channel("dashboard-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "attendees" }, () => void load())
      .subscribe();
    const timer = window.setInterval(() => void load(), 15000);
    return () => {
      window.clearTimeout(startTimer);
      void supabase.removeChannel(channel);
      window.clearInterval(timer);
    };
  }, [load]);

  const filtered = useMemo(
    () =>
      selectedDesk === "all"
        ? attendees
        : attendees.filter((attendee) => String(attendee.assigned_desk) === selectedDesk),
    [attendees, selectedDesk]
  );

  const totalRegistered = filtered.length;
  const checkIns = filtered.filter(
    (attendee) => attendee.status === "checked_in" || attendee.status === "completed"
  ).length;
  const awaitingDesk = filtered.filter((attendee) => attendee.status === "checked_in").length;
  const onTheWay = filtered.filter((attendee) => attendee.status === "not_arrived").length;
  const collected = filtered.filter((attendee) => attendee.status === "completed").length;
  const recent = filtered.filter((attendee) => attendee.checked_in_at).slice(0, 8);
  const deskName =
    selectedDesk === "all"
      ? "All desks"
      : desks.find((desk) => String(desk.desk_id) === selectedDesk)?.name ?? "Selected desk";

  const arrivalPct = totalRegistered ? Math.round((checkIns / totalRegistered) * 100) : 0;
  const collectedPct = totalRegistered ? Math.round((collected / totalRegistered) * 100) : 0;
  const awaitingPct = totalRegistered ? Math.round((awaitingDesk / totalRegistered) * 100) : 0;

  const hourlyCheckIns = useMemo(() => {
    const buckets = new Map<number, { hour: number; label: string; count: number }>();
    for (const attendee of filtered) {
      if (!attendee.checked_in_at) continue;
      const date = new Date(attendee.checked_in_at);
      if (Number.isNaN(date.getTime())) continue;
      const hour = date.getHours();
      const existing = buckets.get(hour);
      if (existing) {
        existing.count += 1;
      } else {
        const displayHour = hour % 12 || 12;
        const suffix = hour >= 12 ? "PM" : "AM";
        buckets.set(hour, { hour, label: `${displayHour} ${suffix}`, count: 1 });
      }
    }
    return Array.from(buckets.values()).sort((a, b) => a.hour - b.hour);
  }, [filtered]);

  const maxHourlyCount = Math.max(1, ...hourlyCheckIns.map((bucket) => bucket.count));

  const deskBreakdown = useMemo(() => {
    return desks.map((desk, index) => {
      const deskAttendees = attendees.filter((attendee) => attendee.assigned_desk === desk.desk_id);
      const checkedInCount = deskAttendees.filter(
        (attendee) => attendee.status === "checked_in" || attendee.status === "completed"
      ).length;
      const queueCount = deskAttendees.filter((attendee) => attendee.status === "checked_in").length;
      const doneCount = deskAttendees.filter((attendee) => attendee.status === "completed").length;
      return {
        desk,
        total: deskAttendees.length,
        checkedInCount,
        queueCount,
        doneCount,
        accent: BRAND_ACCENTS[index % BRAND_ACCENTS.length],
      };
    });
  }, [attendees, desks]);

  const maxDeskTotal = Math.max(1, ...deskBreakdown.map((item) => item.total));

  const ticketBreakdown = useMemo(() => {
    const map = new Map<string, { type: string; total: number; checkedIn: number }>();
    for (const attendee of filtered) {
      const label = attendee.ticket_type?.trim() || "General";
      const entry = map.get(label) ?? { type: label, total: 0, checkedIn: 0 };
      entry.total += 1;
      if (attendee.status === "checked_in" || attendee.status === "completed") {
        entry.checkedIn += 1;
      }
      map.set(label, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filtered]);

  function exportCsv() {
    const header = ["Ticket ID", "Name", "Email", "Ticket Type", "Status", "Checked In At", "Desk"];
    const rows = filtered.map((attendee) => [
      attendee.ticket_id,
      attendee.name,
      attendee.email ?? "",
      attendee.ticket_type ?? "",
      attendee.status,
      attendee.checked_in_at ?? "",
      desks.find((desk) => desk.desk_id === attendee.assigned_desk)?.name ?? "",
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "attendee-checkin-report.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell>
      <div className="content">
        <section className="dash-hero">
          <div className="dash-hero-copy">
            <div className="dash-brand-pills" aria-hidden="true">
              <span style={{ background: "var(--blue)" }} />
              <span style={{ background: "var(--red)" }} />
              <span style={{ background: "var(--yellow)" }} />
              <span style={{ background: "var(--green)" }} />
            </div>
            <p className="eyebrow">Live overview · #GDGCloudToronto</p>
            <h1>Check-in dashboard</h1>
            <p className="dash-hero-meta">
              <span className="dash-live-badge">
                <i />
                Live sync
              </span>
              <span>Updated {updatedAt ? updatedAt.toLocaleTimeString() : "just now"}</span>
              <span>· {totalRegistered} registered</span>
            </p>
          </div>

          <div className="dash-hero-actions">
            <select
              className="desk-config-select"
              value={selectedDesk}
              onChange={(event) => setSelectedDesk(event.target.value)}
              aria-label="Filter dashboard by desk"
            >
              <option value="all">All desks</option>
              {desks.map((desk) => (
                <option key={desk.desk_id} value={desk.desk_id}>
                  {desk.name}
                </option>
              ))}
            </select>
            <button className="button" type="button" onClick={() => void load()} disabled={refreshing}>
              <RefreshCw size={16} className={refreshing ? "dash-spin" : undefined} />
              Refresh
            </button>
            <button className="button primary" type="button" onClick={exportCsv}>
              <Download size={16} />
              Export
            </button>
          </div>
        </section>

        <div className="dash-filter-strip" role="tablist" aria-label="Quick desk filter">
          <button
            type="button"
            role="tab"
            aria-selected={selectedDesk === "all"}
            className={`dash-chip ${selectedDesk === "all" ? "active" : ""}`}
            onClick={() => setSelectedDesk("all")}
          >
            All desks <span>{attendees.length}</span>
          </button>
          {deskBreakdown.map(({ desk, total, accent }) => {
            const isActive = selectedDesk === String(desk.desk_id);
            return (
              <button
                key={desk.desk_id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`dash-chip ${isActive ? "active" : ""}`}
                style={isActive ? { background: accent.soft, borderColor: accent.fill } : undefined}
                onClick={() => setSelectedDesk(String(desk.desk_id))}
              >
                <i style={{ background: accent.fill }} />
                {desk.name} <span>{total}</span>
              </button>
            );
          })}
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-head">
              <small>Total Check-Ins</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--blue)" }}>
                <UserCheck size={16} />
              </span>
            </div>
            <strong>{checkIns}</strong>
            <em>{deskName} · {arrivalPct}%</em>
          </div>

          <div className="stat-card">
            <div className="stat-card-head">
              <small>On the way</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--green)" }}>
                <Clock size={16} />
              </span>
            </div>
            <strong>{onTheWay}</strong>
            <em>{awaitingDesk} in desk queue</em>
          </div>

          <div className="stat-card">
            <div className="stat-card-head">
              <small>Collected</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--yellow)" }}>
                <PackageCheck size={16} />
              </span>
            </div>
            <strong>{collected}</strong>
            <em>{collectedPct}% completed</em>
          </div>

          <div className="stat-card">
            <div className="stat-card-head">
              <small>Desk Number</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--red)" }}>
                <Building2 size={16} />
              </span>
            </div>
            <strong>{selectedDesk === "all" ? "—" : selectedDesk}</strong>
            <em>{selectedDesk === "all" ? `${desks.length} active desks` : deskName}</em>
          </div>
        </div>

        <section className="panel dash-progress-panel" aria-label="Check-in funnel progress">
          <div className="dash-progress-head">
            <div>
              <h2>Event Check-In Funnel</h2>
              <small>{checkIns} of {totalRegistered} attendees checked in ({arrivalPct}%)</small>
            </div>
            <div className="dash-legend">
              <span><i style={{ background: "var(--green)" }} />Collected ({collected})</span>
              <span><i style={{ background: "var(--yellow)" }} />At desk ({awaitingDesk})</span>
              <span><i style={{ background: "#d6d6d6" }} />Not arrived ({onTheWay})</span>
            </div>
          </div>
          <div className="dash-progress-track">
            <div
              className="dash-progress-seg"
              style={{ width: `${collectedPct}%`, background: "var(--green-2)" }}
              title={`Collected: ${collected}`}
            />
            <div
              className="dash-progress-seg"
              style={{ width: `${awaitingPct}%`, background: "var(--yellow-2)" }}
              title={`Awaiting collection: ${awaitingDesk}`}
            />
          </div>
        </section>

        <div className="dashboard-grid" style={{ marginBottom: 16 }}>
          <section className="panel">
            <div className="panel-head">
              <div className="dash-panel-title">
                <BarChart3 size={18} />
                <h2>Check-Ins by Hour</h2>
              </div>
              <small>{hourlyCheckIns.length ? `${checkIns} arrivals` : "Waiting for scans"}</small>
            </div>
            {hourlyCheckIns.length ? (
              <div className="dash-hourly-chart" role="img" aria-label="Hourly check-in volume">
                {hourlyCheckIns.map((bucket, index) => {
                  const pct = Math.max(12, Math.round((bucket.count / maxHourlyCount) * 100));
                  const accent = BRAND_ACCENTS[index % BRAND_ACCENTS.length];
                  return (
                    <div key={bucket.hour} className="dash-hour-col">
                      <span className="dash-hour-val">{bucket.count}</span>
                      <div className="dash-hour-bar-wrap">
                        <div
                          className="dash-hour-bar"
                          style={{ height: `${pct}%`, background: accent.soft, borderColor: accent.fill }}
                        />
                      </div>
                      <small>{bucket.label}</small>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="dash-empty-box">
                <p>No check-ins recorded yet for {deskName.toLowerCase()}.</p>
                <small>Hourly arrival bars will appear as soon as QR scans start.</small>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <div className="dash-panel-title">
                <Building2 size={18} />
                <h2>Desk Load &amp; Queues</h2>
              </div>
              <small>Click a desk to filter</small>
            </div>
            <div className="dash-desk-list">
              {deskBreakdown.length ? (
                deskBreakdown.map(({ desk, total, checkedInCount, queueCount, doneCount, accent }) => {
                  const widthPct = Math.round((total / maxDeskTotal) * 100);
                  const active = selectedDesk === String(desk.desk_id);
                  return (
                    <button
                      key={desk.desk_id}
                      type="button"
                      className={`dash-desk-row ${active ? "active" : ""}`}
                      onClick={() => setSelectedDesk(active ? "all" : String(desk.desk_id))}
                    >
                      <div className="dash-desk-row-top">
                        <strong>
                          <i style={{ background: accent.fill }} />
                          {desk.name}
                        </strong>
                        <span
                          className="status-pill"
                          style={{
                            background: queueCount > 0 ? "var(--pastel-yellow)" : "var(--pastel-green)",
                          }}
                        >
                          {queueCount} in queue
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ width: `${Math.max(widthPct, total ? 6 : 0)}%`, background: accent.fill }}
                        />
                      </div>
                      <small className="dash-desk-sub">
                        {checkedInCount}/{total} checked in · {doneCount} collected
                      </small>
                    </button>
                  );
                })
              ) : (
                <p style={{ color: "#777", padding: "12px 0" }}>No active desks configured.</p>
              )}
            </div>
          </section>
        </div>

        <div className="dashboard-grid dash-bottom-grid">
          <section className="panel">
            <div className="panel-head">
              <div className="dash-panel-title">
                <Activity size={18} />
                <h2>Recent Check-Ins</h2>
              </div>
              <small>
                <span className="connection">
                  <i />
                  Live
                </span>
              </small>
            </div>
            {recent.length ? (
              recent.map((attendee, index) => {
                const desk = desks.find((item) => item.desk_id === attendee.assigned_desk);
                const accent = BRAND_ACCENTS[index % BRAND_ACCENTS.length];
                return (
                  <div className="activity-row dash-activity-row" key={attendee.ticket_id}>
                    <div
                      className="dash-avatar"
                      style={{ background: accent.soft, borderColor: accent.fill }}
                    >
                      {getInitials(attendee.name)}
                    </div>
                    <div className="dash-activity-body">
                      <div className="dash-activity-top">
                        <strong>{attendee.name}</strong>
                        <span
                          className={`status-pill ${attendee.status === "completed" ? "" : "yellow"}`}
                        >
                          {attendee.status === "completed" ? (
                            <>
                              <CheckCircle2 size={12} style={{ marginRight: 4 }} />
                              Collected
                            </>
                          ) : (
                            "On the way"
                          )}
                        </span>
                      </div>
                      <small>
                        {attendee.email ?? "Attendee"} · {attendee.ticket_type ?? "Ticket"} ·{" "}
                        {desk?.name ?? "Help Desk"}
                      </small>
                      <time>
                        {attendee.checked_in_at
                          ? new Date(attendee.checked_in_at).toLocaleTimeString()
                          : ""}
                      </time>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="dash-empty-box">
                <p>No check-ins yet for this desk.</p>
                <small>Scanned attendees will stream in here automatically.</small>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <div className="dash-panel-title">
                <Ticket size={18} />
                <h2>By Ticket Type</h2>
              </div>
              <small>{ticketBreakdown.length} categories</small>
            </div>
            {ticketBreakdown.length ? (
              <div className="dash-ticket-list">
                {ticketBreakdown.map((item) => {
                  const pct = item.total ? Math.round((item.checkedIn / item.total) * 100) : 0;
                  const pillStyle = getTicketPillStyle(item.type);
                  return (
                    <div key={item.type} className="dash-ticket-row">
                      <div className="dash-ticket-top">
                        <span className="dash-ticket-pill" style={pillStyle}>
                          {item.type}
                        </span>
                        <strong>
                          {item.checkedIn} / {item.total}
                        </strong>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ width: `${pct}%`, background: pillStyle.background }}
                        />
                      </div>
                      <small>{pct}% checked in</small>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p style={{ color: "#777", padding: "12px 0" }}>No attendee tickets loaded.</p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}