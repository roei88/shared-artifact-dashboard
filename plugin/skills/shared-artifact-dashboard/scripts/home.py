"""Set up a self-hosted board and move a board into it.        (python3 on Mac/Linux)

    py home.py run --config c.json --name n --data <folder> [--port 8811] [--program <workerd>]     this computer only
    py home.py deploy --config c.json --name n [--domain board.example.com] [--accept-terms]        Cloudflare
    py home.py claim --name n          open the page where a temporary home becomes yours
    py home.py claimed --name n        sign in to wrangler and mark the home as permanent
    py home.py container --config c.json --name n --out <folder> --public-url https://... [--railway]
    py home.py import --name n --from <dumps or copy> [--files <folder>] [--replace]
    py home.py check  --name n --from <dumps or copy>
    py home.py copy --name n --out <folder>
    py home.py owner-link --name n

The address and the owner's key are kept in ~/.shared-board/<name>.json, for this person only. The key is never printed.
The order of work: references/homes.md and references/moving.md.
"""

import argparse
import base64
import hashlib
import io
import json
import mimetypes
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
import webbrowser

import build_home
import import_board
from board_config import load_config

MAX_FILE = 7_000_000
CLAIM_S = 3600
WRANGLER = "wrangler@4.177.0"
TERMS = "https://www.cloudflare.com/terms/ and https://www.cloudflare.com/privacypolicy/"
CLAIM_URL = re.compile(r"https://\S*claim\S*", re.I)
ADDRESS = re.compile(r"https://[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev")
SECRET = re.compile(r"brd_\w[\w-]*|claimToken=[^\s&\"']+|MAILER_SECRET[:=]\S+")
# workerd 1.20261223.1 from the npm registry: what `system` -> the sum of its archive
WORKERD_VERSION = "1.20261223.1"
WORKERD_SUMS = {
    "windows-64": "ASkMsMK9AAHG8ztZGI60uv57jS/fYxj+0DT9Rvns+qpsjt7ls2YKgrJAKkiwxFk41e5hWMPG/bh2XeSmlmoItw==",
    "linux-64": "zJVTrFy0KpVYHv3nxiOwHVgHs6a47PFPh2IFoQYDSHKVdqBmWQHYQl4ZSvDaEia0oR/Ek4Av8YTIZRRatn5HXA==",
    "linux-arm64": "UgRfAFAA8eVERhyA4+NrsX7OiE0nrjbE+z26bg4SHLKOxJGSZzlitX1XGSDnw7toeR8qO2tErRX3EX73j6AbGQ==",
    "darwin-64": "sGENMovmRAW8rb8De4nuD0hL0nXqURxqYrRNXqMOxy92R6iTiKD98kc8/AfsVXkZOPBjm76gnpZuwaFdY/B96Q==",
    "darwin-arm64": "8v6VwghCGG/cOcQdX5Q32u8omgEgAGXE+B80YapyKBecT1OUaPj1uPC4coK9q2O/QSDW2MVB4OUg6XR/Fr1Iuw==",
}
WORKERD_MB = {"windows-64": 113, "linux-64": 155, "linux-arm64": 154, "darwin-64": 155, "darwin-arm64": 149}


class Stop(Exception):  # noqa: N818 - not an error of the program
    """a line for the person; nothing else is shown"""


def say(text):
    print(text, flush=True)


# ---- what this computer keeps about a home ----


def state_dir(*parts):
    path = os.path.join(os.path.expanduser("~"), ".shared-board", *parts)
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    return path


def state_file(name, ext="json"):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,50}", name):
        raise Stop("a name is small letters, digits and -")
    return state_dir(f"{name}.{ext}")


def save(name, state, ext="json"):
    path = state_file(name, ext)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)


def load(name, ext="json", must=True):
    path = state_file(name, ext)
    if not os.path.exists(path):
        if must:
            raise Stop(f'there is no self-hosted board "{name}" on this computer')
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def forget(name, ext):
    if os.path.exists(state_file(name, ext)):
        os.remove(state_file(name, ext))


def people_of(cfg):
    owner = next(m for m in cfg["members"] if m["key"] == cfg["owner_key"])
    others = [{"key": m["key"], "name": m["name"]} for m in cfg["members"] if m["key"] != owner["key"]]
    return {"owner": {"key": owner["key"], "name": owner["name"]}, "members": others}


# ---- talking to a home ----


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """a redirect would take the key to another address"""

    def redirect_request(self, *args):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


