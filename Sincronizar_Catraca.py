#!/usr/bin/env python3
"""
Sincronizar_Catraca.py — Módulo de Sincronização em Tempo Real (Control iD ⇄ ERP)
────────────────────────────────────────────────────────────────────────────────
ARQUITETURA DE ALTA PERFORMANCE (LATÊNCIA SUB-SEGUNDO):
• Conexões HTTP persistentes com reaproveitamento de sessão (Zero re-login desnecessário)
• Polling paralelo multithread (ThreadPoolExecutor): todas as catracas são checadas SIMULTANEAMENTE
• Consultas indexadas por ID no SQLite do iDFace (load_objects com id > last_id: ~15ms)
• Sem escritas repetitivas em memória Flash/EEPROM (relógio e monitor calibrados apenas no início)
• Ciclo de detecção de 2 segundos (detecção imediata de passagens)
• Fila pesada do ERP (fotos e cadastros) isolada em thread de background (não trava passagens)
• Deduplicação inteligente e envio instantâneo ao Webhook com notificação push

Uso padrão: python Sincronizar_Catraca.py
"""

import json
import sys
import os
import ssl
import time
import socket
import urllib.request
import urllib.error
import subprocess
import threading
from datetime import datetime, timezone, date
from concurrent.futures import ThreadPoolExecutor, as_completed, TimeoutError as FuturesTimeoutError

# Timeout global de socket para impedir travamento infinito em leituras de rede/DNS
socket.setdefaulttimeout(10)

# Batimento cardíaco monitorado pelo Watchdog anti-congelamento
ULTIMO_BATIMENTO_LOOP = time.time()


def desativar_quickedit_windows():
    """
    Desativa o 'Modo de Edição Rápida' (QuickEdit Mode) e 'Insert Mode' do console Windows (cmd.exe).
    CAUSA RAIZ DE CONGELAMENTO NO WINDOWS: Quando o QuickEdit está ativo e alguém clica dentro da
    janela preta do terminal, o Windows congela todas as threads que escrevem no stdout (print) até
    que Enter seja pressionado ou a janela seja fechada/reaberta!
    Compatível com Python 32-bit e 64-bit no Windows 10/11.
    """
    if sys.platform != "win32":
        return
    try:
        import ctypes
        from ctypes import wintypes
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.GetStdHandle.argtypes = [wintypes.DWORD]
        kernel32.GetStdHandle.restype = wintypes.HANDLE
        kernel32.GetConsoleMode.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        kernel32.GetConsoleMode.restype = wintypes.BOOL
        kernel32.SetConsoleMode.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        kernel32.SetConsoleMode.restype = wintypes.BOOL

        # STD_INPUT_HANDLE = -10 (0xFFFFFFF6 como DWORD)
        STD_INPUT_HANDLE = wintypes.DWORD(-10 & 0xFFFFFFFF)
        h_stdin = kernel32.GetStdHandle(STD_INPUT_HANDLE)
        INVALID_HANDLE_VALUE = wintypes.HANDLE(-1).value
        if h_stdin and h_stdin != INVALID_HANDLE_VALUE:
            mode = wintypes.DWORD()
            if kernel32.GetConsoleMode(h_stdin, ctypes.byref(mode)):
                ENABLE_QUICK_EDIT_MODE = 0x0040
                ENABLE_INSERT_MODE = 0x0020
                ENABLE_EXTENDED_FLAGS = 0x0080
                new_mode = (mode.value & ~ENABLE_QUICK_EDIT_MODE & ~ENABLE_INSERT_MODE) | ENABLE_EXTENDED_FLAGS
                kernel32.SetConsoleMode(h_stdin, wintypes.DWORD(new_mode))
    except Exception:
        pass


# ══════════════════════════════════════════════════════════════
#  BLINDAGEM DE CONSOLE E ENCODING WINDOWS (UTF-8 TOTAL)
# ══════════════════════════════════════════════════════════════
if sys.platform == "win32":
    desativar_quickedit_windows()
    try:
        os.system("chcp 65001 >nul 2>&1")
    except Exception:
        pass
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    if hasattr(sys.stderr, "reconfigure"):
        try:
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

LOG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "catraca_sync.log")
_raw_print = print

def log_print(*args, **kwargs):
    """Print blindado: nunca encerra o script por erro de encoding de caracteres ou console nulo."""
    if sys.stdout is not None:
        try:
            _raw_print(*args, **kwargs)
        except (UnicodeEncodeError, OSError):
            try:
                enc = getattr(sys.stdout, "encoding", None) or "ascii"
                safe_args = [str(a).encode(enc, errors="replace").decode(enc, errors="replace") for a in args]
                _raw_print(*safe_args, **kwargs)
            except Exception:
                pass
        except Exception:
            pass

    try:
        msg = " ".join(str(a) for a in args)
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(f"[{timestamp}] {msg}\n")
    except Exception:
        pass

def safe_status_write(text):
    """Escrita segura de status na mesma linha do console, imune a erros de codepage."""
    if sys.stdout is not None:
        try:
            sys.stdout.write(text)
            sys.stdout.flush()
        except (UnicodeEncodeError, OSError):
            try:
                enc = getattr(sys.stdout, "encoding", None) or "ascii"
                sys.stdout.write(text.encode(enc, errors="replace").decode(enc, errors="replace"))
                sys.stdout.flush()
            except Exception:
                pass
        except Exception:
            pass

print = log_print

# ══════════════════════════════════════════════════════════════
#  CONFIGURAÇÕES GERAIS
# ══════════════════════════════════════════════════════════════
DEFAULT_SERVER_URL = "https://impacto-edu.net"

SERVER_URL = os.environ.get("SERVER_URL", DEFAULT_SERVER_URL)
for arg in sys.argv:
    if arg.startswith("--server="):
        SERVER_URL = arg.split("=", 1)[1].strip()

NETLIFY_URL   = SERVER_URL.rstrip('/')
CATRACA_SENHA = "Pass1081$"
CATRACA_LOGIN = "admin"

CATRACAS = [
    # Mestre iD Next (Centraliza todos os cadastros, biometrias e logs de Entrada [Portal 2 / Comp 810373889] e Saída Rua das Garças [Portal 1 / Comp 810373890])
    {"nome": "Portaria Médio - PRINCIPAL", "ip": "192.168.1.150", "id": "0M0200/02638E", "porta": 80, "tipo": "mestre", "senha": "Pass1081$"},
    # Catraca Bidirecional FUND1 (Entrada [Portal 2 / Comp 810373889] e Saída [Portal 1 / Comp 810373890] - lados invertidos idênticos à .150)
    {"nome": "Portaria FUND1- PRINCIPAL",  "ip": "192.168.1.155", "id": "0M0200/02639C", "porta": 80, "tipo": "mestre", "senha": "Pass1081$"},
    # Catraca Autônoma de Entrada
    {"nome": "Portaria PRINCIPAL -INF",   "ip": "192.168.1.105", "id": "0M0200/0262CE", "porta": 80, "tipo": "entrada"},
]

WEBHOOK_URL = f"{NETLIFY_URL}/api/portaria/webhook"

SSL_CTX = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE

STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "catraca_state.json")
def garantir_instancia_unica():
    """
    Garante que processos em segundo plano não fiquem duplicados.
    Se estiver rodando como console interativo (python.exe), encerra processos ocultos (pythonw.exe).
    Se estiver rodando em segundo plano (pythonw.exe), NÃO encerra a si próprio!
    """
    if sys.platform == "win32":
        try:
            exe_name = os.path.basename(sys.executable).lower()
            my_pid = os.getpid()
            if "pythonw" not in exe_name:
                # Se estamos abrindo uma janela interativa (python.exe), encerra processos ocultos (pythonw.exe)
                subprocess.run(["taskkill", "/F", "/IM", "pythonw.exe"], capture_output=True)
            else:
                # Se estamos rodando como pythonw.exe, mata apenas OUTROS processos pythonw, nunca a si mesmo
                cmd = f'powershell -NoProfile -Command "Get-Process pythonw -ErrorAction SilentlyContinue | Where-Object {{ $_.Id -ne {my_pid} }} | Stop-Process -Force"'
                subprocess.run(cmd, shell=True, capture_output=True)
        except Exception:
            pass


# Pool de sessões em memória para reaproveitamento (evita login toda hora)
# Chave: IP da catraca -> {"url": base_url, "session": session_token, "lock": Lock}
SESSION_POOL = {}
POOL_LOCK = threading.Lock()

# Cache de presenças do dia e histórico persistente de IDs de log para evitar reprocessamento na virada do dia
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
hoje_iso_global = date.today().strftime('%Y_%m_%d')
CACHE_ENTRADA_FILE        = os.path.join(BASE_DIR, f"sincronizados_entrada_{hoje_iso_global}.txt")
CACHE_ENTRADA_LOGS_FILE   = os.path.join(BASE_DIR, f"sincronizados_entrada_logs_{hoje_iso_global}.txt")
CACHE_SAIDA_FILE          = os.path.join(BASE_DIR, f"sincronizados_saida_{hoje_iso_global}.txt")
CACHE_NEGADOS_FILE        = os.path.join(BASE_DIR, f"sincronizados_negados_{hoje_iso_global}.txt")
CACHE_LOGS_HISTORICO_FILE = os.path.join(BASE_DIR, "sincronizados_logs_historico.txt")

MEM_ENTRADAS_HOJE      = set()
MEM_ENTRADAS_LOGS_HOJE = set()
MEM_SAIDAS_HOJE        = set()
MEM_LOGS_NEGADOS_HOJE  = set()
MEM_LOGS_HISTORICOS    = set()
ULTIMA_ENTRADA_ALUNO   = {}
CONFIG_MULTIPLAS_ENTRADAS = False
CACHE_LOCK             = threading.Lock()

# Bloqueio de Saida nas Catracas Bidirecionais (.150 -> Portal 1 / Saida .154, e .155 -> Portal 1 / Saida FUND1)
BLOQUEIO_SAIDA_GROUP_NAME = "EDU_BLOQUEIO_SAIDA_SOZINHO"
BLOQUEIO_SAIDA_RULE_NAME  = "EDU_REGRA_BLOQUEIO_SAIDA"
BLOQUEIO_SAIDA_TZ_NAME    = "EDU_24H_BLOQUEIO"
BLOQUEIO_SAIDA_STATE      = {
    "ready": False,
    "group_id": None,
    "rule_id": None,
    "portal_id": None,
    "tz_id": None,
    "error_logged": False,
    "audit_logged": False,
    "lock": threading.Lock(),
}
BLOQUEIO_SAIDA_155_STATE  = {
    "ready": False,
    "group_id": None,
    "rule_id": None,
    "portal_id": None,
    "tz_id": None,
    "error_logged": False,
    "audit_logged": False,
    "lock": threading.Lock(),
}


def obter_data_log_iso(ts):
    """Retorna a data real do log da catraca no formato YYYY_MM_DD (sem contaminar dias diferentes)."""
    if not ts:
        return date.today().strftime('%Y_%m_%d')
    try:
        return datetime.fromtimestamp(int(ts), timezone.utc).strftime('%Y_%m_%d')
    except Exception:
        return date.today().strftime('%Y_%m_%d')


def is_log_de_hoje(ts):
    """Verifica se o timestamp do log da catraca pertence estritamente à data de hoje."""
    return obter_data_log_iso(ts) == date.today().strftime('%Y_%m_%d')


def carregar_caches_locais():
    global hoje_iso_global, CACHE_ENTRADA_FILE, CACHE_ENTRADA_LOGS_FILE, CACHE_SAIDA_FILE, CACHE_NEGADOS_FILE
    hoje_iso = date.today().strftime('%Y_%m_%d')
    if hoje_iso != hoje_iso_global:
        hoje_iso_global = hoje_iso
        CACHE_ENTRADA_FILE      = os.path.join(BASE_DIR, f"sincronizados_entrada_{hoje_iso}.txt")
        CACHE_ENTRADA_LOGS_FILE = os.path.join(BASE_DIR, f"sincronizados_entrada_logs_{hoje_iso}.txt")
        CACHE_SAIDA_FILE        = os.path.join(BASE_DIR, f"sincronizados_saida_{hoje_iso}.txt")
        CACHE_NEGADOS_FILE      = os.path.join(BASE_DIR, f"sincronizados_negados_{hoje_iso}.txt")
        with CACHE_LOCK:
            MEM_ENTRADAS_HOJE.clear()
            MEM_ENTRADAS_LOGS_HOJE.clear()
            MEM_SAIDAS_HOJE.clear()
            MEM_LOGS_NEGADOS_HOJE.clear()
            ULTIMA_ENTRADA_ALUNO.clear()

    legacy_cache_file = os.path.join(BASE_DIR, f"sincronizados_{hoje_iso}.txt")

    with CACHE_LOCK:
        for cf, target_set in [
            (CACHE_ENTRADA_FILE, MEM_ENTRADAS_HOJE),
            (CACHE_ENTRADA_LOGS_FILE, MEM_ENTRADAS_LOGS_HOJE),
            (CACHE_SAIDA_FILE, MEM_SAIDAS_HOJE),
            (CACHE_NEGADOS_FILE, MEM_LOGS_NEGADOS_HOJE),
            (CACHE_LOGS_HISTORICO_FILE, MEM_LOGS_HISTORICOS),
            (legacy_cache_file, MEM_ENTRADAS_HOJE)
        ]:
            if os.path.exists(cf):
                try:
                    with open(cf, "r", encoding="utf-8") as f:
                        for line in f:
                            v = line.strip()
                            if v:
                                target_set.add(v)
                except Exception:
                    pass


