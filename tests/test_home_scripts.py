"""scripts/home.py: a home on this computer for real, Cloudflare and Railway with stand-ins, and the container files.

Made-up data only. Nothing here goes to the internet.
"""

import base64
import contextlib
import hashlib
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import threading
import unittest
import urllib.error
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.join(HERE, "..", "plugin", "skills", "shared-artifact-dashboard")
sys.path.insert(0, os.path.join(SKILL, "scripts"))

import home  # noqa: E402

CONFIG = os.path.join(SKILL, "assets", "board.config.example.json")


def workerd():
    exe = "workerd.exe" if os.name == "nt" else "workerd"
    system = {"nt": "windows-64"}.get(os.name, "linux-64")
    own = os.path.join(HERE, "..", "node_modules", "@cloudflare", "workerd-" + system, "bin", exe)
    found = os.environ.get("WORKERD") or own
    return found if os.path.isfile(found) else None


class TooFast(unittest.TestCase):
    """a home that says "too fast" says how long to wait: a copy of many files waits and goes on"""

    def ask(self, answers, sleeps):
        def answer(request, timeout):
            code, seconds = answers.pop(0)
            if code == 200:
                return contextlib.closing(io.BytesIO(b'{"ok": true}'))
            body = io.BytesIO(json.dumps({"message": "too fast"}).encode())
            raise urllib.error.HTTPError(request.full_url, code, "x", {"Retry-After": seconds}, body)

        with mock.patch.object(home.OPENER, "open", answer), mock.patch.object(home.time, "sleep", sleeps.append):
            return home.api({"address": "http://127.0.0.1:1", "key": "k"}, "/api/home")

    def test_waits_as_told_and_goes_on(self):
        sleeps = []
        self.assertEqual(self.ask([(429, "20"), (429, "3"), (200, "")], sleeps), {"ok": True})
        self.assertEqual(sleeps, [21, 4])

    def test_gives_up_when_the_day_is_used_up_or_it_never_ends(self):
        for answers in ([(429, "40000")], [(429, "1")] * 4, [(403, "1")]):
            with self.assertRaises(home.Stop):
                self.ask(list(answers), [])


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="home-scripts-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        env = mock.patch.dict(os.environ, {"HOME": self.tmp, "USERPROFILE": self.tmp})
        env.start()
        self.addCleanup(env.stop)

    def path(self, *parts):
        return os.path.join(self.tmp, *parts)

    def cli(self, *args):
        """-> (what was printed, the line it stopped with or None)"""
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            try:
                home.main(list(args))
            except SystemExit as e:
                return out.getvalue(), str(e.code)
        return out.getvalue(), None

    def ok(self, *args):
        out, stopped = self.cli(*args)
        self.assertIsNone(stopped, out)
        return out


def dumps(folder, project, big=False):
    fid, huge = "a" * 32, "b" * 32
    files = [{"id": fid, "name": "note.txt", "type": "text/plain"}]
    if big:
        files.append({"id": huge, "name": "film.bin", "type": "video/mp4"})
    docs = {
        "releases": [("1.0", {"project": project, "name": "1.0", "status": "active", "order": 1})],
        "items": [
            (f"s{n}", {"project": project, "num": n, "title": f"made up {n}", "status": "new", "owner": "dana"})
            for n in (1, 2, 3)
        ],
        "log": [("l1", {"project": project, "key": "PRJ-1", "who": "Dana", "at": "2026-01-01T00:00:00.000Z"})],
    }
    docs["items"][0][1]["files"] = files
    os.makedirs(os.path.join(folder, "files"))
    for col, rows in docs.items():
        with open(os.path.join(folder, col + ".jsonl"), "w", encoding="utf-8") as f:
            for doc_id, data in rows:
                f.write(json.dumps({"id": doc_id, "version": 3, "data": data}) + "\n")
    with open(os.path.join(folder, "files", fid + ".txt"), "wb") as f:
        f.write(b"attached")
    if big:
        with open(os.path.join(folder, "files", huge + ".bin"), "wb") as f:
            f.write(bytes(home.MAX_FILE + 1))
    return fid, huge