MAX_WAITS = 3  # for one request: the pace is counted by the minute


def api(state, path, method="GET", body=None, raw=None, ctype=None, key=None):
    """-> the parsed answer, or the bytes of a file"""
    headers = {"User-Agent": "shared-board"}
    token = state.get("key") if key is None else key
    if token:
        headers["Authorization"] = "Bearer " + token
    data = raw
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        headers["Content-Type"] = "application/json"
    elif ctype:
        headers["Content-Type"] = ctype
    request = urllib.request.Request(state["address"] + path, data=data, method=method, headers=headers)
    for waits in range(MAX_WAITS + 1):
        try:
            with OPENER.open(request, timeout=120) as answer:
                content = answer.read()
            break
        except urllib.error.HTTPError as e:
            # a copy or a move of many files is faster than the pace of one person: the home says how long to wait
            pause = e.headers.get("Retry-After") or ""
            if e.code == 429 and pause.isdigit() and int(pause) <= 60 and waits < MAX_WAITS:
                time.sleep(int(pause) + 1)
                continue
            try:
                why = json.loads(e.read())["message"]
            except (ValueError, KeyError):
                why = str(e.code)
            raise Stop(f"the board's server refused: {why}") from None
        except OSError as e:
            raise Stop(f"the board's server at {state['address']} does not answer: {e}") from None
    return content if path.startswith("/_blob/") else json.loads(content)


def new_code():
    code = secrets.token_urlsafe(32)
    return code, hashlib.sha256(code.encode()).hexdigest()


def of_kind(name, kind, cfg):
    """the state of this name, or a new one. One name is one kind of home: its key and address are not another's"""
    state = load(name, must=False) or {"kind": kind, **people_of(cfg)}
    if state["kind"] != kind:
        raise Stop(f'"{name}" is the name of another kind of self-hosted board on this computer; choose another --name')
    return state


SENDER = re.compile(r"https://script\.google\.com/(a/macros/[\w.-]+|macros)/s/[\w-]+/exec")


def mail_vars(name):
    """{"MAILER": ..., "MAILER_SECRET": ...} once the sender was saved with mailer --url"""
    kept = load(name, "mailer", must=False) or {}
    if kept.get("url") and not SENDER.fullmatch(kept["url"]):
        raise Stop(f"the saved address of the sender is not a web app; run: home.py mailer --name {name} --url ...")
    return {"MAILER": kept["url"], "MAILER_SECRET": kept["secret"]} if kept.get("url") else {}


def with_sender(name, out, deploy_with):
    """the sender's address and secret go in a private file for the length of one deploy, not on the command line"""
    values = mail_vars(name)
    if not values:
        return deploy_with([])
    path = os.path.join(out, "secrets.json")
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        json.dump(values, f)
    try:
        return deploy_with(["--secrets-file", path])
    finally:
        os.remove(path)


def mailer(a):
    kept = load(a.name, "mailer", must=False) or {"secret": secrets.token_urlsafe(24)}
    if a.url:
        if not SENDER.fullmatch(a.url):
            raise Stop("--url is the address of the web app: https://script.google.com/.../exec")
        kept["url"] = a.url
        save(a.name, kept, "mailer")
        say("Saved. Deploy or run the self-hosted board again, then invite people by their email.")
        return
    save(a.name, kept, "mailer")
    with open(os.path.join(build_home.HOME, "mailer.gs"), encoding="utf-8") as f:
        script = f.read().replace("{SECRET}", kept["secret"])
    path = state_dir("mailer", a.name + ".gs")
    # the script holds the secret: for this user only, also when the file of an older version is written over
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        os.chmod(path, 0o600)
        f.write(script)
    say(f"Paste {path} into a new project at script.google.com, deploy it as a web app")
    say(f"(execute as: Me; access: Anyone), then: home.py mailer --name {a.name} --url <its address>")


def set_up(name, state, tries=1):
    """the one-time code becomes the owner's key"""
    owner = state["owner"]
    body = {"code": state["code"], "name": owner["name"], "key": owner["key"]}
    for n in range(tries):
        try:
            got = api(state, "/api/setup", "POST", body, key="")
            break
        except Stop:
            if n + 1 == tries:
                raise
            time.sleep(3)
    state.update(key=got["key"])
    del state["code"]
    state["board"] = api(state, "/api/home")["board"]
    save(name, state)


def invite(state, person):
    return api(state, "/api/invites", "POST", {"id": person})["link"]


