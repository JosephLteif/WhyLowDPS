"""WhyLowDps simulation worker for a user's own Modal account.

Deploy with `modal deploy whylowdps_modal.py`. SimC is not part of the deployment. The app asks for
the version its PC has. The worker downloads it from the WhyLowDps release the PC uses, or builds it
when that release has no matching file, and keeps it in a volume.

The app sends batches over HTTPS:
  POST   /batches       start a batch, returns {"call_id": ...}
  GET    /batches/{id}  {"status": "pending" | "done" | "failed" | "lost", ...}
  DELETE /batches/{id}  stop a batch
  GET    /version       protocol and the SimC revisions that are ready, newest first
  POST   /simc/{rev}    get a SimC revision if it is missing. ?release= downloads it from that
                        release, and without it the worker builds it. Returns
                        {"status": "ready" | "working" | "no_download" | "failed", ...}

Every route needs a Modal proxy token, which Modal checks before a request gets here.
"""

import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from urllib.request import urlopen

import modal

PROTOCOL = 3
SIMC_SOURCE = "https://github.com/simulationcraft/simc.git"
# Where the app gets SimC too. Must match `DEFAULT_MANIFEST_BASE_URL` in
# backend/core/src/simc_runtime.rs.
SIMC_RELEASES = "https://github.com/JosephLteif/whylowdps-simc-runtime/releases/download"
RELEASE = re.compile(r"(weekly|nightly)-[0-9]{12}")
SIMC_FOLDER = Path("/simc")
FULL_REVISION = re.compile(r"[0-9a-f]{40}")
SHORT_REVISION = re.compile(r"[0-9a-f]{7,40}")
# A run that is under way keeps its version while newer ones arrive.
KEEP_REVISIONS = 3
# Cores, memory and time must match `BUILD_` in backend/core/src/modal_offload/budget.rs.
BUILD_CORES = 16
BUILD_GIB = 16
BUILD_SECONDS = 900

# Cores and containers must match `Speed` in backend/core/src/modal_offload/budget.rs.
SPEEDS = {"standard": (16, 4), "fast": (32, 8)}
# Modal stops a batch here even when WhyLowDps is gone.
MAX_BATCH_SECONDS = 900
# Modal bills idle containers. Its default of 60 seconds was a large part of the benchmark cost.
IDLE_SECONDS = 5

# SimC settings such as `iterations=1000`. Anything else could write files or read others.
OPTION = re.compile(r"[a-z_.]+=[A-Za-z0-9_.,]*")
FILE_OPTIONS = {"input", "output", "html", "json", "json2", "json3", "xml", "log", "path"}
# The app looks for these notes to explain skipped items and options.
NOTES = ("unable to download item id=", "Unknown option '")


def check_options(options):
    for option in options:
        if not OPTION.fullmatch(option) or option.split("=")[0] in FILE_OPTIONS:
            raise ValueError(f"Option is not allowed: {option}")


def slim(report):
    """Keep what ranking needs. A full report is over 600 KB."""
    sim = report["sim"]
    return {
        "git_revision": report.get("git_revision"),
        "sim": {
            "players": [
                {
                    "name": player.get("name"),
                    "collected_data": {"dps": player.get("collected_data", {}).get("dps")},
                }
                for player in sim.get("players", [])[:1]
            ],
            "statistics": {"raid_dps": sim.get("statistics", {}).get("raid_dps")},
            "profilesets": sim.get("profilesets"),
        },
    }