def sincronizar_cache_entrada_com_erp(reg_ent_erp):
    """
    Sincroniza MEM_ENTRADAS_HOJE com a verdade oficial do banco do ERP (frequencias de hoje),
    eliminando qualquer ID que tenha sido gravado indevidamente por logs de dias anteriores.
    """
    with CACHE_LOCK:
        MEM_ENTRADAS_HOJE.clear()
        for uid in reg_ent_erp:
            if uid:
                MEM_ENTRADAS_HOJE.add(str(uid))
        try:
            with open(CACHE_ENTRADA_FILE, "w", encoding="utf-8") as f:
                for uid in sorted(MEM_ENTRADAS_HOJE):
                    f.write(str(uid) + "\n")
        except Exception:
            pass


def registrar_cache_entrada(uid, log_ts=None):
    """Registra o aluno no cache de entradas de HOJE somente se o log for comprovadamente de hoje."""
    if log_ts is not None and not is_log_de_hoje(log_ts):
        return
    with CACHE_LOCK:
        MEM_ENTRADAS_HOJE.add(str(uid))
        try:
            with open(CACHE_ENTRADA_FILE, "a", encoding="utf-8") as f:
                f.write(str(uid) + "\n")
        except Exception:
            pass


def registrar_cache_log_historico(log_key):
    """Persiste a chave composta (catraca:log_id) entre dias para não reprocessar logs de ontem no startup."""
    with CACHE_LOCK:
        if str(log_key) in MEM_LOGS_HISTORICOS:
            return
        MEM_LOGS_HISTORICOS.add(str(log_key))
        try:
            with open(CACHE_LOGS_HISTORICO_FILE, "a", encoding="utf-8") as f:
                f.write(str(log_key) + "\n")
            # Compactação automática caso passe de 12.000 linhas
            if len(MEM_LOGS_HISTORICOS) > 12000 and os.path.exists(CACHE_LOGS_HISTORICO_FILE):
                with open(CACHE_LOGS_HISTORICO_FILE, "r", encoding="utf-8") as f:
                    linhas = [l.strip() for l in f if l.strip()]
                if len(linhas) > 10000:
                    ultimas = linhas[-8000:]
                    MEM_LOGS_HISTORICOS.clear()
                    MEM_LOGS_HISTORICOS.update(ultimas)
                    with open(CACHE_LOGS_HISTORICO_FILE, "w", encoding="utf-8") as fw:
                        for l in ultimas:
                            fw.write(l + "\n")
        except Exception:
            pass


def registrar_cache_entrada_log(log_id, cat_key=None):
    composite = f"{cat_key}:{log_id}" if cat_key else str(log_id)
    with CACHE_LOCK:
        MEM_ENTRADAS_LOGS_HOJE.add(str(log_id))
        MEM_ENTRADAS_LOGS_HOJE.add(composite)
        try:
            with open(CACHE_ENTRADA_LOGS_FILE, "a", encoding="utf-8") as f:
                f.write(composite + "\n")
        except Exception:
            pass
    registrar_cache_log_historico(composite)


def registrar_cache_saida(log_id, cat_key=None):
    composite = f"{cat_key}:{log_id}" if cat_key else str(log_id)
    with CACHE_LOCK:
        MEM_SAIDAS_HOJE.add(str(log_id))
        MEM_SAIDAS_HOJE.add(composite)
        try:
            with open(CACHE_SAIDA_FILE, "a", encoding="utf-8") as f:
                f.write(composite + "\n")
        except Exception:
            pass
    registrar_cache_log_historico(composite)


def registrar_cache_negado(log_id, cat_key=None):
    composite = f"{cat_key}:{log_id}" if cat_key else str(log_id)
    with CACHE_LOCK:
        MEM_LOGS_NEGADOS_HOJE.add(str(log_id))
        MEM_LOGS_NEGADOS_HOJE.add(composite)
        try:
            with open(CACHE_NEGADOS_FILE, "a", encoding="utf-8") as f:
                f.write(composite + "\n")
        except Exception:
            pass
    registrar_cache_log_historico(composite)


def carregar_estado_catracas():
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def salvar_estado_catracas(estado):
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(estado, f, indent=2)
    except Exception:
        pass


