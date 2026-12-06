/**
 * Данные компании для /about и JSON-LD Organization. Реквизиты — из фирменного бланка АО «ЗАПУСК».
 * Телефона у компании на сайте нет — не добавлять.
 */
export const COMPANY = {
  name: "ZAPUSK",
  legalName: "АО «ЗАПУСК»",
  tagline: "Инженерная ИИ платформа",
  url: "https://zapusk.io",
  site: "zapusk.io",
  email: "info@zapusk.io",
  logo: "https://zapusk.io/apple-touch-icon.png",
  ceo: "Лоскутов Игорь Николаевич",
  ogrn: "1267700116914",
  inn: "9706062260",
  kpp: "770601001",
  okpo: "94629827",
  address: {
    postalCode: "119180",
    locality: "г. Москва",
    street: "вн. тер. г. муниципальный округ Якиманка, ул. Большая Полянка, д. 7/10, стр. 3, помещ. 17/2/1",
  },
} as const;

export const companyAddress = () => `${COMPANY.address.postalCode}, ${COMPANY.address.locality}, ${COMPANY.address.street}`;

/** Реквизиты строками «Подпись: значение» — для блока на странице и кнопки «Скопировать реквизиты» */
export const REQUISITES: { label: string; value: string }[] = [
  { label: "Полное наименование", value: COMPANY.legalName },
  { label: "ОГРН", value: COMPANY.ogrn },
  { label: "ИНН", value: COMPANY.inn },
  { label: "КПП", value: COMPANY.kpp },
  { label: "ОКПО", value: COMPANY.okpo },
  { label: "Юридический адрес", value: companyAddress() },
  { label: "Электронная почта", value: COMPANY.email },
];

/** Текст для буфера обмена — всегда по-русски, как в документах */
export const requisitesText = () => REQUISITES.map((r) => `${r.label}: ${r.value}`).join("\n");

/** JSON-LD Organization (schema.org) */
export function organizationLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: COMPANY.name,
    legalName: COMPANY.legalName,
    alternateName: "ЗАПУСК",
    description: COMPANY.tagline,
    url: COMPANY.url,
    email: COMPANY.email,
    logo: COMPANY.logo,
    taxID: COMPANY.inn,
    address: {
      "@type": "PostalAddress",
      postalCode: COMPANY.address.postalCode,
      addressLocality: "Москва",
      streetAddress: COMPANY.address.street,
      addressCountry: "RU",
    },
    employee: { "@type": "Person", name: COMPANY.ceo, jobTitle: "Генеральный директор" },
  };
}
