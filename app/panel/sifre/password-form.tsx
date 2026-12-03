"use client";

import { useActionState } from "react";
import { changePassword, type ChangePasswordState } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState<ChangePasswordState, FormData>(changePassword, null);
  return (
    <form action={action} className="grid max-w-sm gap-3">
      <label className="grid gap-1 text-sm">
        <span className="text-xs text-muted">Mevcut şifre</span>
        <input name="current" type="password" required autoComplete="current-password" className="field" />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-xs text-muted">Yeni şifre (en az 10 karakter)</span>
        <input name="next" type="password" required minLength={10} autoComplete="new-password" className="field" />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-xs text-muted">Yeni şifre (tekrar)</span>
        <input name="repeat" type="password" required minLength={10} autoComplete="new-password" className="field" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn">
          {pending ? "Değiştiriliyor…" : "Şifreyi değiştir"}
        </button>
        {state && (
          <p role="status" className={`text-sm ${state.ok ? "text-ok" : "text-danger"}`}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