def post_json(url, body, cookie=None, timeout=6):
    """Executa requisição HTTP POST JSON com timeout otimizado."""
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    if cookie:
        req.add_header("Cookie", f"session={cookie}")
    try:
        ctx = SSL_CTX if url.startswith("https") else None
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
            return json.loads(r.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as e:
        err_msg = e.read().decode("utf-8", errors="replace")[:300]
        raise RuntimeError(f"HTTP {e.code}: {err_msg}")


def registrar_log_movimentacao_erp(
    acao,
    titulo,
    descricao,
    direcao="bidirecional",
    categoria="reconciliacao",
    status="sucesso",
    dispositivo_id=None,
    dispositivo_nome=None,
    dispositivo_ip=None,
    aluno_id=None,
    aluno_nome=None,
    numeric_id=None,
    detalhes=None,
):
    """Envia log estruturado do daemon local para o ERP em thread não-bloqueante."""
    payload = {
        "daemon_log": True,
        "direcao": direcao,
        "categoria": categoria,
        "acao": acao,
        "titulo": titulo,
        "descricao": descricao,
        "status": status,
        "origem": "daemon_python",
        "ator_nome": "Sincronizar_Catraca.py",
        "dispositivo_id": dispositivo_id,
        "dispositivo_nome": dispositivo_nome,
        "dispositivo_ip": dispositivo_ip,
        "aluno_id": aluno_id,
        "aluno_nome": aluno_nome,
        "numeric_id": numeric_id,
        "detalhes": detalhes,
    }
    url_log = f"{NETLIFY_URL}/api/portaria/sync-queue"

    def _send():
        try:
            post_json(url_log, payload, timeout=4)
        except Exception:
            pass

    threading.Thread(target=_send, daemon=True).start()


def autenticar_catraca(cat):
    """Realiza autenticação com a catraca tentando senhas e protocolos configurados."""
    ip, porta = cat["ip"], cat.get("porta", 80)
    candidatos = []
    if porta == 443:
        candidatos = [f"https://{ip}:{porta}"]
    elif porta == 80:
        candidatos = [f"http://{ip}:{porta}"]
    else:
        candidatos = [f"http://{ip}:{porta}", f"https://{ip}:{porta}"]

    senhas = []
    if cat.get("senha"):
        senhas.append(cat["senha"])
    if cat.get("password"):
        senhas.append(cat["password"])
    if CATRACA_SENHA not in senhas:
        senhas.append(CATRACA_SENHA)
    if "Pass1081" not in senhas:
        senhas.append("Pass1081")

    for url in candidatos:
        for pwd in senhas:
            try:
                r = post_json(f"{url}/login.fcgi", {"login": CATRACA_LOGIN, "password": pwd}, timeout=3)
                if r and r.get("session"):
                    return url, r["session"]
            except Exception:
                pass
    return None, None


def obter_sessao_ativa(cat, force_new=False):
    """Reaproveita a sessão existente na memória ou autentica se expirada."""
    ip = cat["ip"]
    with POOL_LOCK:
        sess_info = SESSION_POOL.get(ip)
        if sess_info and not force_new:
            return sess_info["url"], sess_info["session"]

    # Autenticar
    url, session = autenticar_catraca(cat)
    if url and session:
        with POOL_LOCK:
            SESSION_POOL[ip] = {"url": url, "session": session, "cat": cat}
        return url, session
    return None, None


def call_catraca_fcgi(cat, endpoint, body, timeout=3):
    """Chama um endpoint fcgi na catraca com reconexão automática se a sessão expirar."""
    url, session = obter_sessao_ativa(cat)
    if not url or not session:
        raise RuntimeError(f"Catraca {cat.get('nome') or cat.get('ip')} offline ou sem sessao ativa")

    full_url = f"{url}/{endpoint.lstrip('/')}"
    try:
        return post_json(full_url, body, cookie=session, timeout=timeout)
    except Exception as e:
        # Se deu 401 Unauthorized ou erro de sessão, renovar sessão e retentar 1 vez
        err_str = str(e).lower()
        if "401" in err_str or "session" in err_str or "unauthorized" in err_str:
            url, session = obter_sessao_ativa(cat, force_new=True)
            if url and session:
                return post_json(f"{url}/{endpoint.lstrip('/')}", body, cookie=session, timeout=timeout)
        raise e


# ══════════════════════════════════════════════════════════════
#  MANUTENÇÃO DE HARDWARE (EXECUTADA APENAS NO STARTUP / A CADA 6H)
# ══════════════════════════════════════════════════════════════
def sincronizar_relogio_catraca(cat):
    now = datetime.now()
    try:
        call_catraca_fcgi(cat, "set_system_time.fcgi", {
            "day": now.day, "month": now.month, "year": now.year,
            "hour": now.hour, "minute": now.minute, "second": now.second
        }, timeout=4)
        return True
    except Exception:
        return False


def configurar_monitor(cat):
    from urllib.parse import urlparse
    p = urlparse(WEBHOOK_URL)
    hostname = p.hostname
    porta = str(p.port or (443 if p.scheme == "https" else 80))
    query_parts = []
    dev_id = cat.get("id") or cat.get("ip") or ""
    dev_tipo = cat.get("tipo", "entrada")
    if dev_id:
        query_parts.append(f"device_id={dev_id}")
    query_parts.append(f"sentido={dev_tipo}")

    path = p.path
    if query_parts:
        path = f"{path}?{'&'.join(query_parts)}"

    try:
        call_catraca_fcgi(cat, "set_configuration.fcgi", {
            "monitor": {
                "request_timeout": "5000",
                "hostname": hostname,
                "port": porta,
                "path": path,
            }
        }, timeout=4)
        return True
    except Exception:
        return False


def inicializar_hardware_catracas(catracas):
    """Executado uma vez na inicialização para calibrar relógio e configurar monitor."""
    print("  [CONFIG] Calibrando relógios e parâmetros de monitoramento nas catracas...")
    resumo_cats = []
    for cat in catracas:
        nome = cat["nome"]
        ip = cat["ip"]
        url, session = obter_sessao_ativa(cat)
        if not url:
            print(f"     [AVISO] {nome} ({ip}): Não foi possível autenticar neste momento.")
            resumo_cats.append({"id": cat.get("id"), "nome": nome, "ip": ip, "online": False})
            continue

        relogio_ok = sincronizar_relogio_catraca(cat)
        monitor_ok = configurar_monitor(cat)
        status_rel = "Relógio OK" if relogio_ok else "Relógio falhou"
        status_mon = "Monitor OK" if monitor_ok else "Monitor sem suporte"
        print(f"     [OK] {nome} ({ip}): Conectado via {url[:5]}! [{status_rel} | {status_mon}]")
        resumo_cats.append({"id": cat.get("id"), "nome": nome, "ip": ip, "online": True, "relogio_ok": relogio_ok, "monitor_ok": monitor_ok})

    online_count = sum(1 for c in resumo_cats if c.get("online"))
    registrar_log_movimentacao_erp(
        acao="DAEMON_INICIALIZACAO",
        titulo=f"Daemon local iniciado ({online_count}/{len(resumo_cats)} catraca(s) online)",
        descricao=f"Sincronizar_Catraca.py inicializado e calibrado: {online_count} de {len(resumo_cats)} catraca(s) conectada(s).",
        direcao="bidirecional",
        categoria="comando_hardware",
        status="sucesso" if online_count > 0 else "aviso",
        detalhes={"catracas": resumo_cats},
    )


# ══════════════════════════════════════════════════════════════
#  LEITURA ULTRA RÁPIDA DE LOGS (INDEXADO POR ID - ~15ms)
# ══════════════════════════════════════════════════════════════
def obter_id_maximo_catraca(cat):
    """Obtém o ID máximo real de log gravado na memória física da catraca."""
    for ord_clause in [["id", "descending"], None]:
        try:
            body = {"object": "access_logs", "limit": 1}
            if ord_clause:
                body["order"] = ord_clause
            r = call_catraca_fcgi(cat, "load_objects.fcgi", body, timeout=3)
            logs = r.get("access_logs", []) if r else []
            if logs:
                return logs[0].get("id", 0)
        except Exception:
            pass

    # Fallback seguro: lê até 50 registros e acha o max ID
    try:
        r = call_catraca_fcgi(cat, "load_objects.fcgi", {"object": "access_logs", "limit": 50}, timeout=3)
        logs = r.get("access_logs", []) if r else []
        if logs:
            return max([l.get("id", 0) for l in logs], default=0)
    except Exception:
        pass
    return 0


def buscar_novos_logs_catraca(cat, last_log_id):
    """
    Busca de altíssimo desempenho com auto-recuperação de cursor:
    • Se last_log_id > 0: Faz query direta no SQLite da catraca: WHERE id > last_log_id.
    • Se a catraca retornar vazio e last_log_id > 0:
      Verifica se o cursor salvo não é superior ao ID máximo real do equipamento (ex: 75722 vs 200).
      Se for superior, auto-corrige o cursor para o ID máximo real da catraca!
    """
    now_ts = int(datetime.now().timestamp())
    ts_limite = now_ts - 86400  # 24 horas

    if last_log_id > 0:
        for ord_asc in [["id", "ascending"], None]:
            body = {
                "object": "access_logs",
                "where": {"access_logs": {"id": {">": last_log_id}}},
                "limit": 100,
            }
            if ord_asc:
                body["order"] = ord_asc
            try:
                r = call_catraca_fcgi(cat, "load_objects.fcgi", body, timeout=3)
                logs = r.get("access_logs", []) if r else []
                if logs:
                    return sorted(logs, key=lambda x: x.get("id", 0))
                # Se respondeu com sucesso mas lista vazia, a query é válida
                break
            except Exception:
                continue

        # Se não retornou nada, checar se o cursor não está à frente do ID máximo do equipamento
        max_id_real = obter_id_maximo_catraca(cat)
        if max_id_real > 0 and last_log_id > max_id_real:
            print(f"  [AUTO-FIX] [{cat['nome']}] Cursor salvo ({last_log_id}) > ID real da catraca ({max_id_real}). Sincronizando registros recentes!")
            cursor_corrigido = max(0, max_id_real - 30)
            try:
                r_fix = call_catraca_fcgi(cat, "load_objects.fcgi", {
                    "object": "access_logs",
                    "where": {"access_logs": {"id": {">": cursor_corrigido}}},
                    "limit": 50,
                }, timeout=3)
                logs_fix = r_fix.get("access_logs", []) if r_fix else []
                if logs_fix:
                    return sorted(logs_fix, key=lambda x: x.get("id", 0))
            except Exception:
                pass
        return []

    # Se last_log_id == 0 (primeira execução), busca os logs de hoje
    body_init = {
        "object": "access_logs",
        "where": {"access_logs": {"time": {">=": ts_limite}}},
        "limit": 500,
    }
    try:
        r = call_catraca_fcgi(cat, "load_objects.fcgi", body_init, timeout=5)
        logs = r.get("access_logs", []) if r else []
        if logs:
            return sorted(logs, key=lambda x: x.get("id", 0))
    except Exception:
        pass

    # Fallback para os últimos 50 registros
    try:
        r_fb = call_catraca_fcgi(cat, "load_objects.fcgi", {"object": "access_logs", "limit": 50}, timeout=4)
        logs_fb = r_fb.get("access_logs", []) if r_fb else []
        return sorted(logs_fb, key=lambda x: x.get("id", 0))
    except Exception:
        return []


# ══════════════════════════════════════════════════════════════
#  ENVIO AO WEBHOOK DO ERP
# ══════════════════════════════════════════════════════════════
def formatar_hora(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%H:%M:%S") if ts else "?"


def enviar_para_webhook(log_entry, cat, tipo_override=None):
    user_id   = log_entry.get("user_id", 0)
    log_id    = log_entry.get("id", 0)
    portal_id = log_entry.get("portal_id") or log_entry.get("portal") or 0
    comp_id   = log_entry.get("component_id") or 0
    reader_id = log_entry.get("reader_id") or 0
    direction = log_entry.get("direction")
    door_id   = log_entry.get("door_id") or log_entry.get("door") or 0

    cat_ip = cat.get("ip", "")
    cat_id = cat.get("id", "")

    rule_id   = log_entry.get("identification_rule_id") or 0

    # ── REGRA DE OURO DA ESCOLA (CONTROL ID ID NEXT) ──
    # As catracas .150 e .155 registram entrada e saída dependendo da rota física (ambas com lados invertidos):
    # • Rota Principal (Portal 2 / Comp 810373889): ENTRADA
    # • Outra Rota (Portal 1 / Comp 810373890): SAÍDA
    # A catraca .105 (INF) continua SEMPRE ENTRADA!
    is_saida_150 = (
        (cat_ip == "192.168.1.150" or cat_id == "0M0200/02638E") and
        (portal_id in (1, 101) or comp_id == 810373890 or door_id == 1)
    )
    is_saida_155 = (
        (cat_ip == "192.168.1.155" or cat_id == "0M0200/02639C") and
        (portal_id in (1, 101) or comp_id == 810373890 or door_id == 1)
    )
    is_catraca_154 = (cat_ip == "192.168.1.154" or cat_id == "0M0200/0263A6" or cat.get("tipo") == "saida")

    if tipo_override:
        tipo = tipo_override
    elif is_saida_150 or is_saida_155 or is_catraca_154:
        tipo = "saida"
    else:
        tipo = "entrada"

    # Se for saída na rota do Terminal Remoto .154, atribuir ao dispositivo da saída; na .155 mantém o ID da .155
    disp_id = "0M0200/0263A6" if tipo == "saida" and (cat_ip == "192.168.1.150" or cat_id == "0M0200/02638E") else (cat.get("id") or cat["ip"])
    access_event = log_entry.get("event")

    payload = {
        "device_id": disp_id,
        "master_device_id": cat_id,
        "portal_id": portal_id,
        "component_id": comp_id,
        "reader_id": reader_id,
        "identification_rule_id": rule_id,
        "direction": direction,
        "door_id":   door_id,
        "access_event": access_event,
        "tipo": tipo,
        "sentido": tipo,
        "event_type": tipo,
        "object_changes": [{
            "object": "access_logs",
            "type":   "inserted",
            "values": {
                "id":           log_id,
                "user_id":      user_id,
                "time":         log_entry.get("time", 0),
                "event":        access_event,
                "portal_id":    portal_id,
                "component_id": comp_id,
                "reader_id":    reader_id,
                "identification_rule_id": rule_id,
                "direction":    direction,
                "door_id":      door_id,
                "tipo":         tipo,
                "sentido":      tipo,
            }
        }],
    }
    return post_json(WEBHOOK_URL, payload, timeout=6)


# ══════════════════════════════════════════════════════════════
#  BLOQUEIO DE SAÍDA NA CATRACA MESTRE .150 (MODO 1 - REGRAS LOCAIS)
# ══════════════════════════════════════════════════════════════
def eh_catraca_mestre_150(cat):
    ip = str(cat.get("ip") or "").strip()
    cid = str(cat.get("id") or "").strip()
    return ip == "192.168.1.150" or cid == "0M0200/02638E"


def eh_catraca_bidirecional_155(cat):
    ip = str(cat.get("ip") or "").strip()
    cid = str(cat.get("id") or "").strip()
    return ip == "192.168.1.155" or cid == "0M0200/02639C"


def eh_catraca_com_bloqueio_saida(cat):
    return eh_catraca_mestre_150(cat) or eh_catraca_bidirecional_155(cat)


def _obter_estado_bloqueio(cat):
    if eh_catraca_bidirecional_155(cat):
        return BLOQUEIO_SAIDA_155_STATE
    return BLOQUEIO_SAIDA_STATE


def carregar_todos_objetos_catraca(cat, obj_name, where=None, fields=None, timeout=5):
    """Carrega todos os registros de uma tabela Control iD paginando por limit/offset com proteção contra loop."""
    resultados = []
    offset = 0
    page_size = 1000
    prev_lote = None
    for _ in range(50):
        body = {"object": obj_name, "limit": page_size, "offset": offset}
        if where:
            body["where"] = where
        if fields:
            body["fields"] = fields
        r = call_catraca_fcgi(cat, "load_objects.fcgi", body, timeout=timeout)
        lote = (r or {}).get(obj_name, [])
        if not lote:
            break
        if prev_lote is not None and lote == prev_lote:
            # Firmware ignorou offset: faz leitura única sem limit
            body_full = {"object": obj_name}
            if where:
                body_full["where"] = where
            if fields:
                body_full["fields"] = fields
            r_full = call_catraca_fcgi(cat, "load_objects.fcgi", body_full, timeout=timeout)
            return (r_full or {}).get(obj_name, []) or resultados
        resultados.extend(lote)
        prev_lote = lote
        if len(lote) < page_size:
            break
        offset += page_size
    return resultados


def detectar_portal_saida_catraca(cat):
    """
    Identifica com segurança o portal de SAÍDA vs ENTRADA em catracas bidirecionais (.150 e .155).
    Prioridade 1: component_id real nos access_logs (810373890 = Saida, 810373889 = Entrada),
    pois os nomes de fabrica dos portais na controladora podem estar invertidos fisicamente.
    Prioridade 2: Portal 1 = Saida / Portal 2 = Entrada (padrao fisico destas catracas).
    Prioridade 3: Nomes dos portais (fallback apenas se nao houver IDs 1 e 2).
    """
    r_portals = call_catraca_fcgi(cat, "load_objects.fcgi", {"object": "portals"}, timeout=4)
    portals = (r_portals or {}).get("portals", [])
    if len(portals) < 2:
        return None, None, f"Catraca {cat.get('ip')} retornou {len(portals)} portal(is); sao necessarios 2 portais distintos (Entrada e Saida)."

    portal_ids = {int(p.get("id") or 0) for p in portals}
    exit_portal_id = None
    entry_portal_id = None

    # 1. Prioridade maxima: component_id real gravado nos access_logs de usuarios reconhecidos
    try:
        r_logs = call_catraca_fcgi(cat, "load_objects.fcgi", {
            "object": "access_logs",
            "limit": 150,
            "order": ["id", "descending"]
        }, timeout=4)
        for l in (r_logs or {}).get("access_logs", []):
            if int(l.get("user_id") or 0) <= 0:
                continue
            pid = int(l.get("portal_id") or l.get("portal") or 0)
            cid = int(l.get("component_id") or 0)
            if pid <= 0 or pid not in portal_ids:
                continue
            if exit_portal_id is None and cid == 810373890 and pid != entry_portal_id:
                exit_portal_id = pid
            if entry_portal_id is None and cid == 810373889 and pid != exit_portal_id:
                entry_portal_id = pid
            if exit_portal_id and entry_portal_id:
                break
    except Exception:
        pass

    # 2. Fallback deterministico pelo mapeamento fisico invertido (Portal 1 = Saida, Portal 2 = Entrada)
    if exit_portal_id is None and 1 in portal_ids and 2 in portal_ids:
        if entry_portal_id != 1:
            exit_portal_id = 1
            if entry_portal_id is None:
                entry_portal_id = 2

    # 3. Ultimo recurso: nomes dos portais
    if exit_portal_id is None:
        for p in portals:
            pid = int(p.get("id") or 0)
            pname = str(p.get("name") or "").lower()
            is_exit_name = any(k in pname for k in ("saida", "saída", "garcas", "garças", "exit", "extern")) and ("entrada" not in pname)
            is_entry_name = any(k in pname for k in ("entrada", "entry", "principal", "medio", "médio")) and ("saida" not in pname and "saída" not in pname)
            if is_exit_name and exit_portal_id is None and pid != entry_portal_id:
                exit_portal_id = pid
            if is_entry_name and entry_portal_id is None and pid != exit_portal_id:
                entry_portal_id = pid

    if not exit_portal_id or exit_portal_id == entry_portal_id:
        resumo = ", ".join([f"ID={p.get('id')}('{p.get('name', '')}')" for p in portals])
        return None, entry_portal_id, f"Nao foi possivel distinguir Portal de Saida vs Entrada com seguranca [{resumo}]."

    return exit_portal_id, entry_portal_id, None


def detectar_portal_saida_150(cat):
    return detectar_portal_saida_catraca(cat)


def garantir_estrutura_bloqueio_saida(cat):
    """
    Cria/valida de forma idempotente na catraca bidirecional (.150 ou .155):
    1) Grupo EDU_BLOQUEIO_SAIDA_SOZINHO
    2) TimeZone 24h EDU_24H_BLOQUEIO
    3) AccessRule type=0 (bloqueio) EDU_REGRA_BLOQUEIO_SAIDA
    4) Vinculo exclusivo ao Portal de Saida (nunca Entrada)
    """
    if not eh_catraca_com_bloqueio_saida(cat):
        return False

    state = _obter_estado_bloqueio(cat)
    ip_tag = f".{str(cat.get('ip') or '').split('.')[-1]}" if cat.get("ip") else str(cat.get("id") or "")

    with state["lock"]:
        if state["ready"] and state["group_id"]:
            return True

        try:
            exit_pid, entry_pid, err_msg = detectar_portal_saida_catraca(cat)
            if not exit_pid:
                if not state["error_logged"]:
                    print(f"  [BLOQUEIO-SAIDA] [AVISO] {err_msg}")
                    state["error_logged"] = True
                return False

            # 1. Grupo de bloqueio
            r_grp = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "groups",
                "where": {"groups": {"name": BLOQUEIO_SAIDA_GROUP_NAME}}
            }, timeout=4)
            grps = (r_grp or {}).get("groups", [])
            if grps:
                group_id = int(grps[0]["id"])
            else:
                cr = call_catraca_fcgi(cat, "create_objects.fcgi", {
                    "object": "groups",
                    "values": [{"name": BLOQUEIO_SAIDA_GROUP_NAME}]
                }, timeout=4)
                group_id = int((cr or {}).get("ids", [0])[0])

            # 2. Horario 24h
            r_tz = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "time_zones",
                "where": {"time_zones": {"name": BLOQUEIO_SAIDA_TZ_NAME}}
            }, timeout=4)
            tzs = (r_tz or {}).get("time_zones", [])
            if tzs:
                tz_id = int(tzs[0]["id"])
            else:
                cr = call_catraca_fcgi(cat, "create_objects.fcgi", {
                    "object": "time_zones",
                    "values": [{"name": BLOQUEIO_SAIDA_TZ_NAME}]
                }, timeout=4)
                tz_id = int((cr or {}).get("ids", [0])[0])

            r_sp = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "time_spans",
                "where": {"time_spans": {"time_zone_id": tz_id}}
            }, timeout=4)
            if not (r_sp or {}).get("time_spans"):
                try:
                    call_catraca_fcgi(cat, "create_objects.fcgi", {
                        "object": "time_spans",
                        "values": [{
                            "time_zone_id": tz_id,
                            "start": 0,
                            "end": 86399,
                            "sun": 1, "mon": 1, "tue": 1, "wed": 1, "thu": 1, "fri": 1, "sat": 1,
                            "hol1": 1, "hol2": 1, "hol3": 1,
                        }]
                    }, timeout=4)
                except Exception:
                    call_catraca_fcgi(cat, "create_objects.fcgi", {
                        "object": "time_spans",
                        "values": [{
                            "time_zone_id": tz_id,
                            "start": 0,
                            "end": 86399,
                            "sun": 1, "mon": 1, "tue": 1, "wed": 1, "thu": 1, "fri": 1, "sat": 1,
                        }]
                    }, timeout=4)

            # 3. Regra de acesso type=0 (Bloqueio - prioridade maxima sobre regras de liberacao)
            r_ar = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "access_rules",
                "where": {"access_rules": {"name": BLOQUEIO_SAIDA_RULE_NAME}}
            }, timeout=4)
            rules = (r_ar or {}).get("access_rules", [])
            if rules:
                rule_id = int(rules[0]["id"])
                if int(rules[0].get("type", 0)) != 0:
                    call_catraca_fcgi(cat, "modify_objects.fcgi", {
                        "object": "access_rules",
                        "values": {"type": 0, "priority": 0},
                        "where": {"access_rules": {"id": rule_id}}
                    }, timeout=4)
            else:
                cr = call_catraca_fcgi(cat, "create_objects.fcgi", {
                    "object": "access_rules",
                    "values": [{"name": BLOQUEIO_SAIDA_RULE_NAME, "type": 0, "priority": 0}]
                }, timeout=4)
                rule_id = int((cr or {}).get("ids", [0])[0])

            if not (group_id and tz_id and rule_id):
                return False

            # 4. Vincular regra ao horario 24h
            r_artz = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "access_rule_time_zones",
                "where": {"access_rule_time_zones": {"access_rule_id": rule_id, "time_zone_id": tz_id}}
            }, timeout=4)
            if not (r_artz or {}).get("access_rule_time_zones"):
                call_catraca_fcgi(cat, "create_objects.fcgi", {
                    "object": "access_rule_time_zones",
                    "values": [{"access_rule_id": rule_id, "time_zone_id": tz_id}]
                }, timeout=4)

            # 5. Vincular regra ao grupo de bloqueio
            r_gar = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "group_access_rules",
                "where": {"group_access_rules": {"group_id": group_id, "access_rule_id": rule_id}}
            }, timeout=4)
            if not (r_gar or {}).get("group_access_rules"):
                call_catraca_fcgi(cat, "create_objects.fcgi", {
                    "object": "group_access_rules",
                    "values": [{"group_id": group_id, "access_rule_id": rule_id}]
                }, timeout=4)

            # 6. Vincular regra EXCLUSIVAMENTE ao Portal de Saida (remove qualquer outro portal por seguranca)
            r_par = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "portal_access_rules",
                "where": {"portal_access_rules": {"access_rule_id": rule_id}}
            }, timeout=4)
            portais_atuais = [int(x["portal_id"]) for x in (r_par or {}).get("portal_access_rules", []) if x.get("portal_id")]
            for pid_atual in portais_atuais:
                if pid_atual != exit_pid:
                    call_catraca_fcgi(cat, "destroy_objects.fcgi", {
                        "object": "portal_access_rules",
                        "where": {"portal_access_rules": {"portal_id": pid_atual, "access_rule_id": rule_id}}
                    }, timeout=4)
            if exit_pid not in portais_atuais:
                call_catraca_fcgi(cat, "create_objects.fcgi", {
                    "object": "portal_access_rules",
                    "values": [{"portal_id": exit_pid, "access_rule_id": rule_id}]
                }, timeout=4)

            state["ready"] = True
            state["group_id"] = group_id
            state["rule_id"] = rule_id
            state["portal_id"] = exit_pid
            state["tz_id"] = tz_id
            state["error_logged"] = False
            print(f"  [BLOQUEIO-SAIDA] Estrutura ativa na {ip_tag}: Grupo={group_id} | Regra={rule_id} (type=0) | Portal Saida={exit_pid} (Entrada={entry_pid} preservada)")
            return True
        except Exception as e:
            if not state["error_logged"]:
                print(f"  [BLOQUEIO-SAIDA] [AVISO] Nao foi possivel configurar regra na {ip_tag}: {e}")
                state["error_logged"] = True
            return False