def run_batch(batch, simc):
    """Run SimC once. SimC errors are part of the result, so Modal does not run them again."""
    started = time.monotonic()

    def result(**fields):
        return {"elapsed_seconds": time.monotonic() - started, **fields}

    check_options(batch["options"])
    timeout = min(max(int(batch["timeout_seconds"]), 1), MAX_BATCH_SECONDS)
    command = [simc] if isinstance(simc, str) else list(simc)
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        (root / "input.simc").write_text(batch["input"], encoding="utf-8")
        try:
            process = subprocess.run(
                [*command, "input.simc", "json2=output.json", *batch["options"]],
                cwd=root,
                capture_output=True,
                text=True,
                errors="replace",
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            return result(error=f"SimC did not finish within {timeout} seconds")
        lines = (process.stdout + "\n" + process.stderr).splitlines()
        notes = [line for line in lines if any(note in line for note in NOTES)][:200]
        if process.returncode != 0:
            message = (process.stderr.strip() or process.stdout.strip())[-4000:]
            return result(
                error=message or f"SimC stopped with code {process.returncode}",
                exit_code=process.returncode,
                notes=notes,
            )
        try:
            report = json.loads((root / "output.json").read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            return result(error=f"SimC wrote no readable report: {error}", notes=notes)
    return result(report=report if batch.get("full_report") else slim(report), notes=notes)


def has_revision(simc, full):
    """Whether this SimC was built from the commit. It names only the start of it."""
    # SimC names its commit only when it gets a character, and then stops because this one has no
    # gear.
    character = ["warrior=build", "level=80", "spec=arms", "iterations=1", "threads=1"]
    command = [simc] if isinstance(simc, str) else list(simc)
    process = subprocess.run(
        [*command, *character], capture_output=True, text=True, errors="replace", timeout=60
    )
    built = re.search(r"git build \S+ ([0-9a-f]{7,40})", process.stdout)
    return bool(built) and full.startswith(built[1])


def fetch_simc(revision, release, folder, releases=SIMC_RELEASES):
    """The Linux SimC of a WhyLowDps release and its whole commit, or None for another commit."""
    with urlopen(f"{releases}/{release}/manifest.json", timeout=30) as answer:
        manifest = json.load(answer)
    # Older releases do not name it, and their Linux SimC can differ from the one for Windows.
    full = str(manifest.get("simc_commit"))
    if not FULL_REVISION.fullmatch(full) or not full.startswith(revision):
        return None
    assets = {asset["platform"]: asset for asset in manifest["assets"]}
    archive = Path(folder) / "simc.zip"
    with urlopen(f"{releases}/{release}/simc-linux-x64.zip", timeout=30) as answer:
        with archive.open("wb") as file:
            shutil.copyfileobj(answer, file)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != assets["linux-x64"]["sha256"]:
        raise RuntimeError("The downloaded SimC is not the published file")
    with zipfile.ZipFile(archive) as files:
        binary = Path(files.extract("simc", folder))
    binary.chmod(0o755)
    return binary, full


app = modal.App("whylowdps-sim")
calls = modal.Dict.from_name("whylowdps-sim-calls", create_if_missing=True)
versions = modal.Volume.from_name("whylowdps-simc", create_if_missing=True)

ubuntu = modal.Image.from_registry("ubuntu:24.04", add_python="3.12")
simc_image = ubuntu.apt_install("ca-certificates", "libcurl4t64")
build_image = ubuntu.apt_install(
    "build-essential", "cmake", "git", "ca-certificates", "libcurl4-openssl-dev"
)
web_image = modal.Image.debian_slim(python_version="3.12").pip_install(
    "fastapi[standard]>=0.115,<1"
)


def worker_settings(speed):
    cores, containers = SPEEDS[speed]
    return dict(
        image=simc_image,
        volumes={str(SIMC_FOLDER): versions},
        cpu=(cores, cores),
        memory=1024,
        max_containers=containers,
        timeout=MAX_BATCH_SECONDS + 60,
        scaledown_window=IDLE_SECONDS,
        retries=0,
    )


def simc_for(revision):
    """SimC on the disk of this worker, which is faster to start than from the volume."""
    local = Path(f"/tmp/simc-{revision}")
    if not local.exists():
        source = SIMC_FOLDER / revision
        if not source.exists():
            # Built after this worker started.
            versions.reload()
        unfinished = local.with_suffix(".part")
        shutil.copyfile(source, unfinished)
        unfinished.chmod(0o755)
        unfinished.rename(local)
    return str(local)


@app.function(**worker_settings("standard"))
def standard(batch):
    return run_batch(batch, simc_for(batch["revision"]))


@app.function(**worker_settings("fast"))
def fast(batch):
    return run_batch(batch, simc_for(batch["revision"]))


def keep(binary, full):
    """Put a SimC in the volume and remove the oldest ones."""
    # Modal may save the volume at any moment, so the real name comes last.
    unfinished = SIMC_FOLDER / f"{full}.part"
    shutil.copyfile(binary, unfinished)
    unfinished.rename(SIMC_FOLDER / full)
    others = [file for file in SIMC_FOLDER.iterdir() if file.name != full]
    others.sort(key=lambda file: file.stat().st_mtime, reverse=True)
    for old in others[KEEP_REVISIONS - 1 :]:
        old.unlink()
    versions.commit()


# One core for a few seconds costs about $0.0002, so the app does not count it.
@app.function(
    image=simc_image,
    volumes={str(SIMC_FOLDER): versions},
    cpu=(1, 1),
    memory=512,
    max_containers=1,
    timeout=180,
    scaledown_window=2,
    retries=0,
)
def download(revision, release):
    """Get one SimC revision from a WhyLowDps release and put it in the volume."""
    with tempfile.TemporaryDirectory() as folder:
        found = fetch_simc(revision, release, folder)
        if found is None:
            return {"revision": None}
        binary, full = found
        if not has_revision(str(binary), full):
            raise RuntimeError("The downloaded SimC is from another commit than its release says")
        keep(binary, full)
    return {"revision": full, "seconds": 0}


@app.function(
    image=build_image,
    volumes={str(SIMC_FOLDER): versions},
    cpu=(BUILD_CORES, BUILD_CORES),
    memory=BUILD_GIB * 1024,
    max_containers=1,
    timeout=BUILD_SECONDS,
    scaledown_window=2,
    retries=0,
)
def build(revision):
    """Build one SimC revision, which may be short, and put it in the volume."""
    started = time.monotonic()

    def run(*command):
        process = subprocess.run(command, capture_output=True, text=True, errors="replace")
        if process.returncode != 0:
            raise RuntimeError(f"{command[0]}: {(process.stderr or process.stdout).strip()[-500:]}")
        return process.stdout.strip()

    # Only the list of commits, to find the whole name of a short one.
    history = "/tmp/history.git"
    run("git", "clone", "--bare", "--filter=tree:0", "--single-branch", SIMC_SOURCE, history)
    branch = run("git", "-C", history, "symbolic-ref", "--short", "HEAD")
    full = run("git", "-C", history, "rev-parse", "--verify", f"{revision}^{{commit}}")

    source = "/tmp/source"
    run("git", "init", source)
    run("git", "-C", source, "fetch", "--depth", "1", SIMC_SOURCE, full)
    # SimC reports the name of the branch.
    run("git", "-C", source, "checkout", "-B", branch, "FETCH_HEAD")
    options = ["-DCMAKE_BUILD_TYPE=Release", "-DBUILD_GUI=OFF", "-DBUILD_TESTING=OFF"]
    run("cmake", "-S", source, "-B", f"{source}/build", *options)
    run("cmake", "--build", f"{source}/build", "--target", "simc", "-j", str(BUILD_CORES))
    binary = f"{source}/build/simc"
    run("strip", binary)
    run(binary, "display_build=2")

    keep(binary, full)
    return {"revision": full, "seconds": time.monotonic() - started}


WORKERS = {"standard": standard, "fast": fast}


def start(batch, workers=WORKERS, known=calls):
    """Start a batch once. Sending it again after a lost reply returns the same call."""
    check_options(batch["options"])
    if not FULL_REVISION.fullmatch(batch["revision"]):
        raise ValueError("The batch names no SimC revision")
    worker = workers[batch["speed"]]
    key = str(batch["key"])
    call_id = known.get(key)
    if call_id is None:
        call_id = worker.spawn(batch).object_id
        known.put(key, call_id)
    return {"call_id": call_id}


def status(call_id, find=modal.FunctionCall.from_id):
    try:
        return {"status": "done", "output": find(call_id).get(timeout=0)}
    except (modal.exception.OutputExpiredError, modal.exception.NotFoundError):
        return {"status": "lost"}
    except modal.exception.FunctionTimeoutError as error:
        return {"status": "failed", "error": str(error) or "The batch took too long"}
    except (modal.exception.TimeoutError, TimeoutError):
        return {"status": "pending"}
    except modal.exception.ConnectionError:
        raise
    except Exception as error:
        return {"status": "failed", "error": f"{type(error).__name__}: {error}"[:2000]}


def cancel(call_id):
    try:
        modal.FunctionCall.from_id(call_id).cancel(terminate_containers=True)
    except modal.exception.NotFoundError:
        pass


def installed(volume=versions):
    """The SimC revisions that are ready, newest first."""
    files = [file for file in volume.listdir("/") if FULL_REVISION.fullmatch(file.path.strip("/"))]
    files.sort(key=lambda file: file.mtime, reverse=True)
    return [file.path.strip("/") for file in files]


def prepare(
    revision,
    release=None,
    download=download,
    build=build,
    installed=installed,
    status=status,
    known=calls,
):
    """Download a revision, or build it without a release, unless it is there. Either one starts
    again on the next day at most after it failed."""
    if not SHORT_REVISION.fullmatch(revision):
        raise ValueError("Not a SimC revision")
    if release is not None and not RELEASE.fullmatch(release):
        raise ValueError("Not a SimC release")
    key = f"simc/{revision}/{release or 'build'}/{datetime.now(timezone.utc):%Y-%m-%d}"
    call_id = known.get(key)
    ready = next((name for name in installed() if name.startswith(revision)), None)
    if call_id is None:
        if ready:
            return {"status": "ready", "revision": ready}
        started = download.spawn(revision, release) if release else build.spawn(revision)
        call_id = started.object_id
        known.put(key, call_id)
    call = status(call_id)
    if ready:
        seconds = call["output"].get("seconds") if call["status"] == "done" else None
        return {"status": "ready", "revision": ready, "seconds": seconds}
    if call["status"] == "pending":
        return {"status": "working"}
    if call["status"] == "done" and call["output"]["revision"] is None:
        return {"status": "no_download"}
    return {"status": "failed", "error": call.get("error", "SimC is gone from the volume")}


def routes(start=start, status=status, cancel=cancel, installed=installed, prepare=prepare):
    from fastapi import Body, FastAPI, HTTPException

    web = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    # Plain functions, so FastAPI runs the blocking Modal calls in threads.
    @web.get("/version")
    def version():
        return {"protocol": PROTOCOL, "simc_revisions": installed()}

    @web.post("/simc/{revision}")
    def post_simc(revision: str, release: Optional[str] = None):
        return refusing(lambda: prepare(revision, release))

    def refusing(action):
        try:
            return action()
        except (KeyError, TypeError, ValueError) as error:
            raise HTTPException(422, str(error)) from error
        except modal.exception.Error as error:
            # Such as a spending limit. The app reads the reason.
            raise HTTPException(503, f"{type(error).__name__}: {error}"[:300]) from error

    @web.post("/batches")
    def post_batch(batch: dict = Body(...)):
        return refusing(lambda: start(batch))

    @web.get("/batches/{call_id}")
    def get_batch(call_id: str):
        return status(call_id)

    @web.delete("/batches/{call_id}")
    def delete_batch(call_id: str):
        cancel(call_id)
        return {"status": "cancelled"}

    return web


@app.function(image=web_image, cpu=0.125, memory=256, max_containers=1, scaledown_window=30)
@modal.concurrent(max_inputs=50)
@modal.asgi_app(requires_proxy_auth=True)
def api():
    return routes()
