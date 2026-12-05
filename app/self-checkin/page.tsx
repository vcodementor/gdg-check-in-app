"use client";

import { useState } from "react";
import { CheckCircle2, Mail, Search, Ticket, UserCheck } from "lucide-react";

type SelfAttendee = {
  id: number;
  ticket_id: string;
  name: string;
  email: string | null;
  ticket_type: string | null;
  swag_size: string | null;
  assigned_desk: number | null;
  status: string;
  checked_in_at: string | null;
};

type DeskInfo = {
  desk_id: number;
  name: string;
} | null;

type TicketItem = {
  attendee: SelfAttendee;
  desk: DeskInfo;
  message?: string;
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

export default function SelfCheckInPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingInId, setCheckingInId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [tickets, setTickets] = useState<TicketItem[]>([]);

  async function handleLookup(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;

    setLoading(true);
    setError("");
    setTickets([]);

    try {
      const response = await fetch(`/api/self-checkin?email=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as {
        tickets?: TicketItem[];
        error?: string;
      };

      if (!response.ok || !payload.tickets?.length) {
        setError(payload.error ?? "Could not find your registration.");
        return;
      }

      setTickets(
        payload.tickets.map((item) => ({
          ...item,
          message:
            item.attendee.status === "completed"
              ? "You have already checked in and collected your badge & swag."
              : item.attendee.status === "checked_in"
                ? "You are already checked in. Please proceed to your assigned desk."
                : undefined,
        }))
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSelfCheckIn(target: SelfAttendee) {
    if (checkingInId !== null) return;
    setCheckingInId(target.id);
    setError("");

    try {
      const response = await fetch("/api/self-checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: target.email ?? email.trim(), attendeeId: target.id }),
      });
      const payload = (await response.json()) as {
        attendee?: SelfAttendee;
        desk?: DeskInfo;
        alreadyCheckedIn?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.attendee) {
        setError(payload.error ?? "Could not complete check-in.");
        return;
      }

      const updatedAttendee = payload.attendee;
      const updatedDesk = payload.desk ?? null;
      const statusMessage = payload.alreadyCheckedIn
        ? "You are already checked in. Please proceed to your assigned desk."
        : "Check-in complete! Please go to your assigned desk.";

      setTickets((current) =>
        current.map((item) =>
          item.attendee.id === updatedAttendee.id
            ? { attendee: updatedAttendee, desk: updatedDesk, message: statusMessage }
            : item
        )
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setCheckingInId(null);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "32px 16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background:
          "radial-gradient(circle at 12% 16%, rgba(195,236,246,.7) 0, transparent 32%), radial-gradient(circle at 88% 18%, rgba(204,246,197,.7) 0, transparent 32%), radial-gradient(circle at 15% 84%, rgba(255,231,165,.7) 0, transparent 32%), radial-gradient(circle at 86% 82%, rgba(248,216,216,.7) 0, transparent 32%), var(--off-white)",
      }}
    >
      <div
        className="panel"
        style={{
          width: "min(580px, 100%)",
          padding: 28,
          boxShadow: "8px 8px 0 var(--ink)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <div className="brand-mark" aria-hidden="true">
            <span /><span /><span /><span />
          </div>
          <div>
            <strong style={{ display: "block", fontSize: 16 }}>GDG Cloud Toronto</strong>
            <small style={{ display: "block", color: "#555", fontWeight: 700 }}>GDG DevFest 2026 · Official Check-In</small>
          </div>
        </div>
        <h1 style={{ fontSize: 30, margin: "0 0 6px" }}>Self Check-In</h1>
        <p style={{ color: "#555", margin: "0 0 20px", fontSize: 14 }}>
          Enter your full registered email address to check in and see your collection desk.
        </p>

        <form onSubmit={(event) => void handleLookup(event)} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
          <div className="search-box" style={{ flex: 1, minWidth: 220, height: 50 }}>
            <Mail size={18} />
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter your full email (e.g. name@gmail.com)"
              aria-label="Registered email address"
            />
          </div>
          <button className="button primary" type="submit" disabled={loading} style={{ height: 50 }}>
            <Search size={18} />
            {loading ? "Searching…" : "Find ticket"}
          </button>
        </form>
        <p style={{ margin: "0 0 16px", fontSize: 12, color: "#666", fontWeight: 600 }}>
          Use the exact email address from your Eventbrite registration.
        </p>

        {error ? (
          <div className="camera-error" style={{ position: "static", marginBottom: 14 }}>
            {error}
          </div>
        ) : null}

        {tickets.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {tickets.length > 1 ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  padding: "10px 12px",
                  borderRadius: 14,
                  border: "1.5px solid var(--ink)",
                  background: "var(--off-white)",
                }}
              >
                <span className="desk-mini-chip" style={{ background: "var(--pastel-blue)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Ticket size={14} /> {tickets.length} tickets found
                </span>
                <small style={{ color: "#444", fontWeight: 700 }}>
                  {tickets.filter((t) => t.attendee.status === "checked_in" || t.attendee.status === "completed").length} checked in ·{" "}
                  {tickets.filter((t) => t.attendee.status === "not_arrived").length} pending
                </small>
              </div>
            ) : null}

            {tickets.map(({ attendee, desk, message }, index) => {
              const isAlreadyCheckedIn =
                attendee.status === "checked_in" || attendee.status === "completed";
              const isBusy = checkingInId === attendee.id;
              const cardBg =
                attendee.status === "completed"
                  ? "var(--pastel-green)"
                  : attendee.status === "checked_in"
                    ? "var(--pastel-yellow)"
                    : "var(--pastel-blue)";
              const cardBorder =
                attendee.status === "completed"
                  ? "var(--green)"
                  : attendee.status === "checked_in"
                    ? "var(--yellow)"
                    : "var(--blue)";

              if (tickets.length > 1) {
                return (
                  <div
                    key={attendee.id}
                    style={{
                      border: `2px solid ${cardBorder}`,
                      borderRadius: 18,
                      padding: 14,
                      background: cardBg,
                      boxShadow: "3px 3px 0 var(--ink)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                      <div>
                        <small style={{ fontSize: 11, fontWeight: 800, color: "#444" }}>
                          TICKET {index + 1} OF {tickets.length}
                        </small>
                        <strong style={{ display: "block", fontSize: 18, marginTop: 2 }}>{attendee.name}</strong>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <span className="type-pill" style={getTicketChipStyle(attendee.ticket_type)}>
                          {attendee.ticket_type ?? "Attendee"}
                        </span>
                        <span className="status-pill" style={{ background: "white" }}>
                          {attendee.status === "completed"
                            ? "Collected"
                            : attendee.status === "checked_in"
                              ? "Checked In"
                              : "Pending"}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        flexWrap: "wrap",
                        paddingTop: 10,
                        borderTop: "1.5px dashed rgba(30,30,30,.25)",
                      }}
                    >
                      {isAlreadyCheckedIn ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="desk-mini-chip" style={{ background: "white" }}>
                            Go to: <strong>{desk ? desk.name : "Help Desk"}</strong>
                          </span>
                        </div>
                      ) : (
                        <>
                          <small style={{ color: "#444", fontWeight: 700 }}>
                            Ready to check in
                          </small>
                          <button
                            type="button"
                            className="button primary"
                            style={{ height: 40, padding: "0 16px", fontSize: 13 }}
                            disabled={checkingInId !== null}
                            onClick={() => void handleSelfCheckIn(attendee)}
                          >
                            <UserCheck size={16} />
                            {isBusy ? "Checking in…" : "Check in"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={attendee.id}
                  className="scan-result-card"
                  style={{
                    background: cardBg,
                    borderColor: cardBorder,
                    marginBottom: 0,
                  }}
                >
                  <div className="scan-result-top">
                    <span className="status-pill" style={{ background: "white" }}>
                      <CheckCircle2 size={14} style={{ marginRight: 5 }} />
                      {attendee.status === "completed"
                        ? "Collected"
                        : attendee.status === "checked_in"
                          ? "Already Checked In"
                          : "Pending Check-In"}
                    </span>
                    <span className="type-pill" style={getTicketChipStyle(attendee.ticket_type)}>
                      {attendee.ticket_type ?? "Attendee"}
                    </span>
                  </div>

                  <strong className="scan-result-name">{attendee.name}</strong>
                  <small className="scan-result-meta">{attendee.email}</small>

                  <div className="desk-handover-chips" style={{ marginTop: 10 }}>
                    {/* <span className="desk-mini-chip" style={{ background: "white" }}>
                      Order Id :{attendee.ticket_id}
                    </span> */}
                  </div>

                  {message ? (
                    <p style={{ margin: "12px 0 0", fontSize: 13, fontWeight: 700 }}>{message}</p>
                  ) : null}

                  <div style={{ marginTop: 14, paddingTop: 14, borderTop: "2px dashed rgba(30,30,30,.28)" }}>
                    {isAlreadyCheckedIn ? (
                      <div className="scan-desk-callout" style={{ marginTop: 0 }}>
                        <small>GO TO THIS DESK TO COLLECT ID & SWAG</small>
                        <strong>{desk ? desk.name : "Help Desk"}</strong>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="button primary"
                        style={{ width: "100%" }}
                        disabled={checkingInId !== null}
                        onClick={() => void handleSelfCheckIn(attendee)}
                      >
                        <UserCheck size={18} />
                        {isBusy ? "Checking in…" : "Check in now"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              className="button"
              style={{ width: "100%", height: 42, fontSize: 13 }}
              onClick={() => {
                setTickets([]);
                setError("");
                setEmail("");
              }}
            >
              Check another email
            </button>
          </div>
        ) : null}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18, paddingTop: 14, borderTop: "1.5px dashed #d4d4d4" }}>
          <span className="desk-mini-chip" style={{ background: "var(--pastel-blue)" }}>#GDGCloudToronto</span>
          <span className="desk-mini-chip" style={{ background: "var(--pastel-yellow)" }}>#DevFest2026</span>
          <span className="desk-mini-chip" style={{ background: "var(--pastel-green)" }}>Google Developer Groups</span>
        </div>
      </div>
    </main>
  );
}