def garantir_estrutura_bloqueio_saida_150(cat):
    return garantir_estrutura_bloqueio_saida(cat)


def aplicar_bloqueio_saida_usuario(cat, numeric_id, deve_bloquear):
    """Atualiza imediatamente o vinculo de bloqueio de saida de um aluno nas catracas .150 ou .155."""
    if not eh_catraca_com_bloqueio_saida(cat):
        return
    if not garantir_estrutura_bloqueio_saida(cat):
        return
    state = _obter_estado_bloqueio(cat)
    block_gid = state.get("group_id")
    if not block_gid:
        return
    ip_label = ".150/.154" if eh_catraca_mestre_150(cat) else f".{str(cat.get('ip') or '').split('.')[-1]}"
    try:
        r_ug = call_catraca_fcgi(cat, "load_objects.fcgi", {
            "object": "user_groups",
            "where": {"user_groups": {"user_id": int(numeric_id), "group_id": int(block_gid)}}
        }, timeout=3)
        ja_vinculado = bool((r_ug or {}).get("user_groups"))
        if deve_bloquear and not ja_vinculado:
            call_catraca_fcgi(cat, "create_objects.fcgi", {
                "object": "user_groups",
                "values": [{"user_id": int(numeric_id), "group_id": int(block_gid)}]
            }, timeout=3)
            print(f"     [BLOQUEIO-SAIDA] ID {numeric_id}: saida BLOQUEADA na {ip_label} (entrada mantida).")
        elif not deve_bloquear and ja_vinculado:
            call_catraca_fcgi(cat, "destroy_objects.fcgi", {
                "object": "user_groups",
                "where": {"user_groups": {"user_id": int(numeric_id), "group_id": int(block_gid)}}
            }, timeout=3)
            print(f"     [BLOQUEIO-SAIDA] ID {numeric_id}: saida LIBERADA na {ip_label}.")
    except Exception as e:
        print(f"     [BLOQUEIO-SAIDA] [AVISO] Falha ao atualizar ID {numeric_id} na {ip_label}: {e}")


def aplicar_bloqueio_saida_usuario_150(cat, numeric_id, deve_bloquear):
    aplicar_bloqueio_saida_usuario(cat, numeric_id, deve_bloquear)


def sincronizar_bloqueio_saida_em_lote(catracas):
    """
    Auditoria automatica e auto-cura:
    Busca no ERP todos os alunos ativos que NAO podem sair sozinhos e garante que
    exatamente esses alunos estejam no grupo de bloqueio de saida das catracas .150 e .155.
    Executa no startup e a cada 5 minutos em background, sem travar passagens.
    """
    alvos_bloqueio = [c for c in catracas if eh_catraca_com_bloqueio_saida(c)]
    if not alvos_bloqueio:
        return

    url_rules = f"{NETLIFY_URL}/api/portaria/sync-queue?limit=1&include_exit_rules=1"
    try:
        req = urllib.request.Request(url_rules, method="GET")
        req.add_header("User-Agent", "EduImpacto Local Sync Daemon")
        ctx = SSL_CTX if url_rules.startswith("https") else None
        with urllib.request.urlopen(req, timeout=10, context=ctx) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
    except Exception:
        return

    if not data.get("exit_rules_synced"):
        return

    bloquear_ativo = bool(data.get("bloquear_saida_nao_autorizados", True))
    bloqueados_erp = set(int(x) for x in data.get("bloqueados_saida_ids", []) if int(x) > 0) if bloquear_ativo else set()

    for cat in alvos_bloqueio:
        ip_tag = f".{str(cat.get('ip') or '').split('.')[-1]}" if cat.get("ip") else str(cat.get("id") or "")
        if not garantir_estrutura_bloqueio_saida(cat):
            continue

        state = _obter_estado_bloqueio(cat)
        block_gid = state.get("group_id")
        if not block_gid:
            continue

        try:
            # 1. Buscar todos os usuarios que realmente existem na memoria desta catraca (evita erro de FK no SQLite)
            users_cat = carregar_todos_objetos_catraca(cat, "users", fields=["id"], timeout=5)
            valid_device_ids = {int(u["id"]) for u in users_cat if u.get("id")}

            # 2. Buscar quem esta atualmente no grupo de bloqueio nesta catraca
            ugs_atual = carregar_todos_objetos_catraca(
                cat,
                "user_groups",
                where={"user_groups": {"group_id": int(block_gid)}},
                timeout=5
            )
            atuais_bloqueados = {int(ug["user_id"]) for ug in ugs_atual if ug.get("user_id")}

            alvo_bloqueados = bloqueados_erp & valid_device_ids
            para_adicionar = sorted(alvo_bloqueados - atuais_bloqueados)
            para_remover = sorted(atuais_bloqueados - alvo_bloqueados)

            # 3. Adicionar faltantes em lotes de 50 (com fallback individual se necessario)
            adicionados_ok = 0
            for i in range(0, len(para_adicionar), 50):
                chunk = para_adicionar[i:i + 50]
                try:
                    call_catraca_fcgi(cat, "create_objects.fcgi", {
                        "object": "user_groups",
                        "values": [{"user_id": uid, "group_id": int(block_gid)} for uid in chunk]
                    }, timeout=6)
                    adicionados_ok += len(chunk)
                except Exception:
                    for uid in chunk:
                        try:
                            call_catraca_fcgi(cat, "create_objects.fcgi", {
                                "object": "user_groups",
                                "values": [{"user_id": uid, "group_id": int(block_gid)}]
                            }, timeout=3)
                            adicionados_ok += 1
                        except Exception:
                            pass

            # 4. Remover quem foi autorizado ou inativado
            removidos_ok = 0
            for uid in para_remover:
                try:
                    call_catraca_fcgi(cat, "destroy_objects.fcgi", {
                        "object": "user_groups",
                        "where": {"user_groups": {"user_id": uid, "group_id": int(block_gid)}}
                    }, timeout=3)
                    removidos_ok += 1
                except Exception:
                    pass

            if adicionados_ok > 0 or removidos_ok > 0 or not state["audit_logged"]:
                modo_txt = "ATIVO" if bloquear_ativo else "PAUSADO NO ERP"
                print(f"  [BLOQUEIO-SAIDA] [{modo_txt}] Catraca {ip_tag}: {len(alvo_bloqueados)} aluno(s) com saida bloqueada (+{adicionados_ok} bloqueado(s), -{removidos_ok} liberado(s)).")
                state["audit_logged"] = True
                if adicionados_ok > 0 or removidos_ok > 0:
                    registrar_log_movimentacao_erp(
                        acao="DAEMON_BLOQUEIO_SAIDA_LOTE",
                        titulo=f"Regra de bloqueio de saída ajustada em {cat.get('nome', ip_tag)}",
                        descricao=f"Catraca {cat.get('nome', ip_tag)} ({ip_tag}): {len(alvo_bloqueados)} bloqueado(s) no total (+{adicionados_ok} bloqueado(s), -{removidos_ok} liberado(s)). Modo: {modo_txt}.",
                        direcao="erp_para_catraca",
                        categoria="bloqueio_saida",
                        status="sucesso",
                        dispositivo_id=cat.get("id"),
                        dispositivo_nome=cat.get("nome"),
                        dispositivo_ip=cat.get("ip"),
                        detalhes={"adicionados": adicionados_ok, "removidos": removidos_ok, "total_bloqueados": len(alvo_bloqueados), "modo": modo_txt},
                    )
        except Exception as e:
            print(f"  [BLOQUEIO-SAIDA] [AVISO] Falha na auditoria em lote da {ip_tag}: {e}")


