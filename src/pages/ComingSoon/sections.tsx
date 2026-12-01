import { Box, CreditCard, Factory, History, Library, ShoppingCart, Store } from "lucide-react";
import ComingSoon from "./ComingSoon";
import FactoryOrderObject from "./FactoryOrderObject";
import VendorEntry from "../Factory/VendorEntry";

/* Русские строки — ключи перевода; t() применяется внутри ComingSoon */

export const ModelplacePage = () => (
  <ComingSoon
    title="Моделплейс"
    icon={Store}
    heading="Хорошие идеи уже обрели форму"
    subtitle="Готовые инженерные решения, созданные сообществом"
    features={[
      { title: "Каталог моделей", text: "Кронштейны, турбины, сопла и радиаторы с фильтрами по категориям." },
      { title: "Поиск", text: "Поиск моделей по названию, автору и характеристикам." },
      { title: "Карточка модели", text: "Форматы STEP/IGES, материал, масса, габариты, статус проверки и цена лицензии." },
      { title: "Публикация", text: "Публикация своей модели с выбором лицензий и цены." },
    ]}
  />
);

export const FactoryPage = () => (
  <ComingSoon
    title="Фабрика"
    icon={Factory}
    intro={<><FactoryOrderObject /><VendorEntry /></>}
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

export const StudioPage = () => (
  <ComingSoon
    title="Студия"
    icon={Box}
    heading="Доработка модели в студии"
    subtitle="Редактирование сгенерированной геометрии и подготовка к производству"
    features={[
      { title: "3D-просмотр", text: "Вращение, масштаб и сечения модели прямо в браузере." },
      { title: "Редактирование", text: "Изменение параметров и геометрии без нового запроса в чат." },
      { title: "Версии", text: "Сравнение ревизий модели и возврат к предыдущим." },
      { title: "Экспорт", text: "Выгрузка в STL, STEP и IGES." },
    ]}
  />
);

export const ActivityPage = () => (
  <ComingSoon
    title="История активности"
    icon={History}
    heading="История активности"
    subtitle="Ваши модели, публикации и заказы в одном месте"
    features={[
      { title: "Показатели", text: "Число ваших моделей, публикаций в Моделплейсе и заказов." },
      { title: "Последние действия", text: "Созданные и купленные модели, добавленные источники знаний." },
    ]}
  />
);

export const OrdersPage = () => (
  <ComingSoon
    title="Заказы"
    icon={ShoppingCart}
    heading="Заказы"
    subtitle="Производственные заказы и их статус"
    features={[
      { title: "Список заказов", text: "Модель, ревизия, материал, масса и габариты по каждому заказу." },
      { title: "Статус производства", text: "Подтверждён, в производстве, отправлен, доставлен — с датами." },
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

export const PlanPage = () => (
  <ComingSoon
    title="Тарифный план"
    icon={CreditCard}
    heading="Тарифный план"
    subtitle="Лимиты токенов, проектов и личных источников знаний"
    features={[
      { title: "Использование", text: "Расход токенов за месяц и число личных источников." },
      { title: "Тарифы MIN, PRO и MAX", text: "Сравнение лимитов и смена тарифа." },
    ]}
  />
);
