"use client";
import { useLanguage } from "../../lib/LanguageContext";
import React, { useEffect, useRef, useState } from "react";

const contact = "gabriele.forestieri0912@gmail.com";

async function submitFromBrowser(name: string, email: string, message: string) {
  const response = await fetch("https://formsubmit.co/ajax/" + contact, {
    method: "POST",
    headers: { Accept: "application/json" },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(105_000),
    body: new URLSearchParams({
      ...(name.trim() && { name: name.trim() }),
      ...(email.trim() && { email: email.trim() }),
      message: message.trim(),
      _subject: "Taskly - richiesta di assistenza",
      _url: window.location.origin + "/support",
    }),
  });
  const result = await response.json().catch(() => null);
  return response.ok && (result?.success === true || result?.success === "true") &&
    !/activat|confirm your email/i.test(String(result?.message ?? ""));
}

export default function SupportForm() {
  const { t } = useLanguage();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState("auth.supportError");
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");

  const submitting = useRef(false);
  const [delayed, setDelayed] = useState(false);

  useEffect(() => {
    if (status !== "sending") return;
    const timer = window.setTimeout(() => setDelayed(true), 8000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const handleSend = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setDelayed(false);
    setProblem("auth.supportError");
    setStatus("sending");

    try {
      const fields = { message, email, name, website: new FormData(e.currentTarget).get("website") };
      const submit = (saveOnly: boolean) => fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(saveOnly ? 12_000 : 120_000),
        body: JSON.stringify({ ...fields, saveOnly }),
      });
      let res = await submit(false);
      let result = await res.json().catch(() => null);
      let sent = res.ok && result?.success === true;
      if (res.status === 502 && result?.error === "provider_rejected" && result?.retryInBrowser === true) {
        sent = await submitFromBrowser(name, email, message).catch(() => false);
        if (!sent) {
          res = await submit(true);
          result = await res.json().catch(() => null);
        }
      }
      const saved = res.status === 201 && result?.saved === true && typeof result.reference === "string" && result.reference;
      if (sent || saved) {
        setReference(saved || "");
        setStatus("success");
        setMessage("");
        setEmail("");
        setName("");
      } else {
        if (result?.error === "invalid_form") setProblem("auth.supportInvalid");
        if (res.status === 429) setProblem("auth.supportLimit");
        setStatus("error");
      }
    } catch {
      setStatus("error");
    } finally {
      submitting.current = false;
    }
  };

  if (status === "success") {
    return (
      <div role="status" className="text-center py-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 text-green-600 mb-4">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">{t(reference ? "auth.supportSavedTitle" : "auth.supportSentTitle")}</h3>
        <p className="text-gray-500 mb-6">{t(reference ? "auth.supportSavedBody" : "auth.supportSentBody")}
          {reference && <code className="mt-2 block break-all text-sm">{reference}</code>}
        </p>
        <button
          onClick={() => setStatus("idle")}
          className="text-sm font-semibold text-cyan-600 hover:text-cyan-700"
        >{t("auth.supportSendAnother")}</button>
      </div>
    );
  }

  // I client di posta possono troncare URI lunghi. In quel caso lasciamo
  // il testo nel modulo e chiediamo di copiarlo prima di aprire la bozza.
  const mailto = "mailto:" + contact + "?subject=Taskly%20Support";
  const body = new URLSearchParams({ body: message.replace(/\r?\n/g, "\r\n") }).toString().replaceAll("+", "%20");
  const fits = mailto.length + body.length + 1 <= 1800;

  return (
    <form onSubmit={handleSend} className="space-y-4">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" hidden aria-hidden="true" />
      <p className="text-sm text-gray-500 dark:text-gray-400">{t("auth.supportPrivacy")}</p>
      <div>
        <label className="block">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("auth.supportNameLabel")}</span>
          <input
            type="text"
            maxLength={100} disabled={status === "sending"}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-sm bg-white dark:bg-zinc-900 text-gray-900 dark:text-gray-100"
            placeholder={t("auth.supportNamePlaceholder")}
          />
        </label>
      </div>

      <div>
        <label className="block">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("auth.supportEmailLabel")}</span>
          <input
            type="email"
            maxLength={254} disabled={status === "sending"}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-sm bg-white dark:bg-zinc-900 text-gray-900 dark:text-gray-100"
            placeholder={t("auth.supportEmailPlaceholder")}
          />
        </label>
      </div>

      <div>
        <label className="block">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("auth.supportMessageLabel")}</span>
          <textarea
            maxLength={5000} disabled={status === "sending"}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-sm bg-white dark:bg-zinc-900 text-gray-900 dark:text-gray-100"
            rows={6}
            placeholder={t("auth.supportMessagePlaceholder")}
            required
          />
        </label>
      </div>

      {status === "sending" && delayed && (
        <p role="status" className="text-sm text-gray-600 dark:text-gray-300">
          {t("auth.supportWaiting")}
        </p>
      )}

      {status === "error" && (
        <p role="alert" className="text-sm text-red-500">
          {t(problem)}
          {problem === "auth.supportError" && <>
            {!fits && <span className="block">{t("auth.supportCopyFirst")}</span>}
            <a className="mt-1 block break-words font-semibold text-cyan-700 dark:text-cyan-300 underline"
              href={fits ? mailto + "&" + body : mailto}>
              {t("auth.supportOpenEmail")} {contact}
            </a>
          </>}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "sending" || !message.trim()}
        className="w-full py-3 bg-cyan-600 text-white font-bold rounded-lg hover:bg-cyan-700 disabled:opacity-50 disabled:hover:bg-cyan-600 flex items-center justify-center gap-2"
      >
        {status === "sending" ? (
          <>
            <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>{t("auth.supportSending")}</>
        ) : (
          <>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>{t("auth.supportSend")}</>
        )}
      </button>
    </form>
  );
}