def sincronizar_bloqueio_saida_em_lote_150(catracas):
    sincronizar_bloqueio_saida_em_lote(catracas)


# ══════════════════════════════════════════════════════════════
#  CONSULTA AO ERP E FILA DE PENDÊNCIAS (BACKGROUND WORKER)
# ══════════════════════════════════════════════════════════════
def carregar_registrados_do_erp():
    global CONFIG_MULTIPLAS_ENTRADAS
    url_queue = f"{NETLIFY_URL}/api/portaria/sync-queue"
    try:
        req = urllib.request.Request(url_queue, method="GET")
        req.add_header("User-Agent", "EduImpacto Local Sync Daemon")
        ctx = SSL_CTX if url_queue.startswith("https") else None
        with urllib.request.urlopen(req, timeout=6, context=ctx) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
            reg_entrada = set(str(x) for x in data.get("registrados_entrada_hoje", data.get("registrados_hoje", [])) if x)
            reg_saida   = set(str(x) for x in data.get("registrados_saida_hoje", []) if x)
            dispositivos = data.get("dispositivos", [])
            multiplas_cfg = bool(data.get("permitir_multiplas_entradas") or (data.get("config") or {}).get("permitir_multiplas_entradas"))
            if multiplas_cfg != CONFIG_MULTIPLAS_ENTRADAS:
                CONFIG_MULTIPLAS_ENTRADAS = multiplas_cfg
                status_txt = "ATIVADO (Registrando TODAS as entradas/reentradas)" if multiplas_cfg else "DESATIVADO (Apenas 1ª entrada do dia)"
                print(f"  [CONFIG ERP] Modo de Multiplas Entradas: {status_txt}")
            return reg_entrada, reg_saida, dispositivos
    except Exception as e:
        return None, None, []


def processar_fila_pendencias_erp():
    """Processa cadastros, fotos e deleções vindas do ERP sem bloquear o loop de passagens."""
    url_queue = f"{NETLIFY_URL}/api/portaria/sync-queue"
    try:
        req = urllib.request.Request(url_queue, method="GET")
        req.add_header("User-Agent", "EduImpacto Local Sync Daemon")
        ctx = SSL_CTX if url_queue.startswith("https") else None
        with urllib.request.urlopen(req, timeout=6, context=ctx) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
        
        pendentes = data.get("pendentes", [])
        if not pendentes:
            return

        bloquear_saida_ativo = bool(data.get("bloquear_saida_nao_autorizados", True))
        print(f"\n  [ERP] [Background Worker] {len(pendentes)} alteração(ões) de alunos encontrada(s) no ERP.")

        for p in pendentes:
            aluno_id   = p.get("aluno_id")
            disp_id    = p.get("dispositivo_id")
            numeric_id = p.get("numeric_id")
            nome       = p.get("nome", "")
            matricula  = p.get("matricula", "")
            foto       = p.get("foto")
            acao       = p.get("acao", "update")
            autorizado_sair_sozinho = p.get("autorizado_sair_sozinho")

            if not numeric_id or int(numeric_id) <= 0:
                # Se não há ID numérico viável para a catraca física, dá baixa para não travar a fila
                post_json(url_queue, {
                    "aluno_id": aluno_id,
                    "dispositivo_id": disp_id,
                    "status": "sincronizado",
                    "erro_detalhe": "Baixa automática: ID numérico inexistente para catraca física",
                    "foto_enviada": False
                }, timeout=4)
                continue

            alvos = CATRACAS
            if disp_id:
                if disp_id in ("192.168.1.154", "0M0200/0263A6") or "garças" in str(disp_id).lower() or "garcas" in str(disp_id).lower():
                    # Terminal remoto .154 não possui memória local (iD Next); todo cadastro e biometria deve ser gravado no Mestre .150
                    alvos = [c for c in CATRACAS if c["ip"] == "192.168.1.150" or c.get("id") == "0M0200/02638E"]
                else:
                    alvos = [c for c in CATRACAS if c["ip"] == disp_id or c.get("id") == disp_id or disp_id in c.get("nome", "")]
                if not alvos:
                    print(f"     [AVISO] Dispositivo '{disp_id}' nao corresponde a nenhuma catraca local configurada. Pulando '{nome}'.")
                    continue

            for cat in alvos:
                cat_nome = cat["nome"]
                dev_ip   = cat["ip"]
                try:
                    sess_url, sess_tok = obter_sessao_ativa(cat)
                    if not sess_url or not sess_tok:
                        print(f"     [PENDENTE] [{cat_nome}] Catraca offline/inacessivel; mantendo '{nome}' (ID {numeric_id}) na fila.")
                        continue

                    if acao == "delete":
                        try:
                            call_catraca_fcgi(cat, "destroy_objects.fcgi", {"object": "users", "where": {"users": {"id": numeric_id}}})
                            print(f"     [REMOVE] [{cat_nome}] Aluno '{nome}' (ID {numeric_id}) removido.")
                        except Exception as rem_ex:
                            rem_msg = str(rem_ex).lower()
                            if any(k in rem_msg for k in ("timed out", "timeout", "offline", "connection", "urlopen", "refused", "reset")):
                                raise
                            print(f"     [REMOVE] [{cat_nome}] Aluno '{nome}' (ID {numeric_id}) já removido ou inexistente ({rem_ex}).")
                        
                        post_json(url_queue, {
                            "aluno_id": aluno_id,
                            "dispositivo_id": disp_id or dev_ip,
                            "status": "sincronizado",
                            "foto_enviada": False,
                            "acao": "delete",
                            "aluno_nome": nome,
                            "numeric_id": numeric_id,
                            "dispositivo_nome": cat_nome,
                            "dispositivo_ip": dev_ip,
                        }, timeout=4)
                    else:
                        user_saved = False
                        try:
                            res_create = call_catraca_fcgi(cat, "create_objects.fcgi", {
                                "object": "users",
                                "values": [{"id": numeric_id, "name": nome[:30], "registration": str(matricula)}]
                            })
                            if res_create is not None:
                                user_saved = True
                        except Exception as create_ex:
                            create_msg = str(create_ex).lower()
                            if any(k in create_msg for k in ("timed out", "timeout", "offline", "connection", "urlopen", "refused", "reset")):
                                raise
                            res_mod = call_catraca_fcgi(cat, "modify_objects.fcgi", {
                                "object": "users",
                                "values": {"name": nome[:30], "registration": str(matricula)},
                                "where":  {"users": {"id": numeric_id}}
                            })
                            if res_mod is not None:
                                user_saved = True

                        if not user_saved:
                            raise RuntimeError(f"Falha ao gravar usuario {numeric_id} na catraca {cat_nome}")

                        # Garante vínculo do aluno ao Grupo Padrão 1 (obrigatório para liberar giro do braço na Control iD)
                        r_ug_padrao = call_catraca_fcgi(cat, "load_objects.fcgi", {
                            "object": "user_groups",
                            "where": {"user_groups": {"user_id": int(numeric_id), "group_id": 1}}
                        })
                        if not (r_ug_padrao or {}).get("user_groups"):
                            call_catraca_fcgi(cat, "create_objects.fcgi", {
                                "object": "user_groups",
                                "values": [{"user_id": int(numeric_id), "group_id": 1}]
                            })

                        # Atualiza bloqueio de saida nas catracas bidirecionais (.150 e .155) conforme flag autorizado_sair_sozinho
                        if eh_catraca_com_bloqueio_saida(cat) and autorizado_sair_sozinho is not None:
                            deve_bloquear = bloquear_saida_ativo and (not bool(autorizado_sair_sozinho))
                            aplicar_bloqueio_saida_usuario(cat, numeric_id, deve_bloquear)

                        print(f"     [ALUNO] [{cat_nome}] Aluno '{nome}' sincronizado.")

                        foto_enviada = False
                        erro_foto_msg = None
                        if foto and isinstance(foto, str) and len(foto) > 50:
                            try:
                                import base64
                                clean_b64 = foto.split(',')[-1] if ',' in foto else foto
                                img_bytes = base64.b64decode(clean_b64)
                                url, session = obter_sessao_ativa(cat)
                                if url and session:
                                    def _enviar_foto_catraca():
                                        now_ts = int(time.time())
                                        req_url = f"{url}/user_set_image.fcgi?user_id={numeric_id}&session={session}&timestamp={now_ts}"
                                        req = urllib.request.Request(req_url, data=img_bytes, method="POST")
                                        req.add_header("Content-Type", "application/octet-stream")
                                        req.add_header("Cookie", f"session={session}")
                                        ctx = SSL_CTX if url.startswith("https") else None
                                        with urllib.request.urlopen(req, timeout=8, context=ctx) as r:
                                            raw_resp = r.read().decode("utf-8", errors="ignore")
                                            try:
                                                return json.loads(raw_resp)
                                            except Exception:
                                                return {"success": True}

                                    resp_foto = _enviar_foto_catraca()
                                    if resp_foto.get("success") is False:
                                        erros_lista = resp_foto.get("errors") or []
                                        # Auto-cura para Erro Código 3 ("Face exists"): se o rosto já estava preso em um ID órfão antigo, remove o órfão e reenvia!
                                        for err_item in erros_lista:
                                            if err_item.get("code") == 3:
                                                match_uid = (err_item.get("info") or {}).get("match_user_id")
                                                if match_uid and int(match_uid) != int(numeric_id):
                                                    print(f"     [AUTO-HEAL] [{cat_nome}] Biometria de '{nome}' estava vinculada ao ID órfão {match_uid}. Removendo ID {match_uid} e reenviando para {numeric_id}...")
                                                    try:
                                                        call_catraca_fcgi(cat, "destroy_objects.fcgi", {
                                                            "object": "users",
                                                            "where": {"users": {"id": int(match_uid)}}
                                                        })
                                                        resp_foto = _enviar_foto_catraca()
                                                        registrar_log_movimentacao_erp(
                                                            acao="DAEMON_AUTOHEAL_BIOMETRIA",
                                                            titulo=f"Auto-cura de biometria órfã ({nome})",
                                                            descricao=f"Biometria de '{nome}' estava presa ao ID órfão {match_uid} em {cat_nome}. ID órfão removido e foto reenviada para ID {numeric_id}.",
                                                            direcao="erp_para_catraca",
                                                            categoria="foto_facial",
                                                            status="aviso",
                                                            dispositivo_id=cat.get("id"),
                                                            dispositivo_nome=cat_nome,
                                                            dispositivo_ip=dev_ip,
                                                            aluno_id=str(aluno_id),
                                                            aluno_nome=nome,
                                                            numeric_id=numeric_id,
                                                            detalhes={"match_uid_removido": match_uid},
                                                        )
                                                    except Exception:
                                                        pass
                                                elif match_uid and int(match_uid) == int(numeric_id):
                                                    resp_foto["success"] = True

                                    if resp_foto.get("success") is not False:
                                        foto_enviada = True
                                        print(f"     [FOTO] [{cat_nome}] Foto de '{nome}' validada e gravada na biometria.")
                                    else:
                                        erros_lista = resp_foto.get("errors") or []
                                        msg_c = erros_lista[0].get("message", "Foto recusada") if erros_lista else "Foto recusada pela catraca"
                                        erro_foto_msg = f"Biometria recusada pela catraca ({msg_c})"
                                        print(f"     [AVISO FOTO] [{cat_nome}] '{nome}' (ID {numeric_id}): {erro_foto_msg}")
                            except Exception as f_ex:
                                erro_foto_msg = f"Falha ao transmitir foto: {str(f_ex)[:120]}"

                        payload_queue = {
                            "aluno_id": aluno_id,
                            "dispositivo_id": disp_id or dev_ip,
                            "status": "sincronizado",
                            "foto_enviada": foto_enviada,
                            "acao": acao,
                            "aluno_nome": nome,
                            "numeric_id": numeric_id,
                            "dispositivo_nome": cat_nome,
                            "dispositivo_ip": dev_ip,
                        }
                        if erro_foto_msg:
                            payload_queue["erro_detalhe"] = erro_foto_msg
                        post_json(url_queue, payload_queue, timeout=4)
                except Exception as ex:
                    err_txt = str(ex)[:200]
                    err_low = err_txt.lower()
                    is_transient = any(k in err_low for k in ("timed out", "timeout", "offline", "connection", "urlopen", "refused", "reset", "sessao"))
                    if is_transient:
                        with POOL_LOCK:
                            SESSION_POOL.pop(dev_ip, None)
                    print(f"     [FALHA] [{cat_nome}] Nao foi possivel sincronizar '{nome}' (ID {numeric_id}): {err_txt}")
                    try:
                        post_json(url_queue, {
                            "aluno_id": aluno_id,
                            "dispositivo_id": disp_id or dev_ip,
                            "status": "pendente" if is_transient else "erro",
                            "erro_detalhe": f"{'Aguardando reconexao: ' if is_transient else ''}{err_txt}"[:200],
                            "acao": acao,
                            "aluno_nome": nome,
                            "numeric_id": numeric_id,
                            "dispositivo_nome": cat_nome,
                            "dispositivo_ip": dev_ip,
                        }, timeout=4)
                    except Exception:
                        pass
    except Exception:
        pass