@unittest.skipUnless(workerd(), "workerd is needed: npm ci, or set WORKERD")
class Computer(Base):
    def start(self, name):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        args = ["run", "--config", CONFIG, "--name", name, "--data", self.path(name), "--port", str(port)]
        child = subprocess.Popen(
            [sys.executable, os.path.join(SKILL, "scripts", "home.py"), *args, "--program", workerd()],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
        )
        self.addCleanup(self.stop, child)
        timer = threading.Timer(60, self.stop, [child])
        timer.start()
        self.addCleanup(timer.cancel)
        said = ""
        for line in child.stdout:
            said += line
            if "/join?code=" in line:
                timer.cancel()
                return said
        self.fail("the home did not say a link: " + said)

    def stop(self, child):
        if child.poll() is None:
            if os.name == "nt":
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(child.pid)], capture_output=True)
            else:
                # run() ends workerd in its "finally"
                child.send_signal(2)
            child.wait(20)
        child.stdout.close()

    def test_run_refuses_a_folder_that_holds_another_board(self):
        self.start("one")
        self.start("two")
        os.makedirs(self.path("bare", "store"))
        kept = home.load("one")
        for folder in ("bare", "two"):
            with self.subTest(folder):
                with socket.socket() as s:
                    s.bind(("127.0.0.1", 0))
                    port = s.getsockname()[1]
                args = ["run", "--config", CONFIG, "--name", "one", "--data", self.path(folder), "--port", str(port)]
                child = subprocess.Popen(
                    [sys.executable, os.path.join(SKILL, "scripts", "home.py"), *args, "--program", workerd()],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    encoding="utf-8",
                )
                self.addCleanup(self.stop, child)
                timer = threading.Timer(60, self.stop, [child])
                timer.start()
                self.addCleanup(timer.cancel)
                said = ""
                for line in child.stdout:
                    said += line
                    if "/join?code=" in line:
                        break
                timer.cancel()
                self.assertNotIn("/join?code=", said)
                self.assertIn('"one" has a board already', said)
                self.assertEqual(home.load("one")["key"], kept["key"])
                self.assertEqual(home.load("one")["data"], kept["data"])

    def test_run_import_check_copy_and_the_owner_link(self):
        said = self.start("one")
        state = home.load("one")
        self.assertNotIn(state["key"], said)
        self.assertNotIn("code", state)

        src = self.path("dumps")
        fid, huge = dumps(src, "board", big=True)
        out = self.ok("import", "--name", "one", "--from", src, "--files", os.path.join(src, "files"))
        self.assertIn("5 of 5 documents are the same", out)
        self.assertIn(huge + ".bin (over 7 MB)", out)
        self.assertIn("A link for", out)
        self.assertNotIn("brd_", out)
        keys = {p["key"] for p in home.api(state, "/api/users") if p["kind"] == "person"}
        self.assertLessEqual({state["owner"]["key"], *[m["key"] for m in state["members"]]}, keys)

        _, stopped = self.cli("import", "--name", "one", "--from", src)
        self.assertIn("--replace", stopped)
        out = self.ok("import", "--name", "one", "--from", src, "--files", os.path.join(src, "files"), "--replace")
        self.assertIn("A copy of what was there", out)
        self.assertNotIn("A link for", out, "the people are there already")
        self.assertEqual(len(os.listdir(os.path.join(self.tmp, ".shared-board", "backups"))), 1)

        # someone invited on the board itself, and someone of the config who was removed there
        home.api(state, "/api/users", "POST", {"name": "Tal", "key": "tal", "role": "viewer"})
        gone = next(p for p in home.api(state, "/api/users") if p["key"] == state["members"][0]["key"])
        home.api(state, "/api/users", "DELETE", {"id": gone["id"]})

        def people(name):
            users = home.api(home.load(name), "/api/users")
            return sorted((p["key"], p["role"], p["left"]) for p in users if p["kind"] == "person")

        self.ok("copy", "--name", "one", "--out", self.path("copy"))
        with open(self.path("copy", "board.json"), encoding="utf-8") as f:
            text = f.read()
        self.assertNotIn("brd_", text)
        with open(self.path("copy", "files", fid), "rb") as f:
            self.assertEqual(f.read(), b"attached")

        self.start("three")
        release = [{"op": "set", "path": "releases/r1", "data": {"name": "1.0"}}]
        home.api(home.load("three"), "/api/write", "POST", {"ops": release})
        _, stopped = self.cli("import", "--name", "three", "--from", src)
        self.assertIn("--replace", stopped, "a version without tasks is not wiped unasked")

        self.start("two")
        out = self.ok("import", "--name", "two", "--from", self.path("copy"))
        self.assertIn("5 of 5 documents are the same", out)
        self.assertEqual(people("two"), people("one"), "who was there is there again, with the same role")
        self.assertIn("5 of 5", self.ok("check", "--name", "two", "--from", src))
        home.api(home.load("two"), "/api/write", "POST", {"ops": release})
        out = self.ok("check", "--name", "two", "--from", src)
        self.assertIn("1 documents are on the self-hosted board and not in the source", out)

        out = self.ok("owner-link", "--name", "one")
        self.assertIn("/join?code=", out)
        self.assertNotIn(state["key"], out)


