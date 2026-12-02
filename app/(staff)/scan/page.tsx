"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlipHorizontal2, Search, CheckCircle2 } from "lucide-react";
import { AppShell } from "../../../components/AppShell";
import { createClient } from "@/utils/supabase/client";

export default function ScanPage() {
  const [confirmed, setConfirmed] = useState(false);
  const [search, setSearch] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [cameraStatus, setCameraStatus] = useState("Camera stopped");
  const [scannedName, setScannedName] = useState("");
  const [scannedTicket, setScannedTicket] = useState("");
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const camerasRef = useRef<{ id: string; label: string }[]>([]);
  const cameraIndexRef = useRef(0);
  const lastScanRef = useRef("");

  const handleDecoded = useCallback(async (rawValue: string) => {
    if (!rawValue || rawValue === lastScanRef.current) return;
    lastScanRef.current = rawValue;

    let ticketId = rawValue.trim();
    try {
      const url = new URL(rawValue);
      ticketId = url.searchParams.get("ticket") || url.pathname.split("/").filter(Boolean).pop() || ticketId;
    } catch {}

    const supabase = createClient();
    const { data: attendee } = await supabase
      .from("attendees")
      .select("ticket_id, name, status")
      .eq("ticket_id", ticketId)
      .maybeSingle();

    if (!attendee) {
      setScannedName("Ticket not found");
      setScannedTicket(ticketId);
      setConfirmed(false);
      return;
    }

    const { data: { user } } = await supabase.auth.getUser();
    await supabase
      .from("attendees")
      .update({ status: "checked_in", checked_in_at: new Date().toISOString(), checked_in_by: user?.id ?? null })
      .eq("ticket_id", attendee.ticket_id);

    await supabase.from("activity_log").insert({
      ticket_id: attendee.ticket_id,
      staff_id: user?.id ?? null,
      action: "checked_in",
      details: { source: "qr_camera" },
    });

    setScannedName(attendee.name);
    setScannedTicket(attendee.ticket_id);
    setConfirmed(true);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (scannerRef.current) {
        await scannerRef.current.stop().catch(() => undefined);
        scannerRef.current.clear();
      }

      const scanner = new Html5Qrcode("qr-reader");
      scannerRef.current = scanner;
      if (!camerasRef.current.length) camerasRef.current = await Html5Qrcode.getCameras();
      if (!camerasRef.current.length) throw new Error("No camera found on this device.");

      const selected = camerasRef.current[cameraIndexRef.current % camerasRef.current.length];
      await scanner.start(
        selected.id,
        { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1 },
        handleDecoded,
        () => undefined,
      );
      setCameraStatus("Camera active — point at a QR code");
    } catch (error) {
      setCameraStatus("Camera stopped");
      setCameraError(error instanceof Error ? error.message : "Unable to access the camera.");
    }
  }, [handleDecoded]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startCamera();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      scannerRef.current?.stop().catch(() => undefined);
    };
  }, [startCamera]);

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

  const attendees = [
    ["Maria Garcia", "Acme Corp", "VIP", "A1042", "Checked in"],
    ["John Adams", "Northstar", "General", "B2081", "Not arrived"],
    ["Priya Shah", "Dev Tools", "Speaker", "C3304", "Completed"],
  ].filter((row) => row.join(" ").toLowerCase().includes(search.toLowerCase()));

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
      {confirmed ? <div className="attendee-row" style={{background:"var(--pastel-green)",padding:20,marginBottom:16}}><div><CheckCircle2/><strong style={{fontSize:20,marginTop:8}}>Checked in.</strong><small>{scannedName} · {scannedTicket}</small></div></div> : null}
      <div className="search-box"><Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email or ticket"/></div>
      <div className="recent-title"><h3>Recent scans</h3><span className="status-pill">412 today</span></div>
      <div className="recent-list">{attendees.map((attendee) => <button key={attendee[3]} className="attendee-row" onClick={() => { setConfirmed(attendee[4] === "Checked in"); setScannedName(attendee[0]); setScannedTicket(attendee[3]); }} style={{textAlign:"left",width:"100%"}}><div><strong>{attendee[0]}</strong><small>{attendee[1]} · #{attendee[3]}</small></div><span className={`status-pill ${attendee[4] === "Not arrived" ? "grey" : attendee[4] === "Checked in" ? "yellow" : ""}`}>{attendee[4]}</span></button>)}</div>
    </aside>
  </div></AppShell>;
}
