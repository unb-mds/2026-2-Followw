# `unb-browser`

O UnB browser é uma biblioteca python que lê os sites públicos da UnB fora do SIGAA e devolve
modelos Pydantic. Hoje estão cobertos o cardápio do RU e o calendário acadêmico.

## Exemplo de uso

```python
from unb_browser import Campus, UnbBrowser

async with UnbBrowser() as browser:
    menu = await browser.restaurant.get_menu(
        Campus.DARCY_RIBEIRO
    )  # tuple[DailyMenu, ...]
    semester = browser.calendar.get_semester("2026.1")
```

- **Cardápio:** traz todos os dias do período informado nos links do campus. Cada dia tem
  `breakfast`, `lunch` e `dinner`, com as seções do PDF; refeição que não é servida vem `null`. Lê a
  página central do RU e só recorre à página dedicada do campus se a central falhar ou não cobrir de
  hoje em diante.
- **Calendário:** os dados oficiais de 2026 e 2027 ficam em um JSON estático, sem requisição de
  rede. A interface lê as principais datas de 2025.2 no [arquivo histórico](../core/src/calendar-history.json),
  com base no [calendário da SAA](https://saa.unb.br/wp-content/uploads/2026/01/2025_2_Calend_Ativ_Grad_06_10_2025.pdf).

Os erros derivam de `UnbBrowserError`.
