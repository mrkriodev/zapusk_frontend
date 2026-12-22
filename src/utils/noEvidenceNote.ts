/** no_evidence с непустыми sources: пометка под ответом.
 *
 *  Тексты бэкенда (api/rag.py) SELECTED_ONLY_ANSWER и INVALID_DECISION_ANSWER сами говорят, что ответа со
 *  ссылками нет и ниже — фрагменты; серая пометка их дословно повторила бы, поэтому её нет. В остальных
 *  случаях, например блок проверки величин T151 (ссылки были, ответ скрыт), — нейтральная пометка.
 *  Ищем фразу в любом месте текста, а не только в начале: в чате Лаборатории dialog_knowledge может
 *  поставить перед ответом CORE_FALLBACK_NOTE («В приложенных файлах ответа нет; …»). */
const SELF_EXPLAINING = [
  'Модель не сформировала ответ со ссылками', // SELECTED_ONLY_ANSWER
  'Модель не смогла дать проверяемый ответ', // INVALID_DECISION_ANSWER
];

export const UNCONFIRMED_NOTE = 'Ответ не подтверждён — проверьте фрагменты ниже.';

export function noEvidenceSourcesNote(answer: string | null | undefined): string | null {
  const text = (answer ?? '').trim();
  return SELF_EXPLAINING.some((phrase) => text.includes(phrase)) ? null : UNCONFIRMED_NOTE;
}
