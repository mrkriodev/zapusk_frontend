import { Factory, Library } from "lucide-react";
import ComingSoon from "./ComingSoon";
import FactoryOrderObject from "./FactoryOrderObject";
import VendorEntry from "../Factory/VendorEntry";

/* Русские строки — ключи перевода; t() применяется внутри ComingSoon */

export const FactoryPage = () => (
  <ComingSoon
    title="Фабрика"
    icon={Factory}
    intro={<><FactoryOrderObject /><VendorEntry /></>}
    notice={{
      title: "Заказы на производство — на следующем шаге",
      text: "Сейчас открыто подключение фабрикантов. Оформление заказа, запрос цен и выбор исполнителя появятся после проверки первых производств.",
    }}
    heading="Следующая остановка — реальный мир"
    subtitle="Настройте производство детали: от материала до доставки"
    features={[
      { title: "Техническое задание", text: "Выбор модели, материала, технологии производства, количества и срока." },
      { title: "Партнёр и доставка", text: "Производственный партнёр, адрес и способ доставки." },
      { title: "Расчёт заказа", text: "Стоимость изготовления, доставки и инженерной проверки." },
      { title: "Оформление заказа", text: "Отправка заказа партнёру и отслеживание статуса." },
    ]}
  />
);

export const PersonalCorePage = () => (
  <ComingSoon
    title="Личное ядро знаний"
    icon={Library}
    heading="Сделайте знания своими"
    subtitle="Добавьте документы, заметки и немного о своей работе, чтобы дать ИИ-инженеру личный контекст"
    features={[
      { title: "Загрузка источников", text: "PDF, TXT, CSV или Markdown перетаскиванием или через выбор файла." },
      { title: "Личное ядро", text: "Список загруженных документов с размером и датой добавления." },
    ]}
  />
);