def owner_link_of(state):
    return invite(state, api(state, "/api/home")["me"]["id"])


# ---- this computer ----


def system():
    osname = {"Windows": "windows", "Linux": "linux", "Darwin": "darwin"}.get(platform.system())
    arch = {"amd64": "64", "x86_64": "64", "arm64": "arm64", "aarch64": "arm64"}.get(platform.machine().lower())
    found = f"{osname}-{arch}"
    if found not in WORKERD_SUMS:
        raise Stop("there is no workerd for this computer; use deploy or container")
    return found


def download(url):
    with urllib.request.urlopen(url, timeout=600) as answer:
        return answer.read()


def unpack(archive, sum64, target):
    """writes the one program of a checked archive; no path of the archive is trusted"""
    if base64.b64encode(hashlib.sha512(archive).digest()).decode() != sum64:
        raise Stop("the download is not the file that was expected; nothing was kept")
    name = "package/bin/" + os.path.basename(target)
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
        member = tar.getmember(name)
        if not member.isfile():
            raise Stop("the download is not the file that was expected; nothing was kept")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with tar.extractfile(member) as src, open(target, "wb") as out:
            shutil.copyfileobj(src, out)
    os.chmod(target, 0o700)


def program(path, yes):
    if path:
        if not os.path.isfile(path):
            raise Stop(f"there is no program at {path}")
        return path
    kind = system()
    exe = "workerd.exe" if kind.startswith("windows") else "workerd"
    target = state_dir("workerd", WORKERD_VERSION, exe)
    if os.path.exists(target):
        return target
    url = f"https://registry.npmjs.org/@cloudflare/workerd-{kind}/-/workerd-{kind}-{WORKERD_VERSION}.tgz"
    mb = WORKERD_MB[kind]
    say(f"workerd {WORKERD_VERSION} is needed: {mb} MB on disk, about a third of it to download, from {url}")
    if not yes and (not sys.stdin.isatty() or input("Download it? [y/N] ").strip().lower() != "y"):
        raise Stop("nothing was downloaded; ask the person, then add --yes, or give --program <path>")
    unpack(download(url), WORKERD_SUMS[kind], target)
    return target


