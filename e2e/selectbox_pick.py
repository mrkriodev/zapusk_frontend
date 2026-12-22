"""Выбор в выпадающем списке SelectBox мышью, как пользователь на компьютере (T74, PR B).

На компьютере (pointer: fine) нажатие на поле открывает свой список сайта [data-select-list] вместо системного;
вариант выбирается нажатием, список закрывается, фокус остаётся на поле. Для сенсорных экранов — системный список.
"""
from playwright.sync_api import expect


def pick(page, select, value, focus=True):
    select.click()
    expect(select).to_have_attribute("aria-expanded", "true")
    lb = page.locator("[data-select-list]")
    expect(lb).to_have_count(1)
    expect(lb).to_be_visible()
    option = lb.locator(f'[role=option][data-value="{value}"]')
    expect(option).to_have_count(1)
    option.click()
    expect(lb).to_have_count(0)
    expect(select).to_have_value(value)
    if focus:  # поле, которое после выбора перерисовывается (строка участника), фокус может не сохранить
        expect(select).to_be_focused()
