CAS_BASE_URL = "https://autenticacao.unb.br"
CAS_LOGIN_URL = f"{CAS_BASE_URL}/sso-server/login"

CAS_SERVICE_URL = "https://sig.unb.br/sigaa/login/cas"

SIGAA_BASE_URL = "https://sigaa.unb.br"
SIGAA_COOKIE_DOMAIN = "sigaa.unb.br"
MATERIAL_DOWNLOAD_HOSTS = ("sigaa.unb.br", "arquivos.unb.br")

SESSION_COOKIE_NAME = "JSESSIONID"

PROFILE_EDIT_PATH = "/sigaa/portais/discente/perfil.jsf"
VACATION_ENROLLMENT_TERM_PATH = (
    "/sigaa/graduacao/solicitacao_turma/termo_turma_ferias.jsf"
)
DASHBOARD_PATH = "/sigaa/portais/discente/discente.jsf"
REPORT_IMAGES = {
    "/shared/img/instituicao/ufrn.gif",
    "/shared/img/instituicao/sinfo.gif",
    "/sigaa/img/celular.jpg",
    "/shared/javascript/ext-1.1/docs/resources/print.gif",
}
REPORT_STYLES = {
    "/shared/css/ufrn.css",
    "/shared/css/ufrn_relatorio.css",
    "/shared/css/ufrn_print.css",
    "/sigaa/css/atestado_matricula.css",
}
REPORT_JAWR_LOADER_PATH = "/shared/jsBundles/jawr_loader.js"
REPORT_JAWR_CSS_MAPPING = "/shared/cssBundles"
REPORT_JAWR_BUNDLES = frozenset({"/bundles/css/sigaa_base.css"})
REPORT_JAWR_STYLES = {
    "/css/ufrn_relatorio.css": "/shared/css/ufrn_relatorio.css",
    "/css/ufrn_print.css": "/shared/css/ufrn_print.css",
}
INSTITUTIONAL_EVALUATION_QUESTIONNAIRE_PATH = "/sigaa/avaliacao/discente.jsf"
PORTAL_PATH = "/sigaa/verPortalDiscente.do"
LOGIN_LANDING_PATH = "/sigaa/paginaInicial.do"
LOGON_NOTICE_PATH = "/sigaa/telaAvisoLogon.jsf"
CLASSROOMS_PATH = "/sigaa/portais/discente/turmas.jsf"
PARTICIPANTS_PATH = "/sigaa/ava/participantes.jsf"
CLASSROOM_BASE_PATH = "/sigaa/ava/"
CLASSROOM_HOME_PATH = f"{CLASSROOM_BASE_PATH}index.jsf"
LOGOUT_PATH = "/sigaa/logar.do?dispatch=logOff"
# Quem tem mais de um vínculo para nesta tela antes do portal.
LINKS_PATH = "/sigaa/vinculos.jsf"
LINK_CHOICE_PATH = "/sigaa/escolhaVinculo.do"
# Placeholder de quem não tem foto; aluno pode subir arquivo com o mesmo nome.
NO_PICTURE_URL = f"{SIGAA_BASE_URL}/sigaa/img/no_picture.png"

PUBLIC_HOME_PATH = "/sigaa/public/home.jsf"
PUBLIC_CLASSROOMS_PATH = "/sigaa/public/turmas/listar.jsf"
PUBLIC_SUBJECTS_PATH = "/sigaa/public/componentes/busca_componentes.jsf"
PUBLIC_COURSES_PATH = "/sigaa/public/curso/lista.jsf?nivel=G"
PUBLIC_CURRICULA_PATH = "/sigaa/public/curso/curriculo.jsf"
PUBLIC_PROFESSORS_PATH = "/sigaa/public/docente/busca_docentes.jsf"
PUBLIC_PROFESSOR_PROFILE_PATH = "/sigaa/public/docente/portal.jsf"
PUBLIC_PROFESSOR_DISCIPLINES_PATH = "/sigaa/public/docente/disciplinas.jsf"

DEFAULT_TIMEOUT = 15
PIN_NODE_TIMEOUT = 2
# Páginas e formulários do SIGAA são ISO-8859-1, sem `accept-charset`.
SIGAA_CHARSET = "iso-8859-1"
PARTICIPANTS_TIMEOUT = 60

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36"
)
