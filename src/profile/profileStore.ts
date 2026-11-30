import { useSyncExternalStore } from "react";

// Фото и почта профиля. На сервере ручек профиля пока нет (GET/PATCH /users/me → 404),
// поэтому данные хранятся в этом браузере (localStorage). Когда backend появится — заменить на API.
export type LocalProfile = { avatar?: string; email?: string };

const STORAGE_KEY = "zapusk.profile";
export const AVATAR_SIZE = 256;
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function read(): LocalProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as LocalProfile) : {};
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

let current: LocalProfile = read();
const listeners = new Set<() => void>();

function save(next: LocalProfile) {
  // Бросает ошибку, если браузер не дал сохранить (переполнено хранилище)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  current = next;
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const useProfile = () => useSyncExternalStore(subscribe, () => current);

export const setAvatar = (avatar: string) => save({ ...current, avatar });
export const removeAvatar = () => {
  const { avatar: _removed, ...rest } = current;
  void _removed;
  save(rest);
};
export const setEmail = (email: string) => save({ ...current, email: email.trim() });

/** Обрезает картинку по центру до квадрата и уменьшает до 256×256 (JPEG). */
export function imageFileToAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("canvas"));
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode"));
    };
    img.src = url;
  });
}
