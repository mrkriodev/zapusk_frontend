import { Fragment, type ReactNode } from "react";
import { getLang, t } from "../../i18n/i18n";
import { LEGAL_ACCEPTANCE, legalPath, type LegalDocSlug } from "../../constants/legal";
import type { LegalAcceptance } from "../../api/repository/AuthApi";

const docLink = "font-medium text-accent-text underline-offset-2 hover:underline";

/** Переведённая строка с подстановкой ссылок на документы: t("… {terms} …") + { terms: ["terms", "Пользовательского соглашения"] }.
 *  Каждая ссылка — в новой вкладке (target=_blank, rel=noopener); внутри label она отметку не переключает
 *  (активация label не срабатывает на интерактивном потомке — ссылке). */
export function withDocLinks(template: string, links: Record<string, [LegalDocSlug, string]>): ReactNode[] {
  return t(template).split(/(\{\w+\})/).map((part, i) => {
    const link = /^\{(\w+)\}$/.exec(part)?.[1];
    const target = link ? links[link] : undefined;
    if (!target) return <Fragment key={i}>{part}</Fragment>;
    return (
      <a key={i} href={legalPath(target[0])} target="_blank" rel="noopener noreferrer" className={docLink} data-legal-doc={target[0]}>
        {t(target[1])}
      </a>
    );
  });
}

/** Тело legal_acceptance для API: версии документов и язык интерфейса, на котором пользователь их принял */
export const legalAcceptance = (): LegalAcceptance => ({ ...LEGAL_ACCEPTANCE, lang: getLang() });