def reconciliar_alunos_faltantes_catracas(catracas):
    """
    Auto-cura de cadastros: compara alunos ativos do ERP com a memoria fisica de cada catraca online
    e re-enfileira automaticamente qualquer aluno ativo ausente (ex: cadastrado quando a catraca estava desligada).
    """
    url_active = f"{NETLIFY_URL}/api/portaria/sync-queue?limit=1&include_active_students=1"
    url_queue = f"{NETLIFY_URL}/api/portaria/sync-queue"
    try:
        req = urllib.request.Request(url_active, method="GET")
        req.add_header("User-Agent", "EduImpacto Local Sync Daemon")
        ctx = SSL_CTX if url_active.startswith("https") else None
        with urllib.request.urlopen(req, timeout=12, context=ctx) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
    except Exception:
        return

    if not data.get("alunos_ativos_synced"):
        return

    alunos_ativos = data.get("alunos_ativos") or []
    if not alunos_ativos:
        return

    total_reenfileirados = 0
    for cat in catracas:
        cat_id = cat.get("id") or cat["ip"]
        cat_nome = cat.get("nome", cat_id)
        try:
            sess_url, sess_tok = obter_sessao_ativa(cat)
            if not sess_url or not sess_tok:
                continue

            users_cat = carregar_todos_objetos_catraca(cat, "users", fields=["id", "registration"], timeout=5)
            if not users_cat and len(alunos_ativos) > 10:
                continue

            device_ids = set()
            device_regs = set()
            for u in users_cat:
                if u.get("id"):
                    try:
                        device_ids.add(int(u["id"]))
                    except Exception:
                        pass
                if u.get("registration"):
                    device_regs.add(str(u["registration"]).strip())

            faltantes = []
            for a in alunos_ativos:
                nid = a.get("numeric_id")
                mat = str(a.get("matricula") or "").strip()
                aid = str(a.get("id") or "").strip()
                exists = (
                    (nid and int(nid) in device_ids) or
                    (mat and mat in device_regs) or
                    (aid and aid in device_regs)
                )
                if not exists and aid:
                    faltantes.append(a)

            if faltantes:
                print(f"  [RECONCILIACAO] [{cat_nome}] {len(faltantes)} aluno(s) ativo(s) ausente(s) na catraca. Re-enfileirando...")
                registrar_log_movimentacao_erp(
                    acao="DAEMON_RECONCILIACAO_ALUNOS",
                    titulo=f"Reconciliação detectou {len(faltantes)} aluno(s) ausente(s) em {cat_nome}",
                    descricao=f"Auditoria automática encontrou {len(faltantes)} aluno(s) ativo(s) do ERP ausente(s) na memória da catraca {cat_nome} e re-enfileirou para gravação.",
                    direcao="bidirecional",
                    categoria="reconciliacao",
                    status="aviso",
                    dispositivo_id=cat_id,
                    dispositivo_nome=cat_nome,
                    dispositivo_ip=cat.get("ip"),
                    detalhes={"total_faltantes": len(faltantes), "amostra": [a.get("nome") for a in faltantes[:15]]},
                )
                for a in faltantes:
                    try:
                        post_json(url_queue, {
                            "aluno_id": str(a["id"]),
                            "dispositivo_id": cat_id,
                            "status": "pendente",
                            "erro_detalhe": "Reconciliacao automatica: aluno ativo ausente na memoria da catraca"
                        }, timeout=4)
                        total_reenfileirados += 1
                    except Exception:
                        pass
        except Exception as e:
            print(f"  [RECONCILIACAO] [AVISO] Falha ao auditar {cat_nome}: {e}")

    if total_reenfileirados > 0:
        processar_fila_pendencias_erp()


def thread_background_erp():
    """Executa a checagem de filas do ERP, reconciliação diária, regras de saída e calibração de relógio em background."""
    ciclo_bg = 0
    while True:
        try:
            ciclo_bg += 1
            # 1. Processar fila de cadastros e fotos do ERP
            processar_fila_pendencias_erp()
            # 2. Atualizar cache de presencas confirmadas e modo operacional no ERP (limpando contaminações)
            reg_ent, reg_sai, _ = carregar_registrados_do_erp()
            if reg_ent is not None:
                sincronizar_cache_entrada_com_erp(reg_ent)
            # 3. No startup (ciclo 1) e a cada 5 minutos (15 ciclos de 20s), auditar alunos ausentes e bloqueio de saida
            if ciclo_bg == 1 or ciclo_bg % 15 == 0:
                reconciliar_alunos_faltantes_catracas(CATRACAS)
                sincronizar_bloqueio_saida_em_lote(CATRACAS)
            # 4. A cada 60 segundos (3 ciclos de 20s), auditar e recuperar qualquer log de hoje que tenha ficado para trás
            if ciclo_bg % 3 == 0:
                reconciliar_logs_hoje_catracas(CATRACAS)
            # 5. A cada 30 minutos (90 ciclos de 20s), recalibrar o relógio das catracas contra quedas de energia
            if ciclo_bg % 90 == 0:
                for cat in CATRACAS:
                    sincronizar_relogio_catraca(cat)
        except Exception:
            pass
        time.sleep(20)


def thread_watchdog_anticongelamento():
    """
    Watchdog independente de alta confiabilidade:
    Monitora continuamente se o loop principal de varredura está avançando.
    Se o loop principal ficar travado por mais de 45 segundos (ex: bloqueio de rede em nível de SO),
    reinicia automaticamente o processo sem depender de intervenção humana!
    """
    while True:
        time.sleep(10)
        try:
            if sys.platform == "win32":
                desativar_quickedit_windows()
            inativo_s = time.time() - ULTIMO_BATIMENTO_LOOP
            if inativo_s > 45:
                try:
                    ts_w = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    with open(LOG_FILE, "a", encoding="utf-8") as f:
                        f.write(f"[{ts_w}] [WATCHDOG] Loop principal sem resposta ha {int(inativo_s)}s! Auto-reiniciando processo...\n")
                except Exception:
                    pass
                # Se foi iniciado pelo INICIAR_CATRACA.bat (--from-bat), basta encerrar com os._exit(1)
                # que o loop nativo do .bat relança imediatamente na mesma janela sem duplicar processos.
                if "--from-bat" not in sys.argv:
                    script_abs = os.path.abspath(__file__)
                    subprocess.Popen([sys.executable, script_abs] + sys.argv[1:], cwd=os.path.dirname(script_abs))
                os._exit(1)
        except Exception:
            pass


# ══════════════════════════════════════════════════════════════
#  CICLO DE VARREDURA PARALELA (POLLING SUB-SEGUNDO)
# ══════════════════════════════════════════════════════════════
_SCAN_EXECUTOR = ThreadPoolExecutor(max_workers=max(4, len(CATRACAS) * 2))


def escanear_uma_catraca(cat, estado):
    cat_key = cat.get("id") or cat["ip"]
    last_id = estado.get(cat_key, 0)
    novos_logs = buscar_novos_logs_catraca(cat, last_id)
    return cat, cat_key, last_id, novos_logs


def executar_varredura_paralela(estado):
    """
    Dispara threads concorrentes para interrogar todas as catracas ao mesmo tempo.
    Usa executor persistente e timeout estrito em as_completed para NUNCA bloquear em shutdown(wait=True).
    """
    eventos_por_catraca = []
    futuros = [_SCAN_EXECUTOR.submit(escanear_uma_catraca, cat, estado) for cat in CATRACAS]
    try:
        for f in as_completed(futuros, timeout=6):
            try:
                cat, cat_key, last_id, novos_logs = f.result(timeout=1)
                if novos_logs:
                    eventos_por_catraca.append((cat, cat_key, last_id, novos_logs))
            except Exception:
                pass
    except FuturesTimeoutError:
        for f in futuros:
            f.cancel()
    except Exception:
        pass
    return eventos_por_catraca


def reconciliar_logs_hoje_catracas(catracas):
    """
    Varredura de integridade do dia atual:
    Busca na memória SQLite de cada catraca todos os logs gerados HOJE (time >= 00:00:00 de hoje)
    e envia automaticamente qualquer passagem de hoje que ainda não esteja em MEM_ENTRADAS_LOGS_HOJE / MEM_SAIDAS_HOJE.
    Garante auto-recuperação imediata mesmo se o cursor já tiver avançado!
    """
    hoje = date.today()
    ts_inicio_hoje = int(datetime(hoje.year, hoje.month, hoje.day, 0, 0, 0, tzinfo=timezone.utc).timestamp())
    lote_recuperacao = []

    with CACHE_LOCK:
        logs_ent_proc = set(MEM_ENTRADAS_LOGS_HOJE)
        logs_sai_proc = set(MEM_SAIDAS_HOJE)
        logs_neg_proc = set(MEM_LOGS_NEGADOS_HOJE)
        logs_hist_proc = set(MEM_LOGS_HISTORICOS)

    for cat in catracas:
        cat_key = cat.get("id") or cat["ip"]
        try:
            r = call_catraca_fcgi(cat, "load_objects.fcgi", {
                "object": "access_logs",
                "where": {"access_logs": {"time": {">=": ts_inicio_hoje}}},
                "limit": 1000,
            }, timeout=5)
            logs_hoje = r.get("access_logs", []) if r else []
            if not logs_hoje:
                continue

            logs_hoje = sorted(logs_hoje, key=lambda x: x.get("id", 0))
            faltantes = []
            for l in logs_hoje:
                if l.get("user_id", 0) <= 0:
                    continue
                if not is_log_de_hoje(l.get("time", 0)):
                    continue
                lid = str(l.get("id", ""))
                comp = f"{cat_key}:{lid}"
                if (
                    comp not in logs_ent_proc and
                    comp not in logs_sai_proc and
                    comp not in logs_neg_proc and
                    comp not in logs_hist_proc and
                    lid not in logs_ent_proc and
                    lid not in logs_sai_proc and
                    lid not in logs_neg_proc
                ):
                    faltantes.append(l)

            if faltantes:
                print(f"  [AUTO-HEAL] [{cat['nome']}] Recuperando {len(faltantes)} passagem(ns) de hoje que faltavam no ERP...")
                registrar_log_movimentacao_erp(
                    acao="DAEMON_AUTOHEAL_PASSAGENS",
                    titulo=f"Auto-recuperação de {len(faltantes)} passagem(ns) de hoje ({cat['nome']})",
                    descricao=f"Auditoria de integridade recuperou {len(faltantes)} passagem(ns) da memória SQLite de {cat['nome']} que ainda não constavam no ERP.",
                    direcao="catraca_para_erp",
                    categoria="reconciliacao",
                    status="aviso",
                    dispositivo_id=cat_key,
                    dispositivo_nome=cat.get("nome"),
                    dispositivo_ip=cat.get("ip"),
                    detalhes={"total_recuperados": len(faltantes)},
                )
                lote_recuperacao.append((cat, cat_key, 0, faltantes))
        except Exception:
            pass

    if lote_recuperacao:
        estado_dummy = {}
        processar_eventos_detectados(lote_recuperacao, estado_dummy, salvar_cursor=False)


