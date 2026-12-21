import time
import unittest
from unittest.mock import Mock, call, patch
from pathlib import Path
import re

import exporter


class InverterTests(unittest.TestCase):
    def setUp(self):
        self.regs = {k: 0 for r,n in exporter.BLOCKS for k in range(r,r+n)}
        self.regs.update({0x100: 34, 0x101: 530, 0x102: 65536-66, 0x109: 1804, 0x111: 3230,
                          0x10A: 5034, 0x23C: 65536-347, 0x242: 4773, 0xF02F:55, 0xF038:11636})

    def test_settings(self):
        env = {"LOGGER_IP": "127.0.0.1", "LOGGER_SN": "123"}
        self.assertEqual(exporter.settings(env), ("127.0.0.1", 123))
        for invalid in [{}, dict(env, LOGGER_SN="0"), dict(env, LOGGER_SN=str(2**32)),
                        dict(env, LOGGER_IP="example.invalid"), dict(env, LOGGER_SN="private")]:
            with self.assertRaises(ValueError) as error:
                exporter.settings(invalid)
            self.assertNotIn("private", str(error.exception))

    @patch("exporter.time.sleep")
    def test_only_reads_expected_blocks(self, sleep):
        logger = Mock()
        logger.read_holding_registers.side_effect = lambda start, n: [
            self.regs[i] for i in range(start, start + n)
        ]
        self.assertEqual(exporter.read(logger), exporter.decode(self.regs))
        self.assertEqual(logger.mock_calls, [
            call.read_holding_registers(start, size) for start, size in exporter.BLOCKS
        ])

    def test_documented_metrics(self):
        readings = exporter.decode(self.regs)
        body = exporter.render((time.monotonic(), time.time(), readings)).decode()
        exported = [line.split()[0] for line in body.splitlines()]
        readme = Path(__file__).with_name("README.md").read_text()
        documented = re.findall(r"^\| `(srne_\w+)`", readme, re.MULTILINE)
        self.assertEqual(len(set(exported)), 36)
        self.assertCountEqual(documented, exported)

    def test_daytime(self):
        d = exporter.decode(self.regs)
        self.assertEqual(len(d), 34)
        self.assertEqual(d["pv_watts"], d["pv1_watts"]+d["pv2_watts"])
        self.assertEqual(d["battery_watts"], -349.8)
        self.assertEqual(d["grid_watts"], 347)
        self.assertEqual(d["home_watts"], 4773)
        self.assertEqual(d["pv_today_kwh"], 5.5)
        self.assertEqual(d["pv_lifetime_kwh"], 1163.6)

    def test_reverse_and_carry(self):
        self.regs.update({0x102:200, 0x23C:444, 0xF039:1})
        d = exporter.decode(self.regs)
        self.assertEqual(d["battery_watts"], 1060)
        self.assertEqual(d["grid_watts"], -444)
        self.assertEqual(d["pv_lifetime_kwh"], 7717.2)

    def test_invalid_samples(self):
        self.regs[0x100] = 101
        with self.assertRaises(ValueError):
            exporter.decode(self.regs)
        logger = Mock()
        logger.read_holding_registers.return_value = [123]
        with self.assertRaises(ValueError):
            exporter.read(logger)

    def test_old_data_is_omitted(self):
        d = exporter.decode(self.regs)
        good = exporter.render((time.monotonic(),time.time(),d))
        self.assertIn(b"srne_pv_watts 5034", good)
        for values in [d,{}]:
            bad = exporter.render((time.monotonic()-60,time.time()-60,values))
            self.assertIn(b"srne_read_success 0", bad)
            self.assertNotIn(b"srne_pv_watts", bad)


if __name__ == "__main__":
    unittest.main()
