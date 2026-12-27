"""Entry point: `python -m server` from the app folder."""

from __future__ import annotations

import argparse
import logging
import os
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

import uvicorn

from .app import ServerOptions, create_app

APP_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 8500


def require_free_port(host: str, port: int) -> None:
    """Stops with advice, before the sensor link starts, when the port is taken."""
    with socket.socket(socket.AF_INET6 if ":" in host else socket.AF_INET) as probe:
        if os.name == "posix":
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)  # as the server itself does
        try:
            probe.bind((host, port))
        except OSError as exc:
            sys.exit(
                f"Cannot listen on {host}:{port}: {exc.strerror or exc}\n"
                "If Swing Analyzer is already running, use that one. "
                f"Otherwise pick another port, for example: python -m server --port {port + 1}"
            )


def open_when_ready(host: str, port: int) -> None:
    """Opens the dashboard in the browser once the server answers."""
    address = "127.0.0.1" if host in ("0.0.0.0", "::") else host

    def wait() -> None:
        for _ in range(60):
            try:
                socket.create_connection((address, port), timeout=1).close()
            except OSError:
                time.sleep(0.5)
            else:
                webbrowser.open(f"http://{f'[{address}]' if ':' in address else address}:{port}")
                return

    threading.Thread(target=wait, daemon=True).start()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m server", description="Swing Analyzer laptop server")
    parser.add_argument("--host", default="127.0.0.1", help="address to listen on (default: this computer only)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="port to listen on (default: %(default)s)")
    parser.add_argument(
        "--data-dir", type=Path, help="where swings and settings are kept (default: data, or data-demo with --simulate)"
    )
    parser.add_argument("--open", action="store_true", help="open the dashboard in the browser")
    parser.add_argument("--simulate", action="store_true", help="use a simulated sensor instead of Bluetooth")
    parser.add_argument(
        "--sim-interval", type=float, default=None, metavar="SECONDS", help="simulated swing every N seconds"
    )
    parser.add_argument("--sim-seed", type=int, default=None, help="make simulated swings repeatable")
    args = parser.parse_args()

    require_free_port(args.host, args.port)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    options = ServerOptions(
        data_dir=args.data_dir or APP_DIR / ("data-demo" if args.simulate else "data"),
        web_dir=APP_DIR / "web" / "dist",
        simulate=args.simulate,
        sim_interval_s=args.sim_interval,
        sim_seed=args.sim_seed,
    )
    if args.open:
        open_when_ready(args.host, args.port)
    uvicorn.run(create_app(options), host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
