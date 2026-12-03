"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlipHorizontal2, Search, CheckCircle2, UserCheck } from "lucide-react";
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
};

export default function ScanPage() {
  const [selected, setSelected] = useState<Attendee | null>(null);
  const [search, setSearch] = useState("");
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [desks, setDesks] = useState<Desk[]>([]);
  const [searching, setSearching] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraStatus, setCameraStatus] = useState("Camera stopped");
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
    let ticketId = rawValue.trim();
    try {
      const url = new URL(rawValue);
      ticketId = url.searchParams.get("ticket")
        || url.searchParams.get("order")
        || url.searchParams.get("order_id")
        || url.searchParams.get("user_id")
        || url.searchParams.get("id")
        || url.pathname.split("/").filter(Boolean).pop()
        || ticketId;
    } catch {}

    const supabase = createClient();
    const { data: attendee, error } = await supabase
      .from("attendees")
      .select("ticket_id,name,email,company,ticket_type,swag_size,assigned_desk,status,checked_in_at")
      .eq("ticket_id", ticketId)
      .maybeSingle();

    if (error) {
      setMessage("Could not read this ticket.");
      return;
    }
    if (!attendee) {
      setSelected(null);
      setMessage(`No attendee found for ID / order ${ticketId}.`);
      return;
    }

    setSelected(attendee);
    if (attendee.status !== "checked_in") {
      await checkIn(attendee, "qr_camera");
    } else {
      const desk = getAssignedDesk(attendee, desks);
      setMessage(desk ? `Already checked in — bag collection desk: ${desk.name}.` : "Already checked in.");
    }
  }, [checkIn, desks, getAssignedDesk]);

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
    const supabase = createClient();
    const term = search.trim();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      let query = supabase
        .from("attendees")
        .select("ticket_id,name,email,company,ticket_type,swag_size,assigned_desk,status,checked_in_at")
        .order("name")
        .limit(20);

      if (term) {
        query = query.or(`ticket_id.ilike.%${term}%,name.ilike.%${term}%,email.ilike.%${term}%`);
      } else {
        query = query.order("updated_at", { ascending: false }).limit(8);
      }

      const { data } = await query;
      setAttendees((data as Attendee[]) ?? []);
      setSearching(false);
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
    const timer = window.setTimeout(() => void startCamera(), 0);
    return () => {
      window.clearTimeout(timer);
      void stopScanner();
    };
  }, [startCamera, stopScanner]);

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

  const selectedDesk = selected ? getAssignedDesk(selected, desks) : undefined;

  return <AppShell><div className="scan-layout">
    <section className="camera-panel">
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
    </section>

    <aside className="scan-side">
      {selected ? <div className="attendee-row" style={{ background: "var(--pastel-green)", padding: 16, marginBottom: 16 }}>
        <div>
          <CheckCircle2 size={22}/>
          <strong style={{ fontSize: 18, marginTop: 6 }}>{selected.name}</strong>
          <small>#{selected.ticket_id} · {selected.ticket_type ?? "Attendee"}</small>
          {selectedDesk ? <div style={{ marginTop: 12, borderTop: "1px solid rgba(0,0,0,.12)", paddingTop: 10 }}>
            <small>COLLECT BAG AT</small>
            <strong style={{ fontSize: 22 }}>{selectedDesk.name}</strong>
          </div> : null}
        </div>
      </div> : null}

      {message ? <div className="camera-error" style={{ position: "static", marginBottom: 12 }}>{message}</div> : null}

      {selected && selected.status !== "checked_in" ? <button className="button primary" style={{ width: "100%", marginBottom: 12 }} disabled={checkingIn} onClick={() => void checkIn(selected, "manual")}>
        <UserCheck size={18}/>{checkingIn ? "Checking in…" : "Check in attendee"}
      </button> : null}

      <div className="search-box"><Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email or order / ticket ID"/></div>
      <div className="recent-title"><h3>{search ? "Search results" : "Attendees"}</h3><span className="status-pill">{searching ? "Searching" : `${attendees.length} found`}</span></div>
      <div className="recent-list">
        {attendees.map((attendee) => {
          const desk = getAssignedDesk(attendee, desks);
          return <button key={attendee.ticket_id} className="attendee-row" onClick={() => { setSelected(attendee); setMessage(attendee.status === "checked_in" && desk ? `Already checked in — bag collection desk: ${desk.name}.` : ""); }} style={{ textAlign: "left", width: "100%" }}>
            <div><strong>{attendee.name}</strong><small>{attendee.email ?? attendee.company ?? "Attendee"} · #{attendee.ticket_id}</small>{desk ? <small style={{ display: "block" }}>Bag desk: {desk.name}</small> : null}</div>
            <span className={`status-pill ${attendee.status === "not_arrived" ? "grey" : attendee.status === "checked_in" ? "yellow" : ""}`}>{attendee.status === "not_arrived" ? "Not arrived" : attendee.status === "checked_in" ? "Checked in" : attendee.status}</span>
          </button>;
        })}
        {!searching && attendees.length === 0 ? <div className="attendee-row"><div><strong>No attendees found</strong><small>Try another name, email or order ID.</small></div></div> : null}
      </div>
    </aside>
  </div></AppShell>;
}