def answers(port):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def run(a):
    cfg = load_config(a.config)
    state = of_kind(a.name, "computer", cfg)
    store = os.path.join(os.path.abspath(a.data), "store")
    had = state.get("data")
    refused = Stop(
        f'"{a.name}" has a board already{f", in {had}" if had else ""}; there is none in {a.data}. '
        "Give the right --data, or another --name for a new board"
    )
    if state.get("key") and not (os.path.isdir(store) and os.listdir(store)):
        raise refused
    exe = program(a.program, a.yes)
    if answers(a.port):
        raise Stop(f"port {a.port} is in use; is the board's server running already?")
    out = os.path.join(os.path.abspath(a.data), "build")
    build_home.build_home(cfg, out)
    os.makedirs(store, exist_ok=True)
    state["data"] = os.path.abspath(a.data)
    state["address"] = f"http://127.0.0.1:{a.port}"
    # a new code each start: it is what gives the owner a key when the one kept here is lost
    state["code"], hashed = new_code()
    private = os.open(os.path.join(out, ".env"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(private, "w", encoding="utf-8") as f:
        f.write(f"SETUP={hashed}\nKIND=computer\n")
        f.write("".join(f"{k}={v}\n" for k, v in mail_vars(a.name).items()))
    args = [exe, "serve", ".", "--experimental", "--env-file", ".env", "--data-dir", store]
    child = subprocess.Popen([*args, "-s", f"http=127.0.0.1:{a.port}"], cwd=out)
    try:
        for _ in range(200):
            if answers(a.port) or child.poll() is not None:
                break
            time.sleep(0.05)
        if child.poll() is not None or not answers(a.port):
            raise Stop("the board's server did not start")
        try:
            api(state, "/api/home")
            del state["code"]
            save(a.name, state)
        except Stop:
            # a folder that was moved opens with the kept key; another folder that does not know it holds another board
            if state.get("key") and had and had != os.path.abspath(a.data):
                raise refused from None
            state.pop("key", None)
            set_up(a.name, state)
        say(f"The board runs at {state['address']} (this computer only). Stop with Ctrl+C.")
        say(f"Your link, it works once: {owner_link_of(state)}")
        child.wait()
    except KeyboardInterrupt:
        pass
    finally:
        child.kill()
        child.wait()


# ---- Cloudflare ----


def which(name):
    """the program of the computer, never one that lies in the folder one stands in: Windows looks there first"""
    os.environ.setdefault("NoDefaultCurrentDirectoryInExePath", "1")
    found = shutil.which(name)
    if found and os.path.isfile(found) and os.path.dirname(os.path.abspath(found)) == os.getcwd():
        raise Stop(f"a file named like {name} lies in this folder and would run instead of it; run from another folder")
    return found


def npx(args, cwd=None, show=False, account=None):
    """-> (exit code, everything that was printed). The one place npx is run"""
    exe = which("npx")
    if not exe:
        raise Stop("Node.js with npx is needed for this")
    env = {**os.environ, "WRANGLER_SEND_METRICS": "false"}
    if account:
        env["CLOUDFLARE_ACCOUNT_ID"] = account
    command = [exe, "--yes", WRANGLER, *args]
    if show:  # signing in talks with the person
        return subprocess.run(command, cwd=cwd, env=env).returncode, ""
    done = subprocess.run(command, cwd=cwd, env=env, capture_output=True, stdin=subprocess.DEVNULL)
    return done.returncode, (done.stdout + done.stderr).decode("utf-8", "replace")


def hidden(text):
    return SECRET.sub("(hidden)", CLAIM_URL.sub("(hidden)", text))[-1500:]


def claim_left(name):
    claim = load(name, "claim", must=False)
    return int(CLAIM_S - (time.time() - claim["at"])) if claim else 0


def give_up(name):
    # "does not answer" is not proof that it is gone: the owner's key is put aside, never deleted
    state = load(name, must=False)
    if state:
        save(name, state, f"given-up-{time.strftime('%Y%m%d-%H%M%S')}")
    forget(name, "claim")
    forget(name, "json")


def deploy(a):
    cfg = load_config(a.config)
    state = load(a.name, must=False)
    if state and state.get("temporary") and claim_left(a.name) <= 0:
        try:
            there = api(state, "/api/home")["board"] == state["board"]
        except Stop:
            there = False
        if there:
            raise Stop(f"the board's server still answers; if you claimed it, run: home.py claimed --name {a.name}")
        say("The temporary self-hosted board was not claimed in time and is gone. Nothing was in it; starting over.")
        give_up(a.name)
        state = None
    if state:
        of_kind(a.name, "cloudflare", cfg)
    out = state_dir("build", a.name, "x")[:-2]
    build_home.build_home(cfg, out)
    config = build_home.wrangler(cfg, a.name)
    if state and state.get("account"):
        config["account_id"] = state["account"]
    domain = a.domain or (state or {}).get("domain")
    if domain:
        config["routes"] = [{"pattern": domain, "custom_domain": True}]
    with open(os.path.join(out, "wrangler.jsonc"), "w", encoding="utf-8") as f:
        json.dump(config, f, indent=2)

    signed_out = "not authenticated" in npx(["whoami"], out)[1].lower()
    if signed_out and not a.accept_terms:
        raise Stop(
            f"You are not signed in to Cloudflare. Going on means you accept Cloudflare's terms and privacy policy: "
            f"{TERMS}. To go on with a temporary self-hosted board, run this again with --accept-terms; "
            "to sign in: npx wrangler login"
        )
    if state and signed_out and not state.get("temporary"):
        raise Stop(f"the self-hosted board {a.name} is kept in your account; sign in first: npx wrangler login")
    if state and state.get("temporary") and not signed_out:
        # a deploy now would go to another account and make a second home, with no owner
        raise Stop(f"{a.name} is a temporary self-hosted board; claim it, then run: home.py claimed --name {a.name}")
    state = state or {"kind": "cloudflare", "temporary": signed_out, **people_of(cfg)}
    code, hashed = new_code()
    args = ["deploy", "--var", f"SETUP:{hashed}"] + (["--temporary"] if signed_out else [])
    status, text = with_sender(a.name, out, lambda more: npx([*args, *more], out))
    if status:
        if signed_out and re.search(r"temporary.*(limit|too many|rate)|too many.*temporary", text, re.I | re.S):
            raise Stop(
                "Cloudflare gives no more temporary self-hosted boards for now. Sign in instead: npx wrangler login"
            )
        raise Stop("wrangler did not deploy:\n" + hidden(text))
    version = re.search(r"Version ID: ([0-9a-f-]{36})", text)
    if version:
        state["version"] = version.group(1)
    if signed_out:
        link = CLAIM_URL.search(text)
        if not link:
            raise Stop("wrangler gave no link to claim the board, so nobody could keep it; sign in instead")
        old = load(a.name, "claim", must=False)
        fresh = not old or old["url"] != link[0]
        save(a.name, {"url": link[0], "at": time.time() if fresh else old["at"]}, "claim")
    found = ADDRESS.search(text)
    if domain:
        state["domain"], state["address"] = domain, "https://" + domain
    elif found:
        state["address"] = found[0]
    if "address" not in state:
        raise Stop("wrangler gave no address:\n" + hidden(text))
    if "key" not in state:
        state["code"] = code
        save(a.name, state)
        set_up(a.name, state, tries=10)
        say(f"Your link, it works once: {owner_link_of(state)}")
    else:
        save(a.name, state)
    say(f"The board is at {state['address']}.")
    if state.get("temporary"):
        left = claim_left(a.name) // 60
        say(f"It is on the internet and empty, for {left} minutes. To keep it: home.py claim --name {a.name}")


def claim(a):
    left = claim_left(a.name)
    if left <= 0:
        forget(a.name, "claim")
        raise Stop("there is nothing to claim, or the time is over; run deploy again")
    webbrowser.open(load(a.name, "claim")["url"])
    say(f"The page is open in your browser. {left // 60} minutes are left. Then: home.py claimed --name {a.name}")


def claimed(a):
    state = load(a.name)
    if not state.get("temporary"):
        return say("This self-hosted board is permanent already.")
    out = state_dir("build", a.name, "x")[:-2]
    if npx(["login"], out, show=True)[0]:
        raise Stop("signing in did not finish")
    # a claimed home can be an account of its own, beside the one the person had: unnamed, wrangler looks in one only
    accounts = re.findall(r"\b[0-9a-f]{32}\b", npx(["whoami"], out)[1]) or [None]
    found = False
    for account in accounts:
        status, listed = npx(["deployments", "list", "--name", a.name], out, account=account)
        # a worker of the same name that was there before is another home: the version must be the one deployed here
        if status == 0 and state.get("version") and state["version"] in listed:
            found = True
            if account:
                state["account"] = account
            break
    try:
        same = api(state, "/api/home")["board"] == state["board"]
    except Stop:
        same = False
    if found and same:
        state["temporary"] = False
        save(a.name, state)
        forget(a.name, "claim")
        return say("The self-hosted board is yours. Now the tasks can be copied in: home.py import")
    if claim_left(a.name) <= 0:
        give_up(a.name)
        raise Stop("it was not claimed in time, and nothing was in it; run deploy again")
    raise Stop(
        "this account does not have the self-hosted board yet; finish the claim page, or sign in to that account"
    )


# ---- a container ----


def dockerfile():
    sums = {k: base64.b64decode(v).hex() for k, v in WORKERD_SUMS.items() if k.startswith("linux")}
    url = f"https://registry.npmjs.org/@cloudflare/workerd-$s/-/workerd-$s-{WORKERD_VERSION}.tgz"
    return f"""# A self-hosted board in a container. SETUP and PUBLIC_URL come from the environment.
FROM debian:trixie-slim AS get
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
ARG TARGETARCH=amd64
RUN if [ "$TARGETARCH" = arm64 ]; then s=linux-arm64; sum={sums["linux-arm64"]}; \\
    else s=linux-64; sum={sums["linux-64"]}; fi \\
    && curl -fsSL -o /tmp/w.tgz "{url}" \\
    && echo "$sum  /tmp/w.tgz" | sha512sum -c - \\
    && tar -xzf /tmp/w.tgz -C /tmp package/bin/workerd

FROM debian:trixie-slim
COPY --from=get /tmp/package/bin/workerd /usr/local/bin/workerd
COPY --from=get /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN useradd --system --uid 10001 board
COPY worker.js wrangler.jsonc /app/
COPY start.sh /start.sh
ENV KIND=container
CMD ["sh", "/start.sh"]
"""


START = """#!/bin/sh
# Listens for the network, so the address that people use must be known.
if [ -z "$PUBLIC_URL" ] || [ -z "$SETUP" ]; then
  echo "set PUBLIC_URL (the https address people use) and SETUP (see home.py container)" >&2
  exit 1
fi
printf 'SETUP=%s\\nPUBLIC_URL=%s\\nKIND=container\\n' "$SETUP" "$PUBLIC_URL" > /tmp/env
if [ -n "$MAILER" ]; then printf 'MAILER=%s\\nMAILER_SECRET=%s\\n' "$MAILER" "$MAILER_SECRET" >> /tmp/env; fi
mkdir -p /data && chown -R board /data && chown board /tmp/env && chmod 600 /tmp/env
cd /app && exec setpriv --reuid=board --regid=board --clear-groups \\
  workerd serve . --experimental --env-file /tmp/env --data-dir /data -s "http=0.0.0.0:${PORT:-8080}"
"""

COMPOSE = """# For a server of your own with a domain.
# Put DOMAIN, SETUP and PUBLIC_URL=https://<domain> in a file ".env" here.
services:
  board:
    build: .
    restart: unless-stopped
    environment: [SETUP, PUBLIC_URL, MAILER, MAILER_SECRET]
    volumes: [data:/data]
  https:
    image: caddy:2
    restart: unless-stopped
    command: caddy reverse-proxy --from ${DOMAIN} --to board:8080
    ports: ["80:80", "443:443"]
    volumes: [caddy:/data]
volumes:
  data:
  caddy:
"""


def railway(out, state, hashed, mail=()):
    exe = which("railway")
    if not exe:
        raise Stop("the Railway CLI is needed: https://docs.railway.com/cli")

    def call(*args):
        done = subprocess.run([exe, *args], cwd=out, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if done.returncode:
            raise Stop(f"railway {args[0]} did not finish:\n" + hidden(done.stdout + done.stderr))
        return done.stdout + done.stderr

    # the first deploy may sign the person in: its page is theirs
    if subprocess.run([exe, "up", "-y"], cwd=out).returncode:
        raise Stop("railway up did not finish")
    try:
        call("volume", "add", "--mount-path", "/data")
    except Stop as e:
        if "already mounted" not in str(e):  # a second run: the service has its volume
            raise
    found = re.search(r"https://[a-z0-9.-]+\.up\.railway\.app", call("domain"))
    if not found:
        raise Stop("railway gave no address")
    state["address"] = found[0]
    call(
        "variable",
        "set",
        f"PUBLIC_URL={found[0]}",
        f"SETUP={hashed}",
        *mail,
    )
    call("up", "-y")


def container(a):
    cfg = load_config(a.config)
    if not a.railway and not re.fullmatch(r"https://[^\s/?#]+/?", a.public_url or ""):
        raise Stop("--public-url is the https address that people will use, such as https://board.example.com")
    of_kind(a.name, "container", cfg)
    out = os.path.abspath(a.out)
    build_home.build_home(cfg, out)
    files = {"Dockerfile": dockerfile(), "start.sh": START, "compose.yaml": COMPOSE, ".dockerignore": ".env\n"}
    for name, text in files.items():
        with open(os.path.join(out, name), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    state = of_kind(a.name, "container", cfg)
    if a.public_url:
        state["address"] = a.public_url.rstrip("/")
    hashed = None
    if "key" not in state:
        state["code"], hashed = new_code()
    if a.railway:
        railway(out, state, hashed or new_code()[1], [f"{k}={v}" for k, v in mail_vars(a.name).items()])
    save(a.name, state)
    say(f"The files are in {out}.")
    if hashed and not a.railway:
        say(f"Set these where it runs: PUBLIC_URL={state['address']}  SETUP={hashed}")
        if mail_vars(a.name):
            say(f"and MAILER and MAILER_SECRET, as kept in {state_file(a.name, 'mailer')} (url and secret)")
    say(f"When it answers: home.py owner-link --name {a.name}")


def owner_link(a):
    if not load(a.name, must=False):
        raise Stop(
            f"nothing is kept here about {a.name}. From another computer than the one that set it up: "
            f"home.py deploy with the same name and config, then owner-link"
        )
    state = load(a.name)
    if "code" in state:
        set_up(a.name, state, tries=3)
    try:
        say(f"Your link, it works once: {owner_link_of(state)}")
        return
    except Stop:
        if "key" not in state:
            raise
    api({**state, "key": ""}, "/.well-known/oauth-protected-resource", key="")  # it answers, so the key is the trouble
    state.pop("key")
    if state["kind"] == "computer":
        save(a.name, state)
        raise Stop("the key kept here no longer works: stop the board's server and start it again with home.py run")
    state["code"], hashed = new_code()
    save(a.name, state)
    if state["kind"] == "cloudflare":
        out = state_dir("build", a.name, "x")[:-2]
        args = ["deploy", "--var", f"SETUP:{hashed}"]
        status, text = with_sender(a.name, out, lambda more: npx([*args, *more], out, account=state.get("account")))
        if status:
            raise Stop("wrangler did not deploy:\n" + hidden(text))
        set_up(a.name, state, tries=10)
        say(f"Your link, it works once: {owner_link_of(state)}")
    else:
        say(f"Set SETUP={hashed} where the board's server runs, restart it, and run owner-link again.")


# ---- moving in, and a copy ----


def read_copy(folder):
    """board.json of a copy of a home"""
    board = os.path.join(folder, "board.json")
    try:
        with open(board, encoding="utf-8") as f:
            copy = json.load(f)
        if not all(isinstance(d["path"], str) and isinstance(d["data"], dict) for d in copy["docs"]):
            raise TypeError
        return copy
    except (ValueError, KeyError, TypeError):
        raise Stop(f"{board}: not a copy of a self-hosted board") from None


def read_source(folder, files):
    """-> (documents, {file id: path of the file}), from dumps of a board or from a copy of a home"""
    if os.path.exists(os.path.join(folder, "board.json")):
        docs = read_copy(folder)["docs"]
        files = files or os.path.join(folder, "files")
    else:
        docs = []
        for col in import_board.COLS:
            path = os.path.join(folder, col + ".jsonl")
            if not os.path.exists(path):
                if col == "projects":
                    continue
                raise Stop(f"{col}.jsonl is not in {folder}")
            with open(path, encoding="utf-8-sig") as f:
                for n, line in enumerate(f, 1):
                    if not line.strip():
                        continue
                    try:
                        d = json.loads(line)
                        kept = {k: d[k] for k in ("version", "updatedAt") if k in d}
                        docs.append({"path": f"{col}/{d['id']}", "data": d["data"], **kept})
                    except (ValueError, KeyError, TypeError):
                        raise Stop(f"{path}, line {n}: not a document of db_list (id and data)") from None
    names = os.listdir(files) if files and os.path.isdir(files) else []
    return docs, {os.path.splitext(n)[0]: os.path.join(files, n) for n in names}


def attached(docs):
    """the files that the tasks name: id -> type"""
    out = {}
    for d in docs:
        if d["path"].startswith("items/"):
            for f in d["data"].get("files") or []:
                out[f["id"]] = f.get("type") or ""
    return out


def moving_docs(docs):
    """what moves: never what belongs to one person, nor the stored backups"""
    skip = ("data/users/", "backups/", "backup_parts/")
    return [d for d in docs if not d["path"].startswith(skip)]


def import_(a):
    state = load(a.name)
    if state.get("temporary"):
        raise Stop("this self-hosted board is temporary and can be gone within the hour: claim it first")
    docs, files = read_source(a.source, a.files)
    docs = moving_docs(docs)
    there = api(state, "/api/copy")
    # what the page stores by itself, a daily backup, is nobody's work
    if [d for d in moving_docs(there["docs"]) if d["path"] != "board_state/backup"]:
        if not a.replace:
            raise Stop(
                "the self-hosted board has data; with --replace a copy of it is saved first, and then they are replaced"
            )
        kept = state_dir("backups", f"{a.name}-{time.strftime('%Y%m%d-%H%M%S')}", "x")[:-2]
        write_copy(state, kept)
        say(f"A copy of what was there is in {kept}")
    api(state, "/api/copy", "POST", {"docs": docs, "replace": True})
    left = []
    for fid, ftype in attached(docs).items():
        path = files.get(fid)
        if not path:
            left.append(f"{fid} (not in the folder)")
        elif os.path.getsize(path) > MAX_FILE:
            left.append(f"{os.path.basename(path)} (over 7 MB)")
        else:
            with open(path, "rb") as f:
                ftype = ftype or mimetypes.guess_type(path)[0] or "application/octet-stream"
                api(state, f"/api/files/{fid}", "PUT", raw=f.read(), ctype=ftype)
    say(f"{len(docs)} documents and {len(attached(docs)) - len(left)} files are on the self-hosted board.")
    if left:
        say("Left out: " + ", ".join(left))
    add_people(state, people_in_copy(a.source))
    check(a)


def people_in_copy(folder):
    """who a copy of a home says was there; None for dumps of a board and for a copy made before 0.1.5"""
    if not os.path.exists(os.path.join(folder, "board.json")):
        return None
    return read_copy(folder).get("people")


def add_person(state, body, email):
    if email:
        try:
            return api(state, "/api/users", "POST", {**body, "email": email})
        except Stop as e:
            if "no sender of email" not in str(e):
                raise
            say(f"{body['name']} signs in by email, and this self-hosted board has no sender of email: a link instead")
    return api(state, "/api/users", "POST", body)


def add_people(state, people=None):
    """the people of the copy, each with their role, also those who were removed; without them those of the config"""
    if people is None:
        people = [{**m, "role": "editor"} for m in state["members"]]
    there = {p["key"]: p for p in api(state, "/api/users") if p["kind"] == "person"}
    for p in people:
        have = there.get(p["key"])
        left = p.get("left")
        if not have:
            body = {"name": p["name"], "key": p["key"], "role": p["role"]}
            got = add_person(state, body, None if left else p.get("email"))
            if left:
                api(state, "/api/users", "DELETE", {"id": got["id"]})
            elif "link" in got:
                say(f"A link for {p['name']}, it works once: {got['link']}")
        elif not left and not have["left"] and have["role"] != p["role"] and have["role"] != "owner":
            api(state, "/api/users", "PATCH", {"id": have["id"], "role": p["role"]})


def check(a):
    state = load(a.name)
    docs, _ = read_source(a.source, a.files)
    docs = moving_docs(docs)
    there = api(state, "/api/copy")
    new = {d["path"]: d["data"] for d in there["docs"]}
    bad = [d["path"] for d in docs if new.get(d["path"]) != d["data"]]
    say(f"{len(docs) - len(bad)} of {len(docs)} documents are the same")
    extra = {d["path"] for d in moving_docs(there["docs"])} - {d["path"] for d in docs}
    if extra:
        say(f"{len(extra)} documents are on the self-hosted board and not in the source")
    missing = set(attached(docs)) - {f["id"] for f in there["files"]}
    if missing:
        say(f"{len(missing)} attached files are not on the self-hosted board")
    if bad:
        raise Stop("DIFFERENT OR MISSING: " + ", ".join(bad[:20]))


def write_copy(state, out):
    got = api(state, "/api/copy")
    os.makedirs(os.path.join(out, "files"), exist_ok=True)
    for f in got["files"]:
        if not re.fullmatch(r"[A-Za-z0-9_-]{8,64}", f["id"]):
            raise Stop("the board's server named a file in a way that is not a name")
        with open(os.path.join(out, "files", f["id"]), "wb") as dst:
            dst.write(api(state, "/_blob/" + f["id"]))
    board = {
        "format": "board-copy/3",
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "from": {"kind": state["kind"], "url": state["address"]},
        "members": [state["owner"], *state["members"]],
        "people": [
            {k: p[k] for k in ("key", "name", "role", "left", "email") if k in p}
            for p in api(state, "/api/users")
            if p["kind"] == "person"
        ],
        "docs": moving_docs(got["docs"]),
        "files": got["files"],
    }
    with open(os.path.join(out, "board.json"), "w", encoding="utf-8") as f:
        json.dump(board, f, ensure_ascii=False, indent=1)
    return board


def copy(a):
    board = write_copy(load(a.name), os.path.abspath(a.out))
    say(f"{len(board['docs'])} documents and {len(board['files'])} files are in {os.path.abspath(a.out)}. No keys.")


def parser():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    subs = ap.add_subparsers(dest="do", required=True)

    def command(name, fn, *more):
        p = subs.add_parser(name)
        p.set_defaults(fn=fn)
        p.add_argument("--name", required=True)
        for flag, options in more:
            p.add_argument(flag, **options)

    need, flag = {"required": True}, {"action": "store_true"}
    config = ("--config", need)
    source = [("--from", {"required": True, "dest": "source"}), ("--files", {})]
    command(
        "run",
        run,
        config,
        ("--data", need),
        ("--port", {"type": int, "default": 8811}),
        ("--program", {}),
        ("--yes", flag),
    )
    command("mailer", mailer, ("--url", {}))
    command("deploy", deploy, config, ("--domain", {}), ("--accept-terms", flag))
    command("claim", claim)
    command("claimed", claimed)
    command("container", container, config, ("--out", need), ("--public-url", {}), ("--railway", flag))
    command("import", import_, *source, ("--replace", flag))
    command("check", check, *source)
    command("copy", copy, ("--out", need))
    command("owner-link", owner_link)
    return ap


def main(argv=None):
    a = parser().parse_args(argv)
    try:
        a.fn(a)
    except Stop as e:
        sys.exit(str(e))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    main()
