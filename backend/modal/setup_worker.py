"""Puts the WhyLowDps worker into the user's Modal account.

WhyLowDps runs this with its own temporary Python. It reads one line of JSON from stdin, and writes
one line of JSON to stdout for each step. When stdin closes, WhyLowDps is gone or the user
cancelled, so it stops.

The user signs in on Modal's website. That gives this script a token for the whole account, which
stays in memory, is deleted at the end, and expires after an hour in any case. WhyLowDps only keeps
a proxy token, which can do no more than call the worker.
"""

import json
import os
import sys
import threading
import time
import webbrowser

SIGN_IN_MINUTES = 15
ACCOUNT_TOKEN_SECONDS = 3600
KEY_NAME = "WhyLowDps"

events = sys.stdout
# Nothing else may write between the events.
sys.stdout = sys.stderr
account = None


def say(event, **fields):
    events.write(json.dumps({"event": event, **fields}) + "\n")
    events.flush()


def sign_in():
    """Returns a client for the account, and the ID of its token."""
    from modal.client import Client
    from modal.config import config
    from modal.token_flow import TokenFlow

    with Client.anonymous(config["server_url"]) as anonymous:
        flow = TokenFlow(anonymous)
        with flow.start("whylowdps", None, ACCOUNT_TOKEN_SECONDS) as (_, url, code):
            say("sign_in", url=url, code=code or None)
            webbrowser.open_new_tab(url)
            until = time.monotonic() + SIGN_IN_MINUTES * 60
            answer = None
            while answer is None:
                if time.monotonic() > until:
                    raise TimeoutError(f"Nobody signed in within {SIGN_IN_MINUTES} minutes.")
                answer = flow.finish()
    return Client.from_credentials(answer.token_id, answer.token_secret), answer.token_id


def sign_out():
    global account
    if account is None:
        return
    (client, token_id), account = account, None
    try:
        from modal_proto import api_pb2

        client._stub.TokenDelete(api_pb2.TokenDeleteRequest(token_id=token_id))
    except Exception as error:
        # It expires by itself.
        print(f"The sign-in could not be deleted: {error!r}", file=sys.stderr)


def deploy(client):
    """Returns the address of the worker."""
    import modal

    import whylowdps_modal as worker

    with modal.enable_output():
        worker.app.deploy(client=client)
    return worker.api.get_web_url()


def key_for(client, url, old_url, old_key):
    """A proxy token that may call the worker. Keeps the one this PC has, if it still exists."""
    import modal

    workspace = modal.Workspace.from_context(client=client)
    tokens = workspace.proxy_tokens
    key, secret = old_key, None
    if url != old_url or old_key not in [token.token_id for token in tokens.list()]:
        token = tokens.create(name=KEY_NAME)
        key, secret = token.token_id, token.token_secret
    try:
        tokens.allow(key, workspace.settings.list().default_environment)
    except modal.exception.Error as error:
        # Accounts without environment permissions do not need it. WhyLowDps tests the key next.
        print(f"The key was not allowed for an environment: {error!r}", file=sys.stderr)
    return key, secret


def stop_with_stdin():
    sys.stdin.read()
    sign_out()
    os._exit(1)


def main():
    global account
    known = json.loads(sys.stdin.readline())
    threading.Thread(target=stop_with_stdin, daemon=True).start()
    try:
        account = sign_in()
        client = account[0]
        say("worker")
        url = deploy(client)
        say("key")
        key, secret = key_for(client, url, known.get("url"), known.get("key"))
        say("done", url=url, key=key, secret=secret)
    except Exception as error:
        say("error", message=str(error) or type(error).__name__)
    finally:
        sign_out()


if __name__ == "__main__":
    main()
