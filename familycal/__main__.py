"""Run the Family Calendar server:  python -m familycal [--port 8080] [--demo]"""

import argparse
import atexit
import logging
import signal
import sys


def main():
    p = argparse.ArgumentParser(description="Family Calendar server")
    p.add_argument("--host", default="0.0.0.0", help="address to listen on (default: all)")
    p.add_argument("--port", type=int, default=8080)
    p.add_argument("--demo", action="store_true",
                   help="show sample events and weather when nothing is configured")
    p.add_argument("--config", help="path to config.json (default: ./data/config.json)")
    p.add_argument("--dev", action="store_true", help="use Flask's debug server")
    args = p.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    from .app import create_app
    app = create_app(config_path=args.config, demo=args.demo)
    # Never leave the screen dark when the server stops or restarts.
    atexit.register(app.extensions["familycal"]["night"].restore)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    if args.dev:
        app.run(host=args.host, port=args.port, debug=True, use_reloader=False)
    else:
        from waitress import serve
        logging.info("Family Calendar on http://%s:%d  (settings: /settings)", args.host, args.port)
        serve(app, host=args.host, port=args.port, threads=4)


if __name__ == "__main__":
    main()
