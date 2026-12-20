import { useState } from "react";
import { useActiveSimulatorPreset } from "../utils/simulation";
import { MAZHAIMATE_CONFIG } from "../config/defaults";

export function AlertChannels() {
  const preset = useActiveSimulatorPreset();
  const [pushStatus, setPushStatus] = useState("Not enabled");
  const message = preset
    ? `MazhaiMate demo alert (${preset}, SIMULATED): review the active event weather verdict and Plan B.`
    : "MazhaiMate alert: review the active event weather verdict and Plan B.";
  const smsHref = `sms:?body=${encodeURIComponent(message)}`;
  const mailHref = `mailto:?subject=${encodeURIComponent("MazhaiMate weather alert")}&body=${encodeURIComponent(message)}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(message)}`;

  const enablePush = async () => {
    if (!("Notification" in window)) {
      setPushStatus("Browser notifications unavailable.");
      return;
    }
    const permission = await Notification.requestPermission();
    setPushStatus(permission === "granted" ? "Permission granted" : `Permission ${permission}`);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <h2 className="text-lg font-semibold">Alert channels</h2>
      {preset && <p className="text-xs mt-1 font-semibold text-amber-800">SIMULATED alert preview</p>}
      <p className="text-sm text-slate-600 mt-3">{message}</p>
      <p className="text-sm mt-3">
        New monitoring alerts publish to{" "}
        <a className="text-blue-700 underline" href={`https://ntfy.sh/${MAZHAIMATE_CONFIG.ntfyTopic}`} target="_blank" rel="noreferrer">
          ntfy.sh/{MAZHAIMATE_CONFIG.ntfyTopic}
        </a>
        . This is a public topic; alert messages omit event names, locations, and contacts.
      </p>
      <div className="flex flex-wrap gap-2 mt-4">
        <button onClick={enablePush} className="px-3 py-2 rounded-lg border border-slate-300">Enable browser push</button>
        <a href={smsHref} className="px-3 py-2 rounded-lg border border-slate-300">SMS preview / link</a>
        <a href={mailHref} className="px-3 py-2 rounded-lg border border-slate-300">Email preview / link</a>
        <a href={whatsappHref} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-lg border border-slate-300">WhatsApp</a>
      </div>
      <p className="text-xs text-slate-500 mt-3">Push: {pushStatus}. Real SMS/email delivery needs a configured backend; none is claimed here. To receive ntfy alerts, subscribe to the topic in the ntfy app.</p>
    </section>
  );
}
