import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { FormEvent } from "react";
import { Camera, Check, LogIn, LogOut, Pencil, Trash2, UserPlus, X } from "lucide-react";
import UserAvatar from "../../../components/UserAvatar";
import HandleRow from "../../../projects/HandleRow";
import { PROJECTS } from "../../../config/features";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { EMAIL_RE, MAX_SOURCE_BYTES, imageFileToAvatar, removeAvatar, setAvatar, useProfile } from "../../../profile/profileStore";
import { authStore, displayName, useAuth } from "../../../auth/authStore";
import { useLogoutMutation, useUpdateMeMutation } from "../../../api/repository/AuthApi";
import { baseApi } from "../../../api/baseApi";
import { store } from "../../../store/store";
import { t } from "../../../i18n/i18n";

// Правка реквизита — значок у самого реквизита (08.12, Игорь: отдельных кнопок «Загрузить фото», «Изменить имя», «Сменить почту» нет)
const editIcon = "relative shrink-0 rounded-full p-1.5 text-muted transition-colors hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";
// На телефоне и планшете зона нажатия 44×44 (значок прежний): невидимый ::before вокруг кнопки. У имени зона уходит вверх,
// у почты — вниз, чтобы две зоны не перекрывались, когда карандаши стоят друг над другом
const touchZone = "max-lg:before:absolute max-lg:before:left-1/2 max-lg:before:size-11 max-lg:before:-translate-x-1/2 max-lg:before:content-['']";
const nameEditIcon = `${editIcon} ${touchZone} max-lg:before:bottom-0`;
const emailEditIcon = `${editIcon} ${touchZone} max-lg:before:top-0`;
const linkButton = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

