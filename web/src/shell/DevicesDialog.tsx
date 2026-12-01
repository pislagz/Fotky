import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { listMyDevices, type MyDevice, renameMyDevice } from "../api";
import { deviceName } from "../admin/ui/deviceName";
import { NO_AUTOFILL } from "../noAutofill";

const NAME_MAX = 60;

function lastSeen(value: string): string {
  // SQLite's "YYYY-MM-DD HH:MM:SS" is UTC.
  const date = new Date(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return value;
  if (Date.now() - date.getTime() < 120_000) return "Active now";
  return `Last used ${date.toLocaleDateString()}`;
}

// #551: the devices signed in as this user, each renamable in place. A name
// given here wins over the one detected from the browser.
export default function DevicesDialog({ onClose }: { onClose: () => void }) {
  const [devices, setDevices] = useState<MyDevice[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setDevices(await listMyDevices());
    } catch {
      setError("Couldn’t load your devices.");
      setDevices([]);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (editing !== null) inputRef.current?.select();
  }, [editing]);

  function start(device: MyDevice) {
    setError(null);
    setDraft(device.device_name ?? deviceName(device.device));
    setEditing(device.id);
  }

  async function save(event: FormEvent, device: MyDevice) {
    event.preventDefault();
    const next = draft.trim();
    // Saving the detected name again is not a rename.
    const value = next === deviceName(device.device) ? "" : next;
    setEditing(null);
    if (value === (device.device_name ?? "")) return;
    try {
      const updated = await renameMyDevice(device.id, value);
      setDevices((list) => list?.map((d) => (d.id === updated.id ? updated : d)) ?? list);
    } catch {
      setError("Couldn’t rename that device.");
    }
  }

  return (
    <div className="change-password" role="dialog" aria-modal="true" aria-labelledby="devices-title">
      <div className="change-password__card">
        <h2 id="devices-title">Devices</h2>
        <p>Name your devices so you can tell them apart. Only you and an admin see these names.</p>
        {devices !== null && devices.length === 0 && <p role="status">No devices.</p>}
        {devices !== null && devices.length > 0 && (
          <ul className="passkeys__list devices__list">
            {devices.map((device) => {
              const name = deviceName(device.device, device.device_name);
              return (
                <li key={device.id}>
                  {editing === device.id ? (
                    <form className="devices__edit" onSubmit={(event) => void save(event, device)}>
                      <input
                        {...NO_AUTOFILL}
                        ref={inputRef}
                        aria-label="Device name"
                        maxLength={NAME_MAX}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.stopPropagation();
                            setEditing(null);
                          }
                        }}
                      />
                      <button type="submit" className="devices__save">
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="passkeys__name">
                        {name}
                        <small>
                          {device.is_current ? "This device · " : ""}
                          {lastSeen(device.last_seen_at)}
                        </small>
                      </span>
                      <button
                        type="button"
                        className="devices__rename"
                        aria-label={`Rename ${name}`}
                        onClick={() => start(device)}
                      >
                        Rename
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {error && (
          <p role="alert" className="change-password__error">
            {error}
          </p>
        )}
        <div className="change-password__actions">
          <button type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
