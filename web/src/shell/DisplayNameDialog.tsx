import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, setDisplayName } from "../api";
import { NO_AUTOFILL } from "../noAutofill";

// Mirrors the server's `DisplayName` limit (session_auth.py).
export const MAX_DISPLAY_NAME = 64;

// #555: the signed-in user's own optional display name. The username stays
// the sign-in name; empty clears the display name.
export default function DisplayNameDialog({
  current,
  username,
  onClose,
  onSaved,
}: {
  current: string | null | undefined;
  username: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const busyRef = useRef(false);
  busyRef.current = busy;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !busyRef.current) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setDisplayName(value.trim());
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 422 ? "That name isn’t valid." : "Couldn’t save your display name. Try again.");
      setBusy(false);
    }
  }

  return (
    <div
      className="change-password"
      role="dialog"
      aria-modal="true"
      aria-labelledby="display-name-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form className="change-password__card" onSubmit={submit}>
        <h2 id="display-name-title">Display name</h2>
        <input
          ref={inputRef}
          {...NO_AUTOFILL}
          type="text"
          aria-label="Display name"
          placeholder={username}
          maxLength={MAX_DISPLAY_NAME}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <p>Shown instead of “{username}”. Leave it empty to use your username. You still sign in as {username}.</p>
        {error && (
          <p role="alert" className="change-password__error">
            {error}
          </p>
        )}
        <div className="change-password__actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="change-password__submit" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