class Says(Base):
    """home.py says what is wrong, before anything is sent or made"""

    def test_a_copy_that_is_broken_is_named(self):
        home.save("x", {"kind": "computer", "address": "http://127.0.0.1:9", "key": "brd_x"})
        for text in ["{", '{"people": []}', '{"docs": 1}', '{"docs": [{"path": "items/a"}]}']:
            with self.subTest(text):
                os.makedirs(self.path("src"), exist_ok=True)
                with open(self.path("src", "board.json"), "w", encoding="utf-8") as f:
                    f.write(text)
                with mock.patch.object(home, "api") as sent:
                    _, stopped = self.cli("import", "--name", "x", "--from", self.path("src"))
                self.assertIn("board.json: not a copy of a self-hosted board", stopped)
                sent.assert_not_called()

    def test_run_does_not_open_an_empty_board_under_a_name_that_has_one(self):
        home.save("x", {"kind": "computer", "key": "brd_x", "data": "here", "owner": {}, "members": []})
        with mock.patch.object(home, "program") as program:
            _, stopped = self.cli("run", "--config", CONFIG, "--name", "x", "--data", self.path("new"))
        self.assertIn('"x" has a board already, in here; there is none in', stopped or "")
        program.assert_not_called()
        self.assertFalse(os.path.exists(self.path("new")))


class Fake:
    """stands in for npx and for the home it deploys"""

    ADDRESS = "https://board-board.example.workers.dev"
    CLAIM = "https://dash.cloudflare.com/claim-preview?claimToken=SECRET-TOKEN"

    def __init__(self, signed_in=True, claim=True, limit=False, listed=True, accounts=()):
        self.accounts = accounts
        self.version = self.listed_version = "0badc0de-0000-4000-8000-000000000001"
        self.signed_in, self.claim, self.limit, self.listed = signed_in, claim, limit, listed
        self.args, self.setup_hash, self.codes = [], None, []

    def npx(self, args, cwd=None, show=False, account=None):
        self.args.append(args)
        if args[0] == "whoami" and self.signed_in and self.accounts:
            return 0, "you are logged in\n" + "\n".join(f"| Name | {a} |" for a in self.accounts)
        if args[0] == "whoami":
            return 0, "you are logged in" if self.signed_in else "You are not authenticated. Please run wrangler login."
        if args[0] == "login":
            self.signed_in = True
            return 0, ""
        if args[0] == "deployments":
            here = not self.accounts or account == self.accounts[-1]  # without a name wrangler looks in the first
            return (0 if self.listed and here else 1), self.listed_version or ""
        self.setup_hash = args[args.index("--var") + 1].split(":", 1)[1]
        if self.limit:
            return 1, "Error: temporary account limit reached, too many requests"
        claim = f"Claim URL: {self.CLAIM}\n" if "--temporary" in args and self.claim else ""
        if self.version:
            claim += f"Current Version ID: {self.version}\n"
        return 0, f"{claim}Deployed triggers\n  {self.ADDRESS}\n"

    def api(self, state, path, method="GET", body=None, raw=None, ctype=None, key=None):
        if path == "/api/setup":
            assert hashlib.sha256(body["code"].encode()).hexdigest() == self.setup_hash
            self.codes.append(body["code"])
            return {"id": "u_1", "key": "brd_the-owner-key"}
        if path == "/api/home":
            return {"board": "b1", "me": {"id": "u_1"}}
        if path == "/api/invites":
            return {"link": state["address"] + "/join?code=once"}
        raise AssertionError(path)