def processar_eventos_detectados(eventos_por_catraca, estado, salvar_cursor=True):
    estado_alterado = False

    for cat, cat_key, last_id, logs in eventos_por_catraca:
        reconhecidos = [l for l in logs if l.get("user_id", 0) > 0]
        max_log_id = max([l.get("id", 0) for l in logs], default=0)

        if not reconhecidos:
            if salvar_cursor and max_log_id > 0 and max_log_id != estado.get(cat_key, 0):
                estado[cat_key] = max_log_id
                estado_alterado = True
            continue

        houve_erro_envio = False

        cat_ip = cat.get("ip", "")
        cat_id = cat.get("id", "")

        with CACHE_LOCK:
            entradas_atuais = set(MEM_ENTRADAS_HOJE)
            entradas_logs_atuais = set(MEM_ENTRADAS_LOGS_HOJE)
            saidas_enviadas = set(MEM_SAIDAS_HOJE)
            logs_negados = set(MEM_LOGS_NEGADOS_HOJE)
            logs_historicos = set(MEM_LOGS_HISTORICOS)
            multiplas_entradas = CONFIG_MULTIPLAS_ENTRADAS

        logs_entrada = []
        logs_saida   = []

        for l in reconhecidos:
            p_id = l.get("portal_id") or l.get("portal") or 0
            c_id = l.get("component_id") or 0
            r_id = l.get("reader_id") or 0
            d_id = l.get("direction")
            door_id = l.get("door_id") or l.get("door") or 0

            rule_id = l.get("identification_rule_id") or 0

            # ── IDENTIFICAÇÃO DE ROTA NAS CATRACAS .150 E .155 (CONTROL ID ID NEXT) ──
            # As catracas .150 e .155 registram entrada e saída dependendo da rota física (lados invertidos):
            # • Rota Principal (Portal 2 / Comp 810373889): ENTRADA
            # • Outra Rota (Portal 1 / Comp 810373890): SAÍDA
            # A catraca .105 (INF) continua SEMPRE ENTRADA!
            is_saida_150 = (
                (cat_ip == "192.168.1.150" or cat_id == "0M0200/02638E") and
                (p_id in (1, 101) or c_id == 810373890 or door_id == 1)
            )
            is_saida_155 = (
                (cat_ip == "192.168.1.155" or cat_id == "0M0200/02639C") and
                (p_id in (1, 101) or c_id == 810373890 or door_id == 1)
            )
            is_catraca_154_direto = (cat_ip == "192.168.1.154" or cat_id == "0M0200/0263A6" or cat.get("tipo") == "saida")

            if is_saida_150 or is_saida_155 or is_catraca_154_direto:
                logs_saida.append(l)
            else:
                logs_entrada.append(l)

        # ── PROCESSAR SAÍDAS ──
        for log in logs_saida:
            lid = str(log.get("id", ""))
            comp_key = f"{cat_key}:{lid}"
            uid = str(log.get("user_id", "?"))
            log_ts = int(log.get("time", 0) or 0)
            log_hoje = is_log_de_hoje(log_ts)
            ev_raw = log.get("event")
            is_bloqueado = ev_raw is not None and str(ev_raw).strip() == "6"

            if not log_hoje:
                if comp_key in logs_historicos:
                    continue
            else:
                if (
                    comp_key in saidas_enviadas or lid in saidas_enviadas or
                    comp_key in logs_negados or lid in logs_negados
                ):
                    continue

            t_inicio = time.time()
            hora = formatar_hora(log_ts)
            if cat_ip == "192.168.1.150" or cat_id == "0M0200/02638E":
                nome_disp = "Saida - Rua das Garças"
            elif cat_ip == "192.168.1.155" or cat_id == "0M0200/02639C":
                nome_disp = "Portaria FUND1 - Saída"
            else:
                nome_disp = cat['nome']
            try:
                res = enviar_para_webhook(log, cat, tipo_override="saida")
                latencia = time.time() - t_inicio
                if is_bloqueado:
                    if log_hoje:
                        registrar_cache_negado(lid, cat_key=cat_key)
                        logs_negados.add(lid)
                        logs_negados.add(comp_key)
                    else:
                        registrar_cache_log_historico(comp_key)
                    logs_historicos.add(comp_key)
                    print(f"\n  ==============================================================")
                    print(f"  [SAIDA BLOQUEADA - SEM AUTORIZACAO] {nome_disp}")
                    print(f"     Aluno ID: {uid:<6} | Hora: {hora} | Log #{lid} | Event: 6")
                    print(f"     [AUDITORIA] Tentativa bloqueada registrada em {latencia:.2f}s (sem push de saida).")
                    print(f"  ==============================================================")
                else:
                    if log_hoje:
                        registrar_cache_saida(lid, cat_key=cat_key)
                        saidas_enviadas.add(lid)
                        saidas_enviadas.add(comp_key)
                    else:
                        registrar_cache_log_historico(comp_key)
                    logs_historicos.add(comp_key)
                    print(f"\n  ==============================================================")
                    print(f"  [SAIDA CONFIRMADA] {nome_disp}")
                    print(f"     Aluno ID: {uid:<6} | Hora: {hora} | Log #{lid}")
                    print(f"     [SYNC] Notificacao & ERP sincronizados em {latencia:.2f}s!")
                    print(f"  ==============================================================")
            except Exception as e:
                houve_erro_envio = True
                print(f"  [ERRO] Erro ao enviar SAIDA do aluno {uid}: {e}")

        # ── PROCESSAR ENTRADAS ──
        for log in logs_entrada:
            uid = str(log.get("user_id", "?"))
            lid = str(log.get("id", ""))
            comp_key = f"{cat_key}:{lid}"
            log_ts = int(log.get("time", 0) or 0)
            log_hoje = is_log_de_hoje(log_ts)
            ev_raw = log.get("event")
            is_bloqueado = ev_raw is not None and str(ev_raw).strip() == "6"

            # 1. Se for log de dia anterior (ex: recuo de cursor no startup pela manhã):
            #    Jamais contamina MEM_ENTRADAS_HOJE! E se já foi enviado antes, pula.
            if not log_hoje:
                if comp_key in logs_historicos:
                    continue
            else:
                # 2. Se for log de HOJE: deduplica pelo ID único do log na catraca.
                #    Nunca descarta a passagem antes de enviar ao Webhook apenas porque uid estava em memória,
                #    pois o Webhook registra a auditoria em portaria_eventos e controla a 1ª entrada em frequencias.
                if (
                    comp_key in entradas_logs_atuais or lid in entradas_logs_atuais or
                    comp_key in logs_negados or lid in logs_negados
                ):
                    continue

                # Proteção anti-bounce curta (10s na mesma catraca): evita disparo duplo instantâneo da câmera sem ocultar passagens reais
                if not is_bloqueado:
                    bounce_key = f"{cat_key}:{uid}"
                    ultimo_ts = ULTIMA_ENTRADA_ALUNO.get(bounce_key, 0)
                    if log_ts > 0 and ultimo_ts > 0 and abs(log_ts - ultimo_ts) < 10:
                        registrar_cache_entrada_log(lid, cat_key=cat_key)
                        entradas_logs_atuais.add(lid)
                        entradas_logs_atuais.add(comp_key)
                        continue

            t_inicio = time.time()
            hora = formatar_hora(log_ts)
            try:
                res = enviar_para_webhook(log, cat, tipo_override="entrada")
                latencia = time.time() - t_inicio
                if is_bloqueado:
                    if log_hoje:
                        registrar_cache_negado(lid, cat_key=cat_key)
                        logs_negados.add(lid)
                        logs_negados.add(comp_key)
                    else:
                        registrar_cache_log_historico(comp_key)
                    logs_historicos.add(comp_key)
                    print(f"\n  ==============================================================")
                    print(f"  [ENTRADA NEGADA NA CATRACA] {cat['nome']}")
                    print(f"     Aluno ID: {uid:<6} | Hora: {hora} | Log #{lid} | Event: 6")
                    print(f"  ==============================================================")
                else:
                    is_reentrada = log_hoje and multiplas_entradas and (uid in entradas_atuais)
                    if log_hoje:
                        registrar_cache_entrada(uid, log_ts=log_ts)
                        registrar_cache_entrada_log(lid, cat_key=cat_key)
                        entradas_atuais.add(uid)
                        entradas_logs_atuais.add(lid)
                        entradas_logs_atuais.add(comp_key)
                        if log_ts > 0:
                            ULTIMA_ENTRADA_ALUNO[f"{cat_key}:{uid}"] = log_ts
                            ULTIMA_ENTRADA_ALUNO[uid] = log_ts
                    else:
                        registrar_cache_log_historico(comp_key)
                    logs_historicos.add(comp_key)
                    tag_tipo = "REENTRADA CONFIRMADA" if is_reentrada else ("ENTRADA HISTORICA SYNC" if not log_hoje else "ENTRADA CONFIRMADA")
                    print(f"\n  ==============================================================")
                    print(f"  [{tag_tipo}] {cat['nome']}")
                    print(f"     Aluno ID: {uid:<6} | Hora: {hora} | Log #{lid}")
                    print(f"     [SYNC] Presenca registrada no ERP em {latencia:.2f}s!")
                    print(f"  ==============================================================")
            except Exception as e:
                houve_erro_envio = True
                print(f"  [ERRO] Erro ao enviar ENTRADA do aluno {uid}: {e}")

        # Atualiza o cursor apenas se todos os envios do lote tiveram sucesso
        if salvar_cursor and not houve_erro_envio and max_log_id > 0 and max_log_id != estado.get(cat_key, 0):
            estado[cat_key] = max_log_id
            estado_alterado = True

    if salvar_cursor and estado_alterado:
        salvar_estado_catracas(estado)


# ══════════════════════════════════════════════════════════════
#  INSTALADOR E AUTO-CONFIGURAÇÃO WINDOWS (STARTUP + DESKTOP)
# ══════════════════════════════════════════════════════════════
def garantir_atalhos_windows(silencioso=True):
    """
    No Windows, garante automaticamente:
    1. A existência do arquivo INICIAR_CATRACA.bat na mesma pasta (com loop de auto-reinício).
    2. O atalho na pasta 'Inicializar' do Windows (shell:startup) para ligar sozinho junto com o PC.
    3. O atalho 'Sincronizador Catraca iDFace' na Área de Trabalho (Desktop) para acesso rápido.
    """
    if sys.platform != "win32":
        return
    try:
        script_path = os.path.abspath(__file__)
        script_dir = os.path.dirname(script_path)
        bat_path = os.path.join(script_dir, "INICIAR_CATRACA.bat")

        # 1. Garante que o INICIAR_CATRACA.bat existe na mesma pasta com CRLF nativo
        if not os.path.exists(bat_path):
            bat_content = (
                "@echo off\r\n"
                "chcp 65001 >nul\r\n"
                "title Sincronizador de Catracas Control iD - EDU IMPACTO\r\n"
                'cd /d "%~dp0"\r\n\r\n'
                ":loop\r\n"
                "echo ==============================================================\r\n"
                "echo  INICIANDO SINCRONIZADOR DE CATRACAS (EDU IMPACTO)\r\n"
                "echo ==============================================================\r\n"
                "echo.\r\n\r\n"
                "python Sincronizar_Catraca.py --from-bat\r\n\r\n"
                "echo.\r\n"
                "echo [AUTO-RESTART] O processo foi encerrado. Reiniciando automaticamente em 3 segundos...\r\n"
                "timeout /t 3 /nobreak >nul\r\n"
                "goto loop\r\n"
            )
            with open(bat_path, "wb") as f:
                f.write(bat_content.encode("utf-8"))

        startup_folder = os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs", "Startup")
        shortcut_startup = os.path.join(startup_folder, "INICIAR_CATRACA.lnk")

        # Remove automaticamente quaisquer atalhos antigos da catraca na pasta Inicializar para evitar duplicidade
        if os.path.isdir(startup_folder):
            for fname in os.listdir(startup_folder):
                f_low = fname.lower()
                if ("catraca" in f_low or "sincroniza" in f_low) and fname != "INICIAR_CATRACA.lnk":
                    try:
                        os.remove(os.path.join(startup_folder, fname))
                    except Exception:
                        pass

        # Cria/atualiza o atalho oficial INICIAR_CATRACA.lnk na pasta Inicializar e na Área de Trabalho
        if not silencioso or not os.path.exists(shortcut_startup):
            ps_cmd = (
                f"$ws = New-Object -ComObject WScript.Shell; "
                f"$s1 = $ws.CreateShortcut('{shortcut_startup}'); "
                f"$s1.TargetPath = '{bat_path}'; "
                f"$s1.WorkingDirectory = '{script_dir}'; "
                f"$s1.Description = 'Sincronizador de Catracas Control iD - EDU IMPACTO'; "
                f"$s1.Save(); "
                f"$desk = [Environment]::GetFolderPath('Desktop'); "
                f"$s2 = $ws.CreateShortcut((Join-Path $desk 'Sincronizador Catraca iDFace.lnk')); "
                f"$s2.TargetPath = '{bat_path}'; "
                f"$s2.WorkingDirectory = '{script_dir}'; "
                f"$s2.Description = 'Sincronizador de Catracas Control iD - EDU IMPACTO'; "
                f"$s2.Save()"
            )
            subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_cmd], capture_output=True, timeout=10)
            if not silencioso:
                print(f"[OK] Atalho de Inicializacao Automatica criado em: {shortcut_startup}")
                print("[OK] Atalho criado na Area de Trabalho: 'Sincronizador Catraca iDFace'")
    except Exception as e:
        if not silencioso:
            print(f"[AVISO] Nao foi possivel criar atalhos automaticos: {e}")


