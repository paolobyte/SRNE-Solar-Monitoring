"""Read-only Prometheus exporter for one SRNE inverter via SOLARMAN V5."""
from ipaddress import IPv4Address
import os
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from pysolarmanv5 import PySolarmanV5

BLOCKS = ((0x100, 21), (0x213, 17), (0x22A, 25), (0xF02C, 18), (0xF04D, 7))
PERIOD = 30


def signed(n):
    return n if n < 32768 else n - 65536


def decode(r):
    # This unit uses channel C. BMS current and inverter current have opposite signs.
    if not (0 <= r[0x100] <= 100 and 0 < r[0x101] < 1000):
        raise ValueError("invalid battery sample")
    v = r[0x101] / 10
    a = signed(r[0x102]) / 10  # discharge positive
    def energy(reg):
        # Low register first, in tenths of a kWh.
        return (r[reg] + (r[reg + 1] << 16)) / 10
    metrics = {
        "battery_soc_percent": r[0x100],
        "battery_volts": v,
        "battery_amperes": a,
        "battery_watts": round(v * a, 2),
        "bms_volts": r[0x112] / 10,
        "bms_amperes": signed(r[0x113]) / 10,
        "bms_temperature_celsius": signed(r[0x114]) / 10,
        "pv_watts": r[0x10A],
        "pv1_volts": r[0x107] / 10,
        "pv1_amperes": r[0x108] / 10,
        "pv1_watts": r[0x109],
        "pv2_volts": r[0x10F] / 10,
        "pv2_amperes": r[0x110] / 10,
        "pv2_watts": r[0x111],
        "grid_volts": r[0x22B] / 10,
        "grid_hertz": r[0x215] / 100,
        "grid_watts": -signed(r[0x23C]),  # normalize to import positive
        "output_volts": r[0x22D] / 10,
        "output_hertz": r[0x218] / 100,
        "home_watts": r[0x242],
        "backup_watts": r[0x233],
        "dc_temperature_celsius": signed(r[0x220]) / 10,
        "ac_temperature_celsius": signed(r[0x221]) / 10,
        "transformer_temperature_celsius": signed(r[0x222]) / 10,
        "pv_today_kwh": r[0xF02F] / 10,
        "load_today_kwh": r[0xF030] / 10,
        "grid_to_load_today_kwh": r[0xF03D] / 10,
        "grid_export_today_kwh": r[0xF02C] / 10,
        "charge_today_kwh": r[0xF04D] / 10,
        "discharge_today_kwh": r[0xF04E] / 10,
        "pv_lifetime_kwh": energy(0xF038),
        "load_lifetime_kwh": energy(0xF03A),
        "charge_lifetime_kwh": energy(0xF050),
        "discharge_lifetime_kwh": energy(0xF052),
    }
    return metrics


def read(logger):
    regs = {}
    for start, size in BLOCKS:
        if regs:
            time.sleep(0.3)
        values = logger.read_holding_registers(start, size)
        if len(values) != size:
            raise ValueError("short register block")
        regs.update(enumerate(values, start))
    return decode(regs)


snapshot = (0, 0, {})


def settings(env):
    """Check configuration before starting the polling thread."""
    try:
        address = IPv4Address(env["LOGGER_IP"].strip())
        serial = int(env["LOGGER_SN"])
        if not 0 < serial < 2**32:
            raise ValueError
    except (KeyError, ValueError):
        raise ValueError("Set LOGGER_IP to an IPv4 address and LOGGER_SN to a positive 32-bit integer") from None
    return str(address), serial


def poll(address, serial):
    global snapshot
    logger = None
    while True:
        start = time.monotonic()
        for attempt in range(3):
            try:
                if logger is None:
                    logger = PySolarmanV5(address, serial,
                                          mb_slave_id=1, port=8899, socket_timeout=6, auto_reconnect=False)
                data = read(logger)
                snapshot = (time.monotonic(), time.time(), data)
                break
            except Exception as error:
                print("Read attempt", attempt + 1, type(error).__name__)
                if logger is not None:
                    try:
                        logger.disconnect()
                    except Exception as close_error:
                        print("Disconnect:", type(close_error).__name__)
                    logger = None
                if attempt < 2:
                    time.sleep(1 + attempt)
        else:
            snapshot = (0, snapshot[1], {})
        time.sleep(max(5, PERIOD - (time.monotonic() - start)))


def render(sample):
    at, stamp, data = sample
    ok = bool(data) and time.monotonic() - at < 55
    values = {"read_success": int(ok), "last_success_timestamp_seconds": stamp}
    if ok:
        values.update(data)
    return "".join(f"srne_{key} {val}\n" for key, val in values.items()).encode()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/metrics":
            return self.send_error(404)
        body = render(snapshot)
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    try:
        config = settings(os.environ)
    except ValueError as error:
        raise SystemExit(str(error)) from None
    Thread(target=poll, args=config, daemon=True).start()
    HTTPServer(("0.0.0.0", 9786), Handler).serve_forever()