class Cloudflare(Base):
    def use(self, fake):
        for name, value in (("npx", fake.npx), ("api", fake.api)):
            patch = mock.patch.object(home, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        return fake

    def deploy(self, *more):
        return self.cli("deploy", "--config", CONFIG, "--name", "team", *more)

    def secrets_stay(self, fake, *outputs):
        said = " ".join(outputs) + json.dumps(fake.args)
        for secret in ["SECRET-TOKEN", "brd_the-owner-key", *fake.codes]:
            self.assertNotIn(secret, said)

    def test_signed_in_and_a_second_deploy_keeps_the_owner(self):
        fake = self.use(Fake())
        first, stopped = self.deploy()
        self.assertIsNone(stopped)
        self.assertIn(Fake.ADDRESS + "/join?code=once", first)
        second, stopped = self.deploy("--domain", "board.example.com")
        self.assertIsNone(stopped)
        self.assertNotIn("/join", second)
        self.assertEqual(len(fake.codes), 1)
        self.assertNotIn("--temporary", json.dumps(fake.args))
        with open(self.path(".shared-board", "build", "team", "wrangler.jsonc"), encoding="utf-8") as f:
            routes = json.load(f)["routes"]
        self.assertEqual(routes, [{"pattern": "board.example.com", "custom_domain": True}])
        self.secrets_stay(fake, first, second)

    def test_not_signed_in_asks_for_the_terms_first(self):
        fake = self.use(Fake(signed_in=False))
        _, stopped = self.deploy()
        self.assertIn("cloudflare.com/terms", stopped)
        self.assertIn("--accept-terms", stopped)
        self.assertEqual(fake.args, [["whoami"]])

    def test_a_temporary_home_is_claimed(self):
        fake = self.use(Fake(signed_in=False))
        out, stopped = self.deploy("--accept-terms")
        self.assertIsNone(stopped, out)
        self.assertIn("empty", out)
        self.assertEqual(home.load("team", "claim")["url"], Fake.CLAIM)
        _, stopped = self.cli("import", "--name", "team", "--from", self.tmp)
        self.assertIn("temporary", stopped)
        with mock.patch.object(home.webbrowser, "open") as opened:
            said = self.ok("claim", "--name", "team")
        opened.assert_called_once_with(Fake.CLAIM)
        self.assertRegex(said, r"(59|60) minutes")
        done = self.ok("claimed", "--name", "team")
        self.assertIn("is yours", done)
        self.assertFalse(home.load("team")["temporary"])
        self.assertIsNone(home.load("team", "claim", must=False))
        self.secrets_stay(fake, out, said, done)

    def test_a_claim_into_a_second_account(self):
        # a claimed home comes as an account of its own, beside the one the person already had
        self.use(Fake(signed_in=False, accounts=["a" * 32, "b" * 32]))
        self.deploy("--accept-terms")
        self.assertIn("is yours", self.ok("claimed", "--name", "team"))
        self.assertEqual(home.load("team")["account"], "b" * 32)
        self.deploy()
        with open(self.path(".shared-board", "build", "team", "wrangler.jsonc"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["account_id"], "b" * 32)

    def test_a_name_belongs_to_one_kind_of_home(self):
        self.use(Fake())
        self.deploy()
        _, stopped = self.cli("container", "--config", CONFIG, "--name", "team", "--out", self.path("c"), "--railway")
        self.assertIn("another kind", stopped)
        home.save("desk", {"kind": "computer", "address": "http://127.0.0.1:1", "key": "brd_x"})
        _, stopped = self.cli("deploy", "--config", CONFIG, "--name", "desk")
        self.assertIn("another kind", stopped)
        self.assertEqual(home.load("desk")["key"], "brd_x")

    def test_a_home_claimed_in_time_is_not_given_up_later(self):
        self.use(Fake(signed_in=False))
        self.deploy("--accept-terms")
        claim = home.load("team", "claim")
        home.save("team", {**claim, "at": claim["at"] - home.CLAIM_S - 1}, "claim")
        _, stopped = self.deploy("--accept-terms")
        self.assertIn("home.py claimed", stopped)
        self.assertEqual(home.load("team")["key"], "brd_the-owner-key")

    def test_the_sender_of_email_is_saved_and_goes_with_a_deploy(self):
        said = self.ok("mailer", "--name", "team")
        kept = home.load("team", "mailer")
        with open(self.path(".shared-board", "mailer", "team.gs"), encoding="utf-8") as f:
            self.assertIn(kept["secret"], f.read())
        self.assertNotIn(kept["secret"], said)
        if os.name != "nt":  # Windows has no such bits: the folder is the person's own
            mode = os.stat(self.path(".shared-board", "mailer", "team.gs")).st_mode & 0o777
            self.assertEqual(mode, 0o600, "the script holds the secret")
        _, stopped = self.cli("mailer", "--name", "team", "--url", "https://example.com/x")
        self.assertIn("script.google.com", stopped)
        url = "https://script.google.com/macros/s/abc/exec"
        self.ok("mailer", "--name", "team", "--url", url)
        fake = self.use(Fake())
        out, stopped = self.deploy()
        self.assertIsNone(stopped, out)
        said = json.dumps(fake.args)
        self.assertIn("--secrets-file", said)
        self.assertNotIn(kept["secret"], out + said)
        self.assertFalse(os.path.exists(self.path(".shared-board", "build", "team", "secrets.json")))

    def test_an_older_worker_of_the_same_name_is_not_the_claimed_one(self):
        fake = self.use(Fake(signed_in=False))
        fake.version = "11111111-2222-3333-4444-555555555555"
        self.deploy("--accept-terms")
        fake.listed_version = "99999999-0000-0000-0000-000000000000"
        _, stopped = self.cli("claimed", "--name", "team")
        self.assertIn("does not have the self-hosted board yet", stopped)
        self.assertTrue(home.load("team")["temporary"])
        fake.listed_version = fake.version
        self.assertIn("is yours", self.ok("claimed", "--name", "team"))

    def test_signed_out_never_replaces_a_home_that_stays(self):
        fake = self.use(Fake())
        self.deploy()
        fake.signed_in, before = False, home.load("team")
        _, stopped = self.deploy("--accept-terms")
        self.assertIn("wrangler login", stopped)
        self.assertEqual(home.load("team"), before)

    def test_a_temporary_home_is_not_deployed_again_into_an_account(self):
        fake = self.use(Fake(signed_in=False))
        self.deploy("--accept-terms")
        fake.signed_in, before = True, home.load("team")
        _, stopped = self.deploy()
        self.assertIn("home.py claimed", stopped)
        self.assertEqual(home.load("team"), before)

    def test_a_domain_is_remembered(self):
        self.use(Fake())
        self.deploy("--domain", "board.example.com")
        out, stopped = self.deploy()
        self.assertIsNone(stopped, out)
        self.assertEqual(home.load("team")["address"], "https://board.example.com")
        with open(self.path(".shared-board", "build", "team", "wrangler.jsonc"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["routes"][0]["pattern"], "board.example.com")

    def test_without_a_version_id_no_worker_counts_as_the_claimed_one(self):
        fake = self.use(Fake(signed_in=False))
        fake.version, fake.listed_version = None, ""
        self.deploy("--accept-terms")
        _, stopped = self.cli("claimed", "--name", "team")
        self.assertIn("does not have the self-hosted board yet", stopped)
        self.assertTrue(home.load("team")["temporary"])

    def test_a_claim_that_came_too_late(self):
        self.use(Fake(signed_in=False, listed=False))
        self.deploy("--accept-terms")
        _, stopped = self.cli("claimed", "--name", "team")
        self.assertIn("does not have the self-hosted board yet", stopped)
        claim = home.load("team", "claim")
        home.save("team", {**claim, "at": claim["at"] - home.CLAIM_S - 1}, "claim")
        _, stopped = self.cli("claim", "--name", "team")
        self.assertIn("time is over", stopped)
        _, stopped = self.cli("claimed", "--name", "team")
        self.assertIn("run deploy again", stopped)
        out, stopped = self.deploy("--accept-terms")
        self.assertIsNone(stopped, out)

    def test_a_limit_on_temporary_homes_and_no_claim_link(self):
        self.use(Fake(signed_in=False, limit=True))
        _, stopped = self.deploy("--accept-terms")
        self.assertIn("wrangler login", stopped)
        self.use(Fake(signed_in=False, claim=False))
        _, stopped = self.deploy("--accept-terms")
        self.assertIn("no link to claim", stopped)


class Download(Base):
    def archive(self):
        out = io.BytesIO()
        with tarfile.open(fileobj=out, mode="w:gz") as tar:
            for name in ("package/bin/workerd", "../evil"):
                info = tarfile.TarInfo(name)
                info.size = 7
                tar.addfile(info, io.BytesIO(b"program"))
        data = out.getvalue()
        return data, base64.b64encode(hashlib.sha512(data).digest()).decode()

    def test_only_the_program_of_the_expected_file_is_taken(self):
        data, sum64 = self.archive()
        target = self.path("in", "workerd")
        with self.assertRaises(home.Stop):
            home.unpack(data + b"x", sum64, target)
        self.assertFalse(os.path.exists(target))
        home.unpack(data, sum64, target)
        self.assertEqual(os.listdir(self.path("in")), ["workerd"])
        self.assertFalse(os.path.exists(self.path("evil")))

    def test_nothing_is_downloaded_without_a_yes(self):
        with mock.patch.object(home, "download") as download, mock.patch.object(home.sys, "stdin") as stdin:
            stdin.isatty.return_value = False
            with contextlib.redirect_stdout(io.StringIO()) as out, self.assertRaises(home.Stop):
                home.program(None, False)
        download.assert_not_called()
        self.assertRegex(out.getvalue(), r"\d{3} MB.*registry\.npmjs\.org")


class Container(Base):
    def make(self, *more):
        args = ["container", "--config", CONFIG, "--name", "box", "--out", self.path("out")]
        return self.cli(*args, *more)

    def read(self, name):
        with open(self.path("out", name), encoding="utf-8", newline="") as f:
            return f.read()

    def test_the_files_the_sum_and_no_secret(self):
        _, stopped = self.make("--public-url", "http://board.example.com")
        self.assertIn("https", stopped)
        out, stopped = self.make("--public-url", "https://board.example.com")
        self.assertIsNone(stopped, out)
        code = home.load("box")["code"]
        hashed = hashlib.sha256(code.encode()).hexdigest()
        self.assertIn(hashed, out)
        files = {n: self.read(n) for n in ("Dockerfile", "start.sh", "compose.yaml", "worker.js", "wrangler.jsonc")}
        for name, text in files.items():
            self.assertNotIn(code, text, name)
            self.assertNotIn(hashed, text, name)
        self.assertIn(base64.b64decode(home.WORKERD_SUMS["linux-64"]).hex(), files["Dockerfile"])
        self.assertIn("sha512sum -c", files["Dockerfile"])
        # workerd does not start in a system without certificates, so the image that runs has them
        running = files["Dockerfile"].split("\nFROM ")[-1]
        self.assertIn("/etc/ssl/certs/ca-certificates.crt", running)
        self.assertNotIn("\r", files["start.sh"])
        self.assertNotIn(code, out)

    @unittest.skipUnless(shutil.which("sh"), "needs sh")
    def test_it_does_not_listen_without_the_public_address(self):
        self.make("--public-url", "https://board.example.com")
        env = {k: v for k, v in os.environ.items() if k not in ("PUBLIC_URL", "SETUP")}
        done = subprocess.run(
            [shutil.which("sh"), "start.sh"],
            cwd=self.path("out"),
            env={**env, "SETUP": "x"},
            capture_output=True,
            timeout=30,
        )
        self.assertEqual(done.returncode, 1)
        self.assertIn(b"PUBLIC_URL", done.stderr)

    def test_railway_with_a_stand_in(self):
        home.save("box", {"url": "https://script.google.com/macros/s/abc/exec", "secret": "the-secret"}, "mailer")
        ran, said_volume = [], []

        def fake(args, **more):
            ran.append(args[1:])
            said = "https://made-up.up.railway.app" if args[1] == "domain" else ""
            if args[1] == "volume" and said_volume:
                return subprocess.CompletedProcess(args, 1, "", said_volume[0])
            return subprocess.CompletedProcess(args, 0, said, "")

        with (
            mock.patch.object(home.shutil, "which", return_value="railway"),
            mock.patch.object(home.subprocess, "run", fake),
        ):
            out, stopped = self.make("--railway")
            self.assertIsNone(stopped, out)
            first = list(ran)
            said_volume.append("Error: A volume is already mounted on service box")
            ran.clear()
            again, stopped = self.make("--railway")
            self.assertIsNone(stopped, again)
            self.assertEqual([a[0] for a in ran], [a[0] for a in first])
            ran[:] = first
        self.assertEqual([a[0] for a in ran], ["up", "volume", "domain", "variable", "up"])
        state = home.load("box")
        self.assertEqual(state["address"], "https://made-up.up.railway.app")
        self.assertIn("PUBLIC_URL=https://made-up.up.railway.app", ran[3])
        self.assertIn("MAILER=https://script.google.com/macros/s/abc/exec", ran[3])
        self.assertIn("MAILER_SECRET=the-secret", ran[3])
        self.assertNotIn(state["code"], json.dumps(ran) + out)


if __name__ == "__main__":
    unittest.main()
