from .campus import Campus

RU_MENU_URL = "https://ru.unb.br/cardapio-refeitorio/"

RU_CAMPUS_URLS: dict[Campus, str] = {
    Campus.DARCY_RIBEIRO: "https://ru.unb.br/cardapio/",
    Campus.CEILANDIA: "https://ru.unb.br/cardapio-ceilandia/",
    Campus.GAMA: "https://ru.unb.br/cardapio-gama/",
    Campus.PLANALTINA: "https://ru.unb.br/cardapio-planaltina/",
    Campus.FAZENDA_AGUA_LIMPA: "https://ru.unb.br/cardapio-fazenda-agua-limpa/",
}

DEFAULT_TIMEOUT = 30

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36"
)