def instalar_no_windows():
    if sys.platform != "win32":
        print("[ERRO] Instalacao exclusiva para Windows.")
        sys.exit(1)
    print("[SETUP] Configurando atalhos de Inicializacao Automatica e Area de Trabalho no Windows...")
    garantir_atalhos_windows(silencioso=False)
    print("[OK] Configuracao concluida com sucesso!")


def desinstalar_no_windows():
    if sys.platform != "win32":
        print("[ERRO] Exclusivo para Windows.")
        sys.exit(1)
    try:
        startup_folder = os.path.join(os.environ["APPDATA"], "Microsoft", "Windows", "Start Menu", "Programs", "Startup")
        shortcut_path = os.path.join(startup_folder, "Sincronizacao_Catraca.lnk")
        if os.path.exists(shortcut_path):
            os.remove(shortcut_path)
            print("[OK] Atalho de inicializacao removido com sucesso!")
        else:
            print("[INFO] Nenhum atalho encontrado.")
    except Exception as e:
        print(f"[ERRO] Erro: {e}")


# ══════════════════════════════════════════════════════════════
#  VERIFICAÇÃO DE STATUS
# ══════════════════════════════════════════════════════════════
def checar_status():
    _raw_print("=" * 65)
    _raw_print("   🔍 STATUS DO SINCRONIZADOR DE CATRACAS CONTROL ID")
    _raw_print("=" * 65)

    # 1. Processos em execução
    rodando = []
    if sys.platform == "win32":
        try:
            out = subprocess.run(["tasklist", "/FO", "CSV", "/NH"], capture_output=True, text=True, errors="replace").stdout
            for line in out.splitlines():
                l_lower = line.lower()
                if "python.exe" in l_lower or "pythonw.exe" in l_lower:
                    parts = [p.strip().replace('"', '') for p in line.split(',')]
                    if len(parts) >= 2:
                        p_name = parts[0]
                        p_pid = parts[1]
                        p_mem = parts[4] if len(parts) > 4 else ""
                        rodando.append(f"{p_name} (PID: {p_pid} | Mem: {p_mem})")
        except Exception as e:
            _raw_print(f"  [AVISO] Erro ao listar processos: {e}")
    else:
        try:
            out = subprocess.run(["pgrep", "-fl", "Sincronizar_Catraca"], capture_output=True, text=True).stdout
            rodando = [l for l in out.splitlines() if str(os.getpid()) not in l]
        except Exception:
            pass

    if rodando:
        _raw_print(f"\n  [PROCESSO EM EXECUÇÃO] ✅ ATIVO ({len(rodando)} processo(s) detectado(s)):")
        for p in rodando:
            _raw_print(f"     🟢 {p}")
    else:
        _raw_print("\n  [PROCESSO EM EXECUÇÃO] ❌ PARADO (Nenhum processo Python detectado).")

    # 2. Inicialização automática (Startup)
    if sys.platform == "win32":
        try:
            startup_folder = os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs", "Startup")
            shortcut_path = os.path.join(startup_folder, "Sincronizacao_Catraca.lnk")
            shortcut_bat = os.path.join(startup_folder, "INICIAR_CATRACA.lnk")
            if os.path.exists(shortcut_path) or os.path.exists(shortcut_bat):
                _raw_print(f"\n  [INICIALIZAÇÃO NO BOOT] ✅ CONFIGURADA:")
                _raw_print(f"     Atalho encontrado em: {startup_folder}")
            else:
                _raw_print(f"\n  [INICIALIZAÇÃO NO BOOT] ⚠️ NÃO CONFIGURADA:")
                _raw_print(f"     Nenhum atalho encontrado na pasta Inicializar ({startup_folder}).")
        except Exception:
            pass

    # 3. Últimos registros de Log
    if os.path.exists(LOG_FILE):
        _raw_print(f"\n  [ÚLTIMAS ATIVIDADES NO LOG] ({LOG_FILE}):")
        try:
            with open(LOG_FILE, "r", encoding="utf-8", errors="replace") as f:
                linhas = [l.strip() for l in f.readlines() if l.strip() and not l.startswith("=")]
                ultimas = linhas[-6:] if len(linhas) >= 6 else linhas
                for l in ultimas:
                    _raw_print(f"     📄 {l}")
        except Exception as e:
            _raw_print(f"     Erro ao ler log: {e}")
    else:
        _raw_print(f"\n  [LOG] Nenhum log gerado ainda ({LOG_FILE}).")

    # 4. Teste de conectividade com as catracas
    _raw_print(f"\n  [TESTE DE CONECTIVIDADE COM AS CATRACAS]:")
    for cat in CATRACAS:
        ip = cat["ip"]
        nome = cat["nome"]
        try:
            url, sess = autenticar_catraca(cat)
            if sess:
                _raw_print(f"     ✅ {nome} ({ip}): Online e Autenticada!")
            else:
                _raw_print(f"     ⚠️ {nome} ({ip}): Sem resposta (verifique cabo de rede / IP).")
        except Exception as e:
            _raw_print(f"     ❌ {nome} ({ip}): Inacessível ({e})")

    _raw_print("\n" + "=" * 65)


# ══════════════════════════════════════════════════════════════
#  LOOP PRINCIPAL
# ══════════════════════════════════════════════════════════════
def main():
    if "--status" in sys.argv:
        checar_status()
        sys.exit(0)
    elif "--install" in sys.argv:
        instalar_no_windows()
        sys.exit(0)
    elif "--uninstall" in sys.argv:
        desinstalar_no_windows()
        sys.exit(0)

    loop_mode = "--once" not in sys.argv
    intervalo = 2  # PADRAO ULTRA RAPIDO: 2 segundos

    for arg in sys.argv:
        if arg.startswith("--intervalo="):
            try:
                intervalo = max(1, int(arg.split("=")[1]))
            except Exception:
                pass
        elif arg.startswith("--loop="):
            try:
                intervalo = max(1, int(arg.split("=")[1]))
            except Exception:
                pass

    hoje_str = date.today().strftime("%d/%m/%Y")
    print()
    print("  ==============================================================")
    print("   [SISTEMA] CONTROL ID ULTRA-SYNC DAEMON (LATENCIA < 2s)")
    print(f"   Data: {hoje_str} | Servidor: {NETLIFY_URL}")
    print(f"   Polling Paralelo Ativo: {intervalo}s entre varreduras")
    print("  ==============================================================")

    # 0. Garantir processo unico e assumir controle eliminando instancias anteriores + auto-configurar atalhos no Windows
    garantir_instancia_unica()
    garantir_atalhos_windows(silencioso=True)

    # 1. Carregar caches locais do dia
    carregar_caches_locais()
    print(f"  [Cache local]: {len(MEM_ENTRADAS_HOJE)} aluno(s) com entrada / {len(MEM_ENTRADAS_LOGS_HOJE)} log(s) de entrada / {len(MEM_SAIDAS_HOJE)} saida(s) carregadas.")

    # 2. Inicializar sessoes e parametros de hardware
    inicializar_hardware_catracas(CATRACAS)

    # 3. Consulta inicial ao ERP para atualizar entradas do dia e configuracoes
    print("  [ERP] Consultando dados iniciais no ERP...")
    reg_ent, reg_sai, disp_erp = carregar_registrados_do_erp()
    if reg_ent is not None:
        sincronizar_cache_entrada_com_erp(reg_ent)
        print(f"     [OK] {len(MEM_ENTRADAS_HOJE)} aluno(s) com entrada confirmada hoje no ERP (cache saneado).")
    status_modo = "ATIVADO (Registrando TODAS as entradas/reentradas)" if CONFIG_MULTIPLAS_ENTRADAS else "DESATIVADO (Apenas 1ª entrada do dia)"
    print(f"     [CONFIG] Modo de Multiplas Entradas: {status_modo}")

    # 3.5. Varredura de integridade do dia atual: recupera qualquer passagem de hoje que tenha sido pulada anteriormente
    print("  [INTEGRIDADE] Auditando passagens de hoje na memória das catracas...")
    reconciliar_logs_hoje_catracas(CATRACAS)

    # 4. Iniciar Background Worker para fila de cadastros e fotos do ERP + Watchdog Anti-Congelamento
    global ULTIMO_BATIMENTO_LOOP
    ULTIMO_BATIMENTO_LOOP = time.time()

    bg_thread = threading.Thread(target=thread_background_erp, daemon=True)
    bg_thread.start()

    if loop_mode:
        wd_thread = threading.Thread(target=thread_watchdog_anticongelamento, daemon=True)
        wd_thread.start()
    print("  [WORKER] Background Worker + Watchdog Anti-Congelamento ativos.")

    estado = carregar_estado_catracas()
    print("  [STATUS] Verificando integridade dos cursores das catracas...")
    estado_corrigido = False
    for cat in CATRACAS:
        ck = cat.get("id") or cat["ip"]
        cur = estado.get(ck, 0)
        max_real = obter_id_maximo_catraca(cat)
        if max_real > 0 and cur > max_real:
            novo_cur = max(0, max_real - 30)
            print(f"     [CURSOR] {cat['nome']} ({cat['ip']}): Cursor corrigido ({cur} -> {novo_cur}) [Max da catraca: #{max_real}]")
            estado[ck] = novo_cur
            estado_corrigido = True
        elif max_real > 0 and cur == 0:
            novo_cur = max(0, max_real - 30)
            print(f"     [CONEXAO] {cat['nome']} ({cat['ip']}): Cursor inicializado -> Log #{novo_cur} (Max: #{max_real})")
            estado[ck] = novo_cur
            estado_corrigido = True
        else:
            # Em cada inicializacao, recua ate 30 registros para garantir que nenhuma passagem seja perdida durante reinicializacoes
            novo_cur = max(0, min(cur, max_real - 30))
            if novo_cur < cur:
                print(f"     [SINCRONIA] {cat['nome']} ({cat['ip']}): Sincronizando registros recentes -> Log #{novo_cur} (Max: #{max_real})")
                estado[ck] = novo_cur
                estado_corrigido = True
            else:
                print(f"     [OK] {cat['nome']} ({cat['ip']}): Cursor ativo -> Log #{cur} (Max da catraca: #{max_real})")
    if estado_corrigido:
        salvar_estado_catracas(estado)
    print(f"\n  [MONITOR] Monitorando as catracas em tempo real. Pressione Ctrl+C para parar.\n")

    contador_ciclos = 0
    t_ultimo_status = 0

    while True:
        t0 = time.time()
        ULTIMO_BATIMENTO_LOOP = t0
        try:
            carregar_caches_locais()
            eventos = executar_varredura_paralela(estado)
            if eventos:
                processar_eventos_detectados(eventos, estado)
            else:
                agora = time.time()
                # Imprime batimento cardiaco suave a cada 30 segundos se nao houver passagens
                if agora - t_ultimo_status > 30:
                    t_ultimo_status = agora
                    hora_agora = datetime.now().strftime("%H:%M:%S")
                    safe_status_write(f"\r  [ONLINE] [{hora_agora}] Catracas online | Monitorando a cada {intervalo}s...")

        except Exception as e:
            print(f"\n  [AVISO] Alerta no ciclo: {e}")

        if not loop_mode:
            break

        contador_ciclos += 1
        tempo_gasto = time.time() - t0
        tempo_espera = max(0.05, intervalo - tempo_gasto)
        time.sleep(tempo_espera)


if __name__ == "__main__":
    while True:
        try:
            main()
            break
        except KeyboardInterrupt:
            print("\n  [PARADO] Monitoramento encerrado pelo usuario.")
            break
        except Exception as e:
            import traceback
            err_str = traceback.format_exc()
            print(f"\n[ERRO FATAL] {e} — Reiniciando automaticamente em 3s...")
            print(err_str)
            try:
                with open("catraca_crash.log", "a", encoding="utf-8") as f:
                    f.write(f"[{datetime.now()}] CRASH (auto-restart):\n{err_str}\n")
            except Exception:
                pass
            time.sleep(3)
