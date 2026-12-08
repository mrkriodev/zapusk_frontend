// Заявка производителя с лендинга «/» (блок «Производителям»): компания, почта и технология.
// Публичной ручки для лидов нет — данные лежат только в sessionStorage этой вкладки и подставляются
// в шаг «Компания» заявки /factory/join после входа или регистрации. Без аккаунта на сервер ничего не уходит.

export type FactoryLead = { company: string; email: string; technology: string };

const KEY = "zapusk.factoryLead";

export function saveLead(lead: FactoryLead) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(lead));
  } catch {
    /* sessionStorage недоступен — заявку заполнят вручную */
  }
}

export function peekLead(): FactoryLead | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as FactoryLead | null;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export function clearLead() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* sessionStorage недоступен */
  }
}
