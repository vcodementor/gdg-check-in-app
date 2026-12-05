"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Clock, PackageCheck, Search, UserCheck } from "lucide-react";
import { AppShell } from "../../../components/AppShell";
import { createClient } from "@/utils/supabase/client";

type Desk = { desk_id: number; name: string };
type Attendee = {
  ticket_id: string;
  name: string;
  email: string | null;
  company: string | null;
  ticket_type: string | null;
  swag_size: string | null;
  assigned_desk: number | null;
  status: string;
  id_collected: boolean;
  swag_collected: boolean;
  checked_in_at: string | null;
  completed_at: string | null;
  phone: string | null;
};

function getTicketChipStyle(ticketType: string | null) {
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

export default function DeskPage() {
  const [desks, setDesks] = useState<Desk[]>([]);
  const [selectedDeskId, setSelectedDeskId] = useState<number | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [selected, setSelected] = useState<Attendee | null>(null);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const loadAttendees = useCallback(async (deskId: number, queryText: string) => {
    const term = queryText.trim();
    const url = term
      ? `/api/attendees/search?desk_id=${deskId}&q=${encodeURIComponent(term)}&limit=5000`
      : `/api/attendees/search?desk_id=${deskId}&limit=5000`;

    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      setAttendees([]);
      return;
    }

    const payload = await response.json() as { attendees?: Attendee[] };
    const onTheWay = (payload.attendees ?? []).filter((attendee) => attendee.status === "checked_in");
    setAttendees(onTheWay);
    setSelected((current) => {
      if (!current) return null;
      return onTheWay.some((attendee) => attendee.ticket_id === current.ticket_id) ? current : null;
    });
  }, []);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [{ data: staff }, { data: deskRows }] = await Promise.all([
      supabase.auth.getUser().then(async ({ data: auth }) => ({
        data: auth.user ? (await supabase.from("staff").select("desk_id").eq("user_id", auth.user.id).maybeSingle()).data : null,
      })),
      supabase.from("desks").select("desk_id,name").eq("active", true).order("desk_id"),
    ]);
    const availableDesks = (deskRows as Desk[]) ?? [];
    setDesks(availableDesks);

    setSelectedDeskId((current) => {
      if (current !== null) return current;
      const staffDesk = staff?.desk_id ? Number(staff.desk_id) : null;
      return staffDesk && availableDesks.some((desk) => desk.desk_id === staffDesk)
        ? staffDesk
        : availableDesks[0]?.desk_id ?? null;
    });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!selectedDeskId) return;
    const supabase = createClient();
    const timer = window.setTimeout(() => { void loadAttendees(selectedDeskId, search); }, 0);

    const channel = supabase.channel(`desk-${selectedDeskId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendees" }, () => {
        void loadAttendees(selectedDeskId, search);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [selectedDeskId, search, loadAttendees]);

  useEffect(() => {
    if (search.trim()) return;
    setSelected(null);
    setMessage("");
  }, [search]);

  useEffect(() => {
    setSearch("");
    setSelected(null);
    setMessage("");
  }, [selectedDeskId]);

  async function updateCollection(field: "id_collected" | "swag_collected", value: boolean) {
    if (!selected) return;
    setSaving(true);
    setMessage("");
    const supabase = createClient();
    const update: Record<string, unknown> = { [field]: value, updated_at: new Date().toISOString() };
    const nextId = field === "id_collected" ? value : selected.id_collected;
    const nextSwag = field === "swag_collected" ? value : selected.swag_collected;
    if (nextId && nextSwag) {
      update.status = "completed";
      update.completed_at = selected.completed_at ?? new Date().toISOString();
    } else if (selected.status === "completed") {
      update.status = "checked_in";
      update.completed_at = null;
    }

    const { error } = await supabase.from("attendees").update(update).eq("ticket_id", selected.ticket_id);
    if (error) { setMessage(error.message); setSaving(false); return; }

    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("activity_log").insert({
      ticket_id: selected.ticket_id,
      staff_id: user?.id ?? null,
      action: nextId && nextSwag ? "completed" : field,
      details: { id_collected: nextId, swag_collected: nextSwag, desk_id: selectedDeskId },
    });

    const updated = { ...selected, [field]: value, status: String(update.status ?? selected.status), completed_at: update.completed_at as string | null ?? selected.completed_at };
    setSelected(updated);
    setAttendees((current) => current.map((attendee) => attendee.ticket_id === updated.ticket_id ? updated : attendee));
    setMessage(nextId && nextSwag ? "Collected — attendee marked complete." : "Collection updated.");
    setSaving(false);
  }

  const stats = useMemo(() => {
    const totalCheckIns = attendees.filter((attendee) => attendee.status === "checked_in" || attendee.status === "completed").length;
    const onTheWay = attendees.filter((attendee) => attendee.status === "checked_in").length;
    const collected = attendees.filter((attendee) => attendee.status === "completed").length;
    return { totalCheckIns, onTheWay, collected };
  }, [attendees]);

  const selectedDesk = desks.find((desk) => desk.desk_id === selectedDeskId);

  return (
    <AppShell>
      <div className="desk-layout">
        <section className="dash-hero">
          <div className="dash-hero-copy">
            <div className="dash-brand-pills" aria-hidden="true">
              <span style={{ background: "var(--blue)" }} />
              <span style={{ background: "var(--red)" }} />
              <span style={{ background: "var(--yellow)" }} />
              <span style={{ background: "var(--green)" }} />
            </div>
            <p className="eyebrow">Your station · #GDGCloudToronto</p>
            <h1>{selectedDesk?.name ?? "Desk"}</h1>
            <p className="dash-hero-meta">
              <span className="dash-live-badge">
                <i />
                Live queue
              </span>
              <span>{attendees.length} awaiting collection</span>
            </p>
          </div>
          <div className="desk-config-row">
            <label htmlFor="desk-selector"><strong>Desk</strong></label>
            <select id="desk-selector" className="desk-config-select" value={selectedDeskId ?? ""} onChange={(event) => setSelectedDeskId(Number(event.target.value))} aria-label="Select desk">
              {desks.map((desk) => <option key={desk.desk_id} value={desk.desk_id}>{desk.name}</option>)}
            </select>
          </div>
        </section>

        <div className="stats-grid desk-stats-grid" style={{ marginBottom: 16 }}>
          <div className="stat-card desk-stat-card">
            <div className="stat-card-head">
              <small>Total Check-Ins</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--blue)" }}><UserCheck size={16} /></span>
            </div>
            <strong>{stats.totalCheckIns}</strong>
            <em>{selectedDesk?.name ?? "Desk"}</em>
          </div>
          <div className="stat-card desk-stat-card">
            <div className="stat-card-head">
              <small>On the way</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--green)" }}><Clock size={16} /></span>
            </div>
            <strong>{stats.onTheWay}</strong>
            <em>Awaiting collection</em>
          </div>
          <div className="stat-card desk-stat-card">
            <div className="stat-card-head">
              <small>Collected</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--yellow)" }}><PackageCheck size={16} /></span>
            </div>
            <strong>{stats.collected}</strong>
            <em>Completed handover</em>
          </div>
          <div className="stat-card desk-stat-card">
            <div className="stat-card-head">
              <small>Desk Number</small>
              <span className="stat-icon" style={{ background: "white", color: "var(--red)" }}><Building2 size={16} /></span>
            </div>
            <strong>{selectedDeskId ?? "-"}</strong>
            <em>{selectedDesk?.name ?? "Desk"}</em>
          </div>
        </div>

        <div className="queue-grid">
          <div>
            <div className="search-box" style={{ marginBottom: 12 }}>
              <Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ticket ID, name or email"/>
            </div>
            <section className="panel" style={{ padding: 0 }}>
              <div className="panel-head" style={{ padding: "14px 16px 0" }}><h2>Desk attendees</h2><small>{attendees.length} records</small></div>
              <div className="desk-cards-wrap">
                {attendees.map((attendee) => {
                  const isSelected = selected?.ticket_id === attendee.ticket_id;
                  const initials = attendee.name.trim().split(/\s+/).map((p) => p[0] ?? "").join("").slice(0, 2).toUpperCase() || "?";
                  return (
                    <article
                      key={attendee.ticket_id}
                      className={`desk-attendee-card ${isSelected ? "selected" : ""}`}
                    >
                      <div className="desk-attendee-top">
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div className="dash-avatar" style={{ background: isSelected ? "white" : "var(--pastel-blue)", borderColor: "var(--blue)" }}>
                            {initials}
                          </div>
                          <div>
                            <strong>{attendee.name}</strong>
                            <small>#{attendee.ticket_id}</small>
                          </div>
                        </div>
                        <div className="desk-card-badges">
                          <span className="desk-mini-chip" style={getTicketChipStyle(attendee.ticket_type)}>
                            {attendee.ticket_type ?? "Attendee"}
                          </span>
                          <span className={`status-pill ${attendee.status === "not_arrived" ? "grey" : attendee.status === "checked_in" ? "yellow" : ""}`}>
                            {attendee.status === "checked_in" ? "On the way" : attendee.status === "completed" ? "Collected" : attendee.status.replace("_", " ")}
                          </span>
                        </div>
                      </div>
                      <div className="desk-handover-chips">
                        <span className={`desk-mini-chip ${attendee.id_collected ? "done" : ""}`}>
                          ID {attendee.id_collected ? "✓" : "○"}
                        </span>
                        <span className={`desk-mini-chip ${attendee.swag_collected ? "done" : ""}`}>
                          Swag {attendee.swag_collected ? "✓" : "○"}
                        </span>
                        <span className="desk-mini-chip">
                          {attendee.checked_in_at ? new Date(attendee.checked_in_at).toLocaleTimeString() : "-"}
                        </span>
                      </div>
                      <button className="button" style={{ height: 36, padding: "0 12px" }} onClick={() => { setSelected(attendee); setMessage(""); }}>
                        {isSelected ? "Viewing details" : "Open details"}
                      </button>
                    </article>
                  );
                })}
              </div>
              {!attendees.length ? <div className="attendee-row" style={{ margin: 12 }}><div><strong>No attendees found</strong><small>Try another search or wait for new check-ins.</small></div></div> : null}
            </section>
          </div>

          <aside className="detail-panel">
            {selected ? (
              <>
                <div className="desk-selected-hero">
                  <div className="desk-detail-head">
                    <p className="eyebrow" style={{ margin: 0 }}>Selected attendee</p>
                    <span className="type-pill" style={getTicketChipStyle(selected.ticket_type)}>
                      {selected.ticket_type ?? "Attendee"}
                    </span>
                  </div>
                  <h2 style={{ margin: "8px 0 2px" }}>{selected.name}</h2>
                  <p style={{ margin: 0 }}><small>{selected.email ?? "No email"} · #{selected.ticket_id}</small></p>
                </div>
                <div className="toggle-card" style={{ background: "var(--pastel-blue)" }}>
                  <div><strong>Status</strong><br/></div>
                  <span className="status-pill">{selected.status === "completed" ? "Collected" : "On the way"}</span>
                </div>
                <div className="toggle-card"><div><strong>Badge ID collected</strong><br/></div><button onClick={() => void updateCollection("id_collected", !selected.id_collected)} className={`toggle ${selected.id_collected ? "on" : ""}`} aria-label="Toggle ID collected"><i/></button></div>
                <div className="toggle-card"><div><strong>Swag collected</strong><br/></div><button onClick={() => void updateCollection("swag_collected", !selected.swag_collected)} className={`toggle ${selected.swag_collected ? "on" : ""}`} aria-label="Toggle swag collected"><i/></button></div>
                {message ? <p style={{ fontSize: 13, fontWeight: 700 }}>{message}</p> : null}
                <button className="button primary" style={{ width: "100%" }} disabled={saving || !selected.id_collected || !selected.swag_collected}>
                  <UserCheck size={18}/>{selected.status === "completed" ? "Collected" : "Mark collected"}
                </button>
              </>
            ) : <><p className="eyebrow">Selected attendee</p><p>Select an attendee to collect ID and swag.</p></>}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
