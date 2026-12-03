import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { ArrowLeft, Copy, KeyRound, ShieldCheck } from "lucide-react";
import logoMark from "../../../src/assets/logo-mark.png";
import { ApiError, api } from "../api";
import { session, useSession } from "../session";
import type { LoginResponse, TotpResponse } from "../types";
import { Button, ErrorBox, Field, inputCls } from "../components/ui";

function QrImage({ uri }: { uri: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(uri, { width: 216, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0a0a0a", light: "#ffffff" } })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [uri]);
  return (
    <div className="mx-auto flex h-[232px] w-[232px] items-center justify-center rounded-2xl border border-line bg-white p-2">
      {src ? <img src={src} width={216} height={216} alt="QR-код для приложения-аутентификатора" /> : <span className="text-xs text-muted">QR-код…</span>}
    </div>
  );
}

const groupSecret = (s: string) => s.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();

export default function Login() {
  const { notice } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<LoginResponse | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fail = (e: unknown) => {
    setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
    setBusy(false);
  };

  const login = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<LoginResponse>("/admin/auth/login", { method: "POST", body: { email: email.trim(), password }, auth: false });
      setStep(res);
      setCode("");
      setBusy(false);
    } catch (err) {
      fail(err);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!step) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<TotpResponse>("/admin/auth/totp", { method: "POST", body: { challenge: step.challenge, code }, auth: false });
      session.set(res.token, res.me);
    } catch (err) {
      // Испорченный/истёкший challenge — начинаем вход заново
      if (err instanceof ApiError && err.code === "challenge_invalid") setStep(null);
      fail(err);
    }
  };

  const copySecret = async () => {
    if (step?.status !== "totp_setup") return;
    try {
      await navigator.clipboard.writeText(step.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* буфер обмена недоступен */
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <img src={logoMark} alt="" className="h-9 w-9" />
          <div className="leading-tight">
            <div className="text-lg font-semibold tracking-tight text-ink">ЗАПУСК</div>
            <div className="text-xs text-muted">Панель администратора</div>
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-card p-6 shadow-[0_12px_40px_rgb(0_0_0/0.06)] sm:p-8">
          {!step && (
            <form onSubmit={login} className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold text-ink">Вход</h1>
                <p className="mt-1 text-sm text-muted">Используйте почту и пароль вашего аккаунта на платформе.</p>
              </div>
              {notice && <div className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">{notice}</div>}
              <Field label="Почта">
                <input className={inputCls} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@zapusk.io" />
              </Field>
              <Field label="Пароль">
                <input className={inputCls} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              {error && <ErrorBox error={error} />}
              <Button type="submit" variant="primary" className="w-full" disabled={busy || !email || !password}>
                {busy ? "Проверяем…" : "Продолжить"}
              </Button>
            </form>
          )}

          {step && (
            <form onSubmit={verify} className="space-y-4">
              <button type="button" onClick={() => { setStep(null); setError(null); }} className="-ml-1 inline-flex items-center gap-1 rounded-full px-1 text-sm text-muted hover:text-ink">
                <ArrowLeft className="h-4 w-4" /> Назад
              </button>
              {step.status === "totp_setup" ? (
                <>
                  <div>
                    <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
                      <ShieldCheck className="h-5 w-5 text-accent" /> Настройка 2FA
                    </h1>
                    <p className="mt-1 text-sm text-muted">
                      Двухфакторная защита обязательна. Отсканируйте QR-код в приложении-аутентификаторе (Яндекс Ключ, Google Authenticator и т. п.) и введите 6-значный код.
                    </p>
                  </div>
                  <QrImage uri={step.otpauth_uri} />
                  <div className="rounded-xl bg-panel px-3 py-2.5">
                    <div className="text-xs text-muted">Или введите ключ вручную</div>
                    <div className="mt-1 flex items-center gap-2">
                      <code className="min-w-0 flex-1 font-mono text-[13px] font-medium leading-relaxed text-ink">
                        {groupSecret(step.secret).split(" ").map((g, i) => (
                          <span key={i} className="mr-[0.6em] inline-block">{g}</span>
                        ))}
                      </code>
                      <button type="button" onClick={copySecret} className="flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-accent-text hover:bg-accent-soft">
                        <Copy className="h-3.5 w-3.5" /> {copied ? "Скопировано" : "Копировать"}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
                    <KeyRound className="h-5 w-5 text-accent" /> Код подтверждения
                  </h1>
                  <p className="mt-1 text-sm text-muted">Введите 6-значный код из приложения-аутентификатора.</p>
                </div>
              )}
              <Field label="Код из приложения">
                <input
                  className={`${inputCls} h-12 text-center font-mono text-xl tracking-[0.4em]`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoFocus
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  aria-label="Код из приложения"
                />
              </Field>
              {error && <ErrorBox error={error} />}
              <Button type="submit" variant="primary" className="w-full" disabled={busy || code.length !== 6}>
                {busy ? "Проверяем…" : step.status === "totp_setup" ? "Подтвердить и войти" : "Войти"}
              </Button>
            </form>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-muted">Доступ только для сотрудников АО «ЗАПУСК». Все действия записываются в журнал.</p>
      </div>
    </div>
  );
}
