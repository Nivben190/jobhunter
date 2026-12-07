"use client";

import { useState, useTransition } from "react";
import { confirm2faAction, extensionPairingCodeAction, savePushSubscriptionAction, start2faAction, telegramLinkAction } from "@/app/(app)/actions";
import { ActionForm, Field, Submit } from "./form";

export function TwoFactorSetup() {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [pending, start] = useTransition();
  if (!setup) {
    return <button className="btn-secondary" disabled={pending} onClick={() => start(async () => setSetup(await start2faAction()))}>Turn on two-factor</button>;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm">Scan with Google Authenticator, 1Password, Authy… then enter the 6-digit code.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={setup.qr} alt="2FA QR code" className="h-40 w-40 rounded-lg bg-white p-1" />
      <p className="muted break-all font-mono text-xs">{setup.secret}</p>
      <ActionForm action={confirm2faAction} className="flex items-start gap-2">
        <input name="code" inputMode="numeric" placeholder="123456" className="input w-32" required />
        <Submit className="btn-primary">Confirm</Submit>
      </ActionForm>
    </div>
  );
}

export function TelegramLink() {
  const [pending, start] = useTransition();
  return (
    <button className="btn-secondary btn-sm" disabled={pending}
      onClick={() => start(async () => { window.open(await telegramLinkAction(), "_blank", "noopener"); })}>
      Link Telegram
    </button>
  );
}

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function PushEnable({ publicKey }: { publicKey: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const enable = () => start(async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setMsg("This browser doesn't support push. On iPhone, add the site to your Home Screen first.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      if ((await Notification.requestPermission()) !== "granted") return setMsg("Notifications were blocked in the browser.");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      await savePushSubscriptionAction(sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } });
      setMsg("Push is on for this device.");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't enable push"); }
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button className="btn-secondary btn-sm" disabled={pending} onClick={enable}>Enable on this device</button>
      {msg && <span className="muted text-xs">{msg}</span>}
    </span>
  );
}

export function ExtensionPair() {
  const [code, setCode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return code ? (
    <p className="text-sm">Enter this code in the extension within 10 minutes: <b className="font-mono text-lg tracking-widest">{code}</b></p>
  ) : (
    <button className="btn-secondary btn-sm" disabled={pending} onClick={() => start(async () => setCode(await extensionPairingCodeAction()))}>Get pairing code</button>
  );
}

export function PasswordFields() {
  return (
    <>
      <Field label="Current password" name="current" type="password" autoComplete="current-password" required />
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required />
    </>
  );
}