export default function ProfileCard({ total, isLoading }: { total: number; isLoading: boolean }) {
  const profile = useProfile();
  const { user, notice: authNotice } = useAuth();
  const [updateMe, { isLoading: saving }] = useUpdateMeMutation();
  const [logout] = useLogoutMutation();
  const [editing, setEditing] = useState<null | "email" | "name">(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // После правки (Escape, «Отмена», «Сохранить») и выбора фото фокус возвращается на значок, с которого начали
  const avatarButton = useRef<HTMLButtonElement>(null);
  const editButtons = useRef<Record<"email" | "name", HTMLButtonElement | null>>({ email: null, name: null });
  const lastEdited = useRef<null | "email" | "name">(null);
  // Длинное имя обрезается многоточием — тогда полное имя в подсказке title
  const nameHeading = useRef<HTMLHeadingElement>(null);
  const nameCut = useTextCut(nameHeading, `${displayName(user) ?? ""}|${editing ?? ""}`);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (editing || !lastEdited.current) return;
    editButtons.current[lastEdited.current]?.focus();
    lastEdited.current = null;
  }, [editing]);

  // Пока картинка обрабатывается, аватар disabled и фокус с него слетает — возвращаем, когда снова активен
  const wasBusy = useRef(false);
  useEffect(() => {
    if (photoBusy) wasBusy.current = true;
    else if (wasBusy.current) { wasBusy.current = false; avatarButton.current?.focus(); }
  }, [photoBusy]);

  const pickPhoto = () => {
    setPhotoError(null);
    fileInput.current?.click();
  };

  const onPhoto = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    avatarButton.current?.focus();
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return setPhotoError(t("Выберите картинку PNG, JPG, WEBP или GIF."));
    if (file.size > MAX_SOURCE_BYTES) return setPhotoError(t("Файл больше 10 МБ. Выберите картинку поменьше."));
    try {
      setPhotoBusy(true);
      setAvatar(await imageFileToAvatar(file));
      setNotice(t("Фото профиля обновлено."));
    } catch {
      setPhotoError(t("Не удалось обработать картинку. Попробуйте другой файл."));
    } finally {
      setPhotoBusy(false); // аватар снова активен — фокус вернёт эффект ниже
    }
  };

  const onRemovePhoto = () => {
    removeAvatar();
    setPhotoError(null);
    avatarButton.current?.focus(); // кнопка «Удалить фото» пропадает — фокус не теряется
    setNotice(t("Фото профиля удалено."));
  };

  const startEdit = (field: "email" | "name") => {
    setDraft(field === "email" ? user?.email ?? "" : user?.name ?? "");
    setEmailError(null);
    setNotice(null);
    lastEdited.current = field;
    setEditing(field);
  };

  // Почта и имя хранятся в аккаунте на сервере (PATCH /users/me)
  const submitEdit = async (event: FormEvent) => {
    event.preventDefault();
    const value = draft.trim();
    if (editing === "email" && !EMAIL_RE.test(value)) return setEmailError(t("Введите почту в формате name@example.com."));
    try {
      const next = await updateMe(editing === "email" ? { email: value } : { name: value }).unwrap();
      authStore.setUser(next);
      setNotice(editing === "email" ? t("Почта сохранена.") : t("Имя сохранено."));
      setEditing(null);
    } catch (err) {
      const code = ((err as FetchBaseQueryError).data as { detail?: { code?: string } } | undefined)?.detail?.code;
      setEmailError(
        code === "email_taken" ? t("Эта почта уже зарегистрирована.")
          // Согласие на обработку ПДн отозвано — сервер не сохраняет имя (409 pdn_consent_revoked)
          : code === "pdn_consent_revoked" ? t("Вы отозвали согласие на обработку персональных данных — имя сохранить нельзя.")
          : t("Не удалось сохранить. Попробуйте ещё раз."),
      );
    }
  };

  const onLogout = async () => {
    try {
      await logout().unwrap();
    } catch {
      // Токен всё равно забываем в этом браузере
    }
    authStore.signOut();
    store.dispatch(baseApi.util.resetApiState());
  };

  return (
    <section className="rounded-2xl bg-panel p-4 ring-1 ring-line/70 sm:p-6">
      <div className="flex items-center gap-4 sm:gap-5">
        <button
          ref={avatarButton}
          type="button"
          onClick={pickPhoto}
          disabled={photoBusy}
          aria-label={profile.avatar ? t("Сменить фото профиля") : t("Загрузить фото профиля")}
          title={profile.avatar ? t("Сменить фото профиля") : t("Загрузить фото профиля")}
          aria-busy={photoBusy || undefined}
          className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <UserAvatar className="h-14 w-14 sm:h-16 sm:w-16" iconClassName="h-7 w-7" />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Camera className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-card text-ink-2 ring-1 ring-line-strong">
            <Camera className="h-3.5 w-3.5" strokeWidth={1.8} />
          </span>
        </button>
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />

        <div className="min-w-0 flex-1">
          {editing !== "name" && (
            <div className="flex min-w-0 items-center gap-1">
              {/* Имя — h2: h1 страницы «Мои объекты» над карточкой, один h1 на страницу (замечание дизайнера 22.12) */}
              <h2 ref={nameHeading} title={nameCut ? displayName(user) ?? undefined : undefined} className="truncate text-lg font-medium tracking-tight text-ink sm:text-2xl">{displayName(user) ?? t("Гость")}</h2>
              {user && !editing && (
                <button ref={(el) => { editButtons.current.name = el; }} type="button" onClick={() => startEdit("name")} aria-label={user.name ? t("Изменить имя") : t("Указать имя")}
                  title={user.name ? t("Изменить имя") : t("Указать имя")} data-edit="name" className={nameEditIcon}>
                  <Pencil className="h-4 w-4" strokeWidth={1.8} />
                </button>
              )}
            </div>
          )}
          {!user ? (
            <p className="mt-0.5 truncate text-sm text-subtle">{t("Вход не выполнен")}</p>
          ) : editing ? (
            <form noValidate onSubmit={submitEdit} className="mt-1 flex flex-wrap items-center gap-2">
              <input
                type={editing === "email" ? "email" : "text"}
                autoFocus
                value={draft}
                maxLength={editing === "email" ? 254 : 120}
                onChange={(e) => { setDraft(e.target.value); setEmailError(null); }}
                onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }}
                placeholder={editing === "email" ? "name@example.com" : t("Как к вам обращаться")}
                aria-label={editing === "email" ? t("Новая почта") : t("Имя")}
                aria-invalid={Boolean(emailError)}
                className="h-9 w-full min-w-0 rounded-xl bg-card px-3 text-sm text-ink ring-1 ring-line-strong outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent sm:w-72"
              />
              <button type="submit" disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-strong px-4 text-sm font-medium text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active">
                <Check className="h-4 w-4" />
                {t("Сохранить")}
              </button>
              <button type="button" onClick={() => setEditing(null)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong hover:bg-panel-3">
                <X className="h-4 w-4" />
                {t("Отмена")}
              </button>
            </form>
          ) : (
            <div className="mt-0.5 flex min-w-0 items-center gap-1">
              <p className="truncate text-sm text-muted">{user.email}</p>
              <button ref={(el) => { editButtons.current.email = el; }} type="button" onClick={() => startEdit("email")} aria-label={t("Изменить почту")} title={t("Изменить почту")} data-edit="email" className={emailEditIcon}>
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            </div>
          )}
          {PROJECTS && user && !editing && <HandleRow user={user} />}
        </div>

        <div className="hidden text-right sm:block">
          <div className="text-2xl font-medium tracking-tight text-ink sm:text-[32px]">{isLoading ? "…" : total}</div>
          <div className="text-xs text-muted sm:text-sm">{t("Созданных объектов")}</div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 max-lg:mt-5">
        {profile.avatar && (
          <button type="button" onClick={onRemovePhoto} className={linkButton}>
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            {t("Удалить фото")}
          </button>
        )}
        {user && !editing && (
          <button type="button" onClick={onLogout} className={linkButton}>
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.8} />
            {t("Выйти")}
          </button>
        )}
        {!user && (
          <>
            <button type="button" onClick={() => authStore.openDialog("login")} className="inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-3 py-1 text-xs font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active">
              <LogIn className="h-3.5 w-3.5" strokeWidth={1.8} />
              {t("Войти")}
            </button>
            <button type="button" onClick={() => authStore.openDialog("register")} className={linkButton}>
              <UserPlus className="h-3.5 w-3.5" strokeWidth={1.8} />
              {t("Зарегистрироваться")}
            </button>
          </>
        )}
        <span className="ml-auto text-sm text-muted sm:hidden">{t("Объектов")}: {isLoading ? "…" : total}</span>
      </div>

      <div aria-live="polite" className="mt-3 space-y-1 text-xs">
        {photoBusy && <p className="text-muted">{t("Обработка…")}</p>}
        {photoError && <p role="alert" className="text-danger">{photoError}</p>}
        {emailError && <p role="alert" className="text-danger">{emailError}</p>}
        {authNotice && !notice && <p className="text-success">{authNotice}</p>}
        {notice && !photoError && !emailError && <p className="text-success">{notice}</p>}
        <p className="text-muted">
          {user
            ? t("Имя и почта хранятся в аккаунте. Фото пока сохраняется только в этом браузере.")
            : t("Без входа объекты привязаны к этому браузеру. Войдите или зарегистрируйтесь — они перейдут в аккаунт.")}
        </p>
      </div>
    </section>
  );
}

/** Текст в элементе не помещается (truncate): пересчёт при смене текста и размера */
function useTextCut(ref: RefObject<HTMLElement | null>, key: string) {
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) { setCut(false); return; }
    const check = () => setCut(el.scrollWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, key]);
  return cut;
}
