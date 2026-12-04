"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { AppShell } from "../../../components/AppShell";
import { createClient } from "@/utils/supabase/client";

type Desk = { desk_id: number; name: string; active: boolean };
type Attendee = { ticket_id: string; name: string; email: string | null; ticket_type: string | null; assigned_desk: number | null; status: string; checked_in_at: string | null; completed_at: string | null };

export default function DashboardPage() {
  const [desks, setDesks] = useState<Desk[]>([]);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [selectedDesk, setSelectedDesk] = useState("all");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  async function load() {
    const supabase = createClient();
    const [{ data: deskRows }, { data: attendeeRows }] = await Promise.all([
      supabase.from("desks").select("desk_id,name,active").eq("active", true).order("desk_id"),
      supabase.from("attendees").select("ticket_id,name,email,ticket_type,assigned_desk,status,checked_in_at,completed_at").order("checked_in_at", { ascending: false }).limit(5000),
    ]);
    setDesks((deskRows as Desk[]) ?? []);
    setAttendees((attendeeRows as Attendee[]) ?? []);
    setUpdatedAt(new Date());
  }

  useEffect(() => {
    void load();
    const supabase = createClient();
    const channel = supabase.channel("dashboard-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "attendees" }, () => void load())
      .subscribe();
    const timer = window.setInterval(() => void load(), 15000);
    return () => { void supabase.removeChannel(channel); window.clearInterval(timer); };
  }, []);

  const filtered = useMemo(() => selectedDesk === "all"
    ? attendees
    : attendees.filter((attendee) => String(attendee.assigned_desk) === selectedDesk), [attendees, selectedDesk]);
  const checkIns = filtered.filter((attendee) => attendee.status === "checked_in" || attendee.status === "completed").length;
  const onTheWay = filtered.filter((attendee) => attendee.status === "not_arrived").length;
  const collected = filtered.filter((attendee) => attendee.status === "completed").length;
  const recent = filtered.filter((attendee) => attendee.checked_in_at).slice(0, 8);
  const deskName = selectedDesk === "all" ? "All desks" : desks.find((desk) => String(desk.desk_id) === selectedDesk)?.name ?? "Selected desk";

  function exportCsv() {
    const header = ["Ticket ID", "Name", "Email", "Ticket Type", "Status", "Checked In At", "Desk"];
    const rows = filtered.map((attendee) => [attendee.ticket_id, attendee.name, attendee.email ?? "", attendee.ticket_type ?? "", attendee.status, attendee.checked_in_at ?? "", desks.find((desk) => desk.desk_id === attendee.assigned_desk)?.name ?? ""]);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "attendee-checkin-report.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  return (
    <AppShell>
      <div className="content">
        <div className="page-heading">
          <div><p className="eyebrow">Live overview</p><h1>Check-in dashboard</h1><p>Updated {updatedAt?.toLocaleTimeString()}</p></div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <select className="desk-config-select" value={selectedDesk} onChange={(event) => setSelectedDesk(event.target.value)} aria-label="Filter dashboard by desk">
              <option value="all">All desks</option>{desks.map((desk) => <option key={desk.desk_id} value={desk.desk_id}>{desk.name}</option>)}
            </select>
            <button className="button" onClick={() => void load()}><RefreshCw size={16}/>Refresh</button>
            <button className="button primary" onClick={exportCsv}><Download size={16}/>Export</button>
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-card"><small>Total Check-Ins</small><strong>{checkIns}</strong><em>{deskName}</em></div>
          <div className="stat-card"><small>On the way</small><strong>{onTheWay}</strong></div>
          <div className="stat-card"><small>Collected</small><strong>{collected}</strong></div>
          <div className="stat-card"><small>Desk Number</small><strong>{selectedDesk === "all" ? "—" : selectedDesk}</strong></div>
        </div>

        <section className="panel">
          <div className="panel-head"><h2>Recent Check-Ins</h2><small><span className="connection"><i/>Live</span></small></div>
          {recent.length ? recent.map((attendee) => {
            const desk = desks.find((item) => item.desk_id === attendee.assigned_desk);
            return <div className="activity-row" key={attendee.ticket_id}><i/><p><strong>{attendee.name}</strong><br/><small>{attendee.email ?? "Attendee"} · {attendee.ticket_type ?? "Ticket"} · {desk?.name ?? "Help Desk"}</small><time>{attendee.checked_in_at ? new Date(attendee.checked_in_at).toLocaleTimeString() : ""}</time></p></div>;
          }) : <p style={{ color: "#777", padding: "12px 0" }}>No check-ins yet for this desk.</p>}
        </section>
      </div>
    </AppShell>
  );
}
