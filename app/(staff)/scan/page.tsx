"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlipHorizontal2, Search, CheckCircle2, UserCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import { AppShell } from "../../../components/AppShell";
import { createClient } from "@/utils/supabase/client";

type Desk = {
  desk_id: number;
  name: string;
  rule_type: string;
  rule_config: { from?: string; to?: string };
  active: boolean;
};

type Attendee = {
  ticket_id: string;
  name: string;
  email: string | null;
  company: string | null;
  ticket_type: string | null;
  swag_size: string | null;
  assigned_desk: number | null;
  status: string;
  checked_in_at: string | null;
  phone: string | null;
  id_collected: boolean;
  swag_collected: boolean;
};

export default function ScanPage() {
  const pathname = usePathname();
  const isScannerRoute = pathname === "/scan";
  const [selected, setSelected] = useState<Attendee | null>(null);
  const [search, setSearch] = useState("");
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [desks, setDesks] = useState<Desk[]>([]);
  const [searching, setSearching] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraStatus, setCameraStatus] = useState("Camera stopped");
  const [manualMode, setManualMode] = useState(false);
  const [message, setMessage] = useState("");
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const camerasRef = useRef<{ id: string; label: string }[]>([]);
  const cameraIndexRef = useRef(0);
  const lastScanRef = useRef("");
  const checkingInRef = useRef(false);

  const getAssignedDesk = useCallback((attendee: Attendee, deskList: Desk[]) => {
    if (attendee.assigned_desk) {
      const existing = deskList.find((desk) => desk.desk_id === attendee.assigned_desk);
      if (existing) return existing;
    }

    const fallback = deskList.find((desk) => desk.rule_type === "fallback") ?? deskList[0];
    const lastName = attendee.name.trim().split(/\s+/).pop()?.toUpperCase() ?? "";
    const firstLetter = lastName.charAt(0);

    return deskList.find((desk) => {
      if (desk.rule_type !== "last_name") return false;
      const from = (desk.rule_config?.from ?? "A").toUpperCase();
      const to = (desk.rule_config?.to ?? "Z").toUpperCase();
      return firstLetter >= from && firstLetter <= to;
    }) ?? fallback;
  }, []);

  const checkIn = useCallback(async (attendee: Attendee, source: "manual" | "qr_camera") => {
    if (checkingInRef.current) return;
    checkingInRef.current = true;
    setCheckingIn(true);
    setMessage("");
    const supabase = createClient();

    try {
      const desk = getAssignedDesk(attendee, desks);
      const { data: { user } } = await supabase.auth.getUser();

      const update: Record<string, unknown> = {
        status: "checked_in",
        checked_in_at: attendee.checked_in_at ?? new Date().toISOString(),
        checked_in_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };
      if (desk) update.assigned_desk = desk.desk_id;

      const { error: updateError } = await supabase
        .from("attendees")
        .update(update)
        .eq("ticket_id", attendee.ticket_id);
      if (updateError) throw updateError;

      await supabase.from("activity_log").insert({
        ticket_id: attendee.ticket_id,
        staff_id: user?.id ?? null,
        action: "checked_in",
        details: { source, assigned_desk: desk?.name ?? null },
      });

      const updated = {
        ...attendee,
        status: "checked_in",
        checked_in_at: String(update.checked_in_at),
        assigned_desk: desk?.desk_id ?? attendee.assigned_desk,
      };
      setSelected(updated);
      setAttendees((current) => current.map((row) => row.ticket_id === attendee.ticket_id ? updated : row));
      setMessage(desk ? `Check-in complete — collect the bag at ${desk.name}.` : "Check-in complete — please use the Help Desk.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not complete check-in.");
    } finally {
      checkingInRef.current = false;
      setCheckingIn(false);
    }
  }, [desks, getAssignedDesk]);

  const findById = useCallback(async (rawValue: string) => {
    const ticketValue = rawValue.trim();
    if (!ticketValue) return;

    const response = await fetch(`/api/attendees/search?ticket_id=${encodeURIComponent(ticketValue)}&limit=1`, { cache: "no-store" });
    if (!response.ok) {
      setMessage("Could not read this ticket.");
      return;
    }

    const payload = await response.json() as { attendees?: Attendee[] };
    const attendee = payload.attendees?.[0] ?? null;

    if (!attendee) {
      setSelected(null);
      setMessage(`No attendee found for ID / order ${ticketValue}.`);
      return;
    }

    setSelected(attendee);
    const desk = getAssignedDesk(attendee, desks);
    setMessage(attendee.status === "completed"
      ? "Items collected — check-in complete."
      : attendee.status === "checked_in"
        ? desk ? `Checked in — collection desk: ${desk.name}.` : "Checked in."
        : "Attendee found — review details and change status if needed.");
  }, [desks, getAssignedDesk]);

  const handleDecoded = useCallback(async (rawValue: string) => {
    if (!rawValue || rawValue === lastScanRef.current) return;
    lastScanRef.current = rawValue;
    await findById(rawValue);
  }, [findById]);

  useEffect(() => {
    const supabase = createClient();
    void supabase
      .from("desks")
      .select("desk_id,name,rule_type,rule_config,active")
      .eq("active", true)
      .order("desk_id")
      .then(({ data }) => setDesks((data as Desk[]) ?? []));
  }, []);

  useEffect(() => {
    const term = search.trim();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const query = term
          ? `/api/attendees/search?q=${encodeURIComponent(term)}&limit=20`
          : "/api/attendees/search?limit=8";
        const response = await fetch(query, { cache: "no-store" });
        if (!response.ok) {
          setAttendees([]);
          return;
        }
        const payload = await response.json() as { attendees?: Attendee[] };
        setAttendees(payload.attendees ?? []);
      } finally {
        setSearching(false);
      }
    }, term ? 250 : 0);

    return () => window.clearTimeout(timer);
  }, [search]);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (!scanner) return;

    try {
      await scanner.stop();
    } catch {
      // html5-qrcode throws if stop is called while already stopped or paused.
    }

    try {
      scanner.clear();
    } catch {
      // Clearing an already-cleared scanner is safe to ignore.
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      await stopScanner();
      const scanner = new Html5Qrcode("qr-reader");
      scannerRef.current = scanner;
      if (!camerasRef.current.length) camerasRef.current = await Html5Qrcode.getCameras();
      if (!camerasRef.current.length) throw new Error("No camera found on this device.");

      const selectedCamera = camerasRef.current[cameraIndexRef.current % camerasRef.current.length];
      await scanner.start(selectedCamera.id, { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1 }, handleDecoded, () => undefined);
      setCameraStatus("Camera active — point at a QR code");
    } catch (error) {
      setCameraStatus("Camera stopped");
      setCameraError(error instanceof Error ? error.message : "Unable to access the camera.");
    }
  }, [handleDecoded, stopScanner]);

  useEffect(() => {
    if (!isScannerRoute || manualMode) {
      void stopScanner();
      window.setTimeout(() => setCameraStatus("Camera stopped"), 0);
      return;
    }
    const timer = window.setTimeout(() => void startCamera(), 0);
    return () => {
      window.clearTimeout(timer);
      void stopScanner();
    };
  }, [isScannerRoute, manualMode, startCamera, stopScanner]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") {
        void stopScanner();
        setCameraStatus("Camera stopped");
      } else if (isScannerRoute && !manualMode) {
        void startCamera();
      }
    };

    const handlePageHide = () => {
      void stopScanner();
      setCameraStatus("Camera stopped");
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, [isScannerRoute, manualMode, startCamera, stopScanner]);

  async function flipCamera() {
    if (camerasRef.current.length < 2) {
      setCameraError("This device has only one camera.");
      return;
    }
    cameraIndexRef.current = (cameraIndexRef.current + 1) % camerasRef.current.length;
    await startCamera();
  }

  async function toggleTorch() {
    const video = document.querySelector<HTMLVideoElement>("#qr-reader video");
    const track = video?.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : undefined;
    if (!track) {
      setCameraError("Torch controls are not available on this camera.");
      return;
    }
    try {
      const capabilities = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
      if (!capabilities.torch) throw new Error("Torch not supported");
      const settings = track.getSettings();
      await track.applyConstraints({ advanced: [{ torch: !(settings as MediaTrackSettings & { torch?: boolean }).torch }] } as unknown as MediaTrackConstraints);
    } catch {
      setCameraError("Torch is not supported by this browser or camera.");
    }
  }

  const changeStatus = useCallback(async (attendee: Attendee, status: string) => {
    if (checkingInRef.current) return;
    setCheckingIn(true);
    setMessage("");
    const supabase = createClient();
    const desk = getAssignedDesk(attendee, desks);
    const update: Record<string, unknown> = { status, updated_at: new Date().toISOString() };

    if (status === "checked_in") {
      update.checked_in_at = attendee.checked_in_at ?? new Date().toISOString();
      if (desk) update.assigned_desk = desk.desk_id;
    }
    if (status === "completed") {
      update.checked_in_at = attendee.checked_in_at ?? new Date().toISOString();
      update.completed_at = new Date().toISOString();
      update.id_collected = true;
      update.swag_collected = true;
      if (desk) update.assigned_desk = desk.desk_id;
    }
    if (status === "not_arrived") {
      update.checked_in_at = null;
      update.completed_at = null;
      update.id_collected = false;
      update.swag_collected = false;
    }

    const { error } = await supabase.from("attendees").update(update).eq("ticket_id", attendee.ticket_id);
    if (error) {
      setMessage(error.message);
      setCheckingIn(false);
      return;
    }

    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("activity_log").insert({
      ticket_id: attendee.ticket_id,
      staff_id: user?.id ?? null,
      action: `status_${status}`,
      details: { status, source: "scan_manual" },
    });

    const updated: Attendee = {
      ...attendee,
      status,
      checked_in_at: typeof update.checked_in_at === "string" ? update.checked_in_at : attendee.checked_in_at,
      assigned_desk: typeof update.assigned_desk === "number" ? update.assigned_desk : attendee.assigned_desk,
      id_collected: typeof update.id_collected === "boolean" ? update.id_collected : attendee.id_collected,
      swag_collected: typeof update.swag_collected === "boolean" ? update.swag_collected : attendee.swag_collected,
    };
    setSelected(updated);
    setAttendees((current) => current.map((row) => row.ticket_id === attendee.ticket_id ? updated : row));
    setMessage(`Status changed to ${status.replace("_", " ")}.`);
    setCheckingIn(false);
  }, [desks, getAssignedDesk]);

  const selectedDesk = selected ? getAssignedDesk(selected, desks) : undefined;

  return <AppShell><div className="scan-layout">
    {!manualMode ? <section className="camera-panel">
      <div className="camera">
        <div id="qr-reader" className="qr-reader" />
        <div className="scan-guide"><i className="corner a"/><i className="corner b"/><i className="corner c"/><i className="corner d"/></div>
        <div className="camera-label">{cameraStatus}</div>
        {cameraError ? <div className="camera-error">{cameraError}</div> : null}
      </div>
      <div className="camera-actions">
        <button className="button" type="button" onClick={toggleTorch}><Flashlight size={18}/>Torch</button>
        <button className="button" type="button" onClick={flipCamera}><FlipHorizontal2 size={18}/>Flip camera</button>
      </div>
    </section> : null}

    <aside className="scan-side" style={manualMode ? { gridColumn: "1 / -1" } : undefined}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button className={`button ${manualMode ? "primary" : ""}`} type="button" onClick={() => setManualMode((current) => !current)}>
          <Search size={18}/>{manualMode ? "Back to QR scanner" : "Manual search"}
        </button>
      </div>

      {selected ? <div className="attendee-row" style={{ background: selected.status === "completed" ? "var(--pastel-green)" : "var(--pastel-yellow)", padding: 16, marginBottom: 16 }}>
        <div>
          <CheckCircle2 size={22}/>
          <strong style={{ fontSize: 18, marginTop: 6 }}>{selected.name}</strong>
          <small>#{selected.ticket_id} · {selected.ticket_type ?? "Attendee"} · {selected.status === "completed" ? "Collected" : selected.status === "checked_in" ? "On the way" : "Check-In required"}</small>
          {selectedDesk ? <div style={{ marginTop: 12, borderTop: "1px solid rgba(0,0,0,.12)", paddingTop: 10 }}>
            <small>GO TO THIS DESK TO COLLECT ID &amp; SWAG</small>
            <strong style={{ fontSize: 22 }}>{selectedDesk.name}</strong>
          </div> : null}
        </div>
      </div> : null}

      {message ? <div className="camera-error" style={{ position: "static", marginBottom: 12 }}>{message}</div> : null}

      {selected && selected.status !== "checked_in" && selected.status !== "completed" ? <button className="button primary" style={{ width: "100%", marginBottom: 12 }} disabled={checkingIn} onClick={() => void checkIn(selected, manualMode ? "manual" : "qr_camera")}>
        <UserCheck size={18}/>{checkingIn ? "Checking in…" : "Check in attendee"}
      </button> : null}

      {selected ? <div className="toggle-card" style={{ marginBottom: 12 }}>
        <div><strong>Attendee status</strong><br/><small>Change the registration status</small></div>
        <select
          className="desk-config-select"
          value={selected.status}
          disabled={checkingIn}
          onChange={(event) => void changeStatus(selected, event.target.value)}
          aria-label="Change attendee status"
        >
          <option value="not_arrived">Not arrived</option>
          <option value="checked_in">Checked in</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
          <option value="blocked">Blocked</option>
        </select>
      </div> : null}

      <div className="search-box"><Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && search.trim()) void findById(search); }} placeholder="Search name, email or ticket ID (Enter to open)"/></div>
      <div className="recent-title"><h3>{search ? "Search results" : "Attendees"}</h3><span className="status-pill">{searching ? "Searching" : `${attendees.length} found`}</span></div>
      <div className="recent-list">
        {attendees.map((attendee) => {
          const desk = getAssignedDesk(attendee, desks);
          return <button key={attendee.ticket_id} className="attendee-row" onClick={() => { setSelected(attendee); setMessage(attendee.status === "checked_in" && desk ? `On the way — go to ${desk.name} to collect ID and swag.` : attendee.status === "completed" ? "Items collected — check-in complete." : ""); }} style={{ textAlign: "left", width: "100%" }}>
            <div><strong>{attendee.name}</strong><small>{attendee.email ?? attendee.company ?? "Attendee"} · #{attendee.ticket_id}</small>{desk ? <small style={{ display: "block" }}>Collection desk: {desk.name}</small> : null}</div>
            <span className={`status-pill ${attendee.status === "not_arrived" ? "grey" : attendee.status === "checked_in" ? "yellow" : attendee.status === "completed" ? "" : ""}`}>{attendee.status === "not_arrived" ? "Check-In" : attendee.status === "checked_in" ? "On the way" : attendee.status === "completed" ? "Collected" : attendee.status}</span>
          </button>;
        })}
        {!searching && attendees.length === 0 ? <div className="attendee-row"><div><strong>No attendees found</strong><small>Try another name, email or ticket ID.</small></div></div> : null}
      </div>
    </aside>
  </div></AppShell>;
}
