"""Выбор в выпадающем списке SelectBox мышью, как пользователь на компьютере (T74, PR B).

На компьютере (pointer: fine) нажатие на поле открывает свой список сайта [data-select-list] вместо системного:
фокус переходит в список (у него то же имя, что у поля), select на это время скрыт из дерева доступности.
Вариант выбирается нажатием, список закрывается, фокус возвращается на поле. На сенсорных экранах — системный список.
"""
from playwright.sync_api import expect


def pick(page, select, value, focus=True):
    # У открытого списка то же имя, что у поля: get_by_label находит и его — уточняем до самого select
    select = select.and_(page.locator("select"))
    select.click()
    expect(select).to_have_attribute("data-select-open", "true")
    lb = page.locator("[data-select-list]")
    expect(lb).to_have_count(1)
    expect(lb).to_be_visible()
    expect(lb).to_be_focused()
    option = lb.locator(f'[role=option][data-value="{value}"]')
    expect(option).to_have_count(1)
    option.click()
    expect(lb).to_have_count(0)
    expect(select).to_have_value(value)
    expect(select).not_to_have_attribute("aria-hidden", "true")
    if focus:  # поле, которое после выбора перерисовывается (строка участника), фокус может не сохранить
        expect(select).to_be_focused()
