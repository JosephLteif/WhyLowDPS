"""Run with `python -m unittest` in this folder. Needs the `modal` package, but no Modal account."""

import contextlib
import io
import json
import unittest
from types import SimpleNamespace
from unittest import mock

import modal

import setup_worker as setup

URL = "https://me--whylowdps-sim-api.modal.run"


class Tokens:
    def __init__(self, existing=(), refuse=False):
        self.existing, self.refuse = existing, refuse
        self.created, self.allowed = [], []

    def list(self):
        return [SimpleNamespace(token_id=token) for token in self.existing]

    def create(self, name):
        self.created.append(name)
        return SimpleNamespace(token_id="wk-new", token_secret="ws-new")

    def allow(self, key, environment):
        if self.refuse:
            raise modal.exception.InvalidError("no environments")
        self.allowed.append((key, environment))


class KeyFor(unittest.TestCase):
    def key_for(self, tokens, url, key):
        settings = SimpleNamespace(list=lambda: SimpleNamespace(default_environment="main"))
        workspace = SimpleNamespace(proxy_tokens=tokens, settings=settings)
        with (
            mock.patch("modal.Workspace.from_context", return_value=workspace),
            contextlib.redirect_stderr(io.StringIO()),
        ):
            return setup.key_for(None, URL, url, key)

    def test_keeps_a_key_that_still_exists(self):
        tokens = Tokens(["wk-old"])
        self.assertEqual(self.key_for(tokens, URL, "wk-old"), ("wk-old", None))
        self.assertEqual((tokens.created, tokens.allowed), ([], [("wk-old", "main")]))

    def test_makes_a_key_for_a_new_account_or_a_deleted_key(self):
        for existing, url, key in [
            ([], None, None),
            ([], URL, "wk-old"),
            (["wk-old"], "https://other.modal.run", "wk-old"),
        ]:
            tokens = Tokens(existing)
            self.assertEqual(self.key_for(tokens, url, key), ("wk-new", "ws-new"))
            self.assertEqual(tokens.allowed, [("wk-new", "main")])

    def test_works_without_environment_permissions(self):
        self.assertEqual(self.key_for(Tokens(refuse=True), None, None), ("wk-new", "ws-new"))


class Main(unittest.TestCase):
    def run_main(self, **changes):
        deleted = []
        client = SimpleNamespace(
            _stub=SimpleNamespace(TokenDelete=lambda request: deleted.append(request.token_id))
        )
        parts = {
            "sign_in": lambda: (client, "ak-1"),
            "deploy": lambda client: URL,
            "key_for": lambda *_: ("wk-1", "ws-1"),
            "stop_with_stdin": lambda: None,
            **changes,
        }
        events = io.StringIO()
        with (
            mock.patch.multiple(setup, events=events, **parts),
            mock.patch("sys.stdin", io.StringIO("{}\n")),
        ):
            setup.main()
        return [json.loads(line) for line in events.getvalue().splitlines()], deleted

    def test_reports_each_step_and_deletes_the_sign_in(self):
        events, deleted = self.run_main()
        self.assertEqual([event["event"] for event in events], ["worker", "key", "done"])
        self.assertEqual(events[-1], {"event": "done", "url": URL, "key": "wk-1", "secret": "ws-1"})
        self.assertEqual(deleted, ["ak-1"])

    def test_deletes_the_sign_in_after_a_failure_too(self):
        def deploy(client):
            raise RuntimeError("no card")

        events, deleted = self.run_main(deploy=deploy)
        self.assertEqual(events[-1], {"event": "error", "message": "no card"})
        self.assertEqual(deleted, ["ak-1"])


if __name__ == "__main__":
    unittest.main()
