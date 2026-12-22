# SRNE Solar Monitoring

A read-only Prometheus exporter for a single SRNE inverter connected through a SOLARMAN V5 Wi-Fi logger. It reads local Modbus holding registers and exposes **36 metrics** at `/metrics`. No SOLARMAN cloud account is needed for polling.

This is an independent project. The register layout assumes two PV inputs, home load on channel C and Modbus unit 1. Verify the readings against your inverter display before relying on them. Other models and firmware may map registers differently.

## Set up with an AI assistant

Copy this prompt into an AI coding assistant with access to your clone.

> Read this README and help me run the SRNE exporter, Prometheus and Grafana. Check my existing services first. Guide me through entering the logger IP and serial locally in `.env`. Keep them out of chat, logs and Git. Reuse my monitoring stack if available. Keep all endpoints private. Verify `srne_read_success` is 1, check the 36 metrics, then import `grafana/dashboards/srne-solar.json` and confirm the charts show my inverter data. If I use Home Assistant, follow `home-assistant/README.md` to add its dashboard.

## Grafana dashboard

Import [srne-solar.json](grafana/dashboards/srne-solar.json) in Grafana and select your Prometheus data source, job and inverter. Use the inverter’s time zone in your browser. Daily summaries use the browser’s UTC offset at the end of the selected range.

![SRNE dashboard with synthetic power, battery and energy data](grafana/dashboards/preview.png)

*Sample data only.* The dashed line estimates unused solar from the highest output at the same time over the preceding seven days. It needs prior readings and can overstate losses on cloudy days.

## Home Assistant

The [Home Assistant dashboard](home-assistant/README.md) connects directly to the exporter and shows 3D power flow, battery history, and daily and monthly summaries. See the [desktop](home-assistant/preview.png) and [phone](home-assistant/mobile.png) previews with sample data.

<img src="home-assistant/preview.png" width="660" alt="Home Assistant solar dashboard with simulated power flow and battery history">

## Run with Docker

The machine running Docker needs access to the logger on TCP port 8899. Copy the example and set `LOGGER_IP` to the logger's LAN IPv4 address and `LOGGER_SN` to its decimal serial number. Keep these values private.

```sh
cp .env.example .env
# Edit .env before continuing
docker build -t srne-exporter .
docker run -d --name srne-exporter --env-file .env \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  -p 127.0.0.1:9786:9786 srne-exporter
curl -fsS http://127.0.0.1:9786/metrics
```

The serial number identifies the logger. Restrict network access to the logger and exporter. The exporter provides no authentication or TLS. The Docker example publishes its port only on the host's loopback interface.

## Scrape with Prometheus

For Prometheus running directly on the Docker host, add the following job under `scrape_configs` in your existing configuration.

```yaml
- job_name: srne
  scrape_interval: 30s
  scrape_timeout: 5s
  static_configs:
    - targets: ["127.0.0.1:9786"]
```

If Prometheus runs in a container, connect both containers to the same user-defined Docker network and use `srne-exporter:9786` as the target. You can omit the port mapping in that setup.

The exporter polls approximately every 30 seconds, with up to two retries. Scrapes read the cached sample. Before the first valid sample, after a failed cycle or when the sample is at least 55 seconds old, only the two health metrics appear. Check `srne_read_success` as well as Prometheus target health.

## Metrics

The names below are defined by this exporter. Addresses are hexadecimal. Daily energy resets follow the inverter clock. Energy registers use 0.1 kWh increments, with the low word first for lifetime values. Battery power is calculated from voltage and signed current. Grid power uses the opposite sign of the raw register.

### Solar inputs

| Metric | Register | Meaning |
|---|---|---|
| `srne_pv_watts` | 010A | Total solar power (W) |
| `srne_pv1_volts` | 0107 | Input 1 voltage (V) |
| `srne_pv1_amperes` | 0108 | Input 1 current (A) |
| `srne_pv1_watts` | 0109 | Input 1 power (W) |
| `srne_pv2_volts` | 010F | Input 2 voltage (V) |
| `srne_pv2_amperes` | 0110 | Input 2 current (A) |
| `srne_pv2_watts` | 0111 | Input 2 power (W) |

### Battery and battery management system

| Metric | Register | Meaning |
|---|---|---|
| `srne_battery_soc_percent` | 0100 | State of charge (%) |
| `srne_battery_volts` | 0101 | Battery voltage (V) |
| `srne_battery_amperes` | 0102 | Positive during discharge (A) |
| `srne_battery_watts` | 0101 × 0102 | Voltage × current after scaling, negative during charging (W) |
| `srne_bms_volts` | 0112 | BMS voltage (V) |
| `srne_bms_amperes` | 0113 | Signed BMS current (A), opposite polarity on the tested unit |
| `srne_bms_temperature_celsius` | 0114 | BMS temperature (°C) |

### Grid, loads and inverter

| Metric | Register | Meaning |
|---|---|---|
| `srne_grid_volts` | 022B | Grid voltage (V) |
| `srne_grid_hertz` | 0215 | Grid frequency (Hz) |
| `srne_grid_watts` | 023C | Import positive, export negative (W) |
| `srne_output_volts` | 022D | AC output voltage (V) |
| `srne_output_hertz` | 0218 | AC output frequency (Hz) |
| `srne_home_watts` | 0242 | Home load on channel C (W) |
| `srne_backup_watts` | 0233 | Backup output power (W) |
| `srne_dc_temperature_celsius` | 0220 | DC temperature (°C) |
| `srne_ac_temperature_celsius` | 0221 | AC temperature (°C) |
| `srne_transformer_temperature_celsius` | 0222 | Transformer temperature (°C) |

### Energy

| Metric | Register | Meaning |
|---|---|---|
| `srne_pv_today_kwh` | F02F | Solar generated today (kWh) |
| `srne_load_today_kwh` | F030 | Load consumption today (kWh) |
| `srne_grid_to_load_today_kwh` | F03D | Grid energy supplied to loads today (kWh) |
| `srne_grid_export_today_kwh` | F02C | Exported to grid today (kWh) |
| `srne_charge_today_kwh` | F04D | Battery charge today from all sources (kWh) |
| `srne_discharge_today_kwh` | F04E | Battery discharge today (kWh) |
| `srne_pv_lifetime_kwh` | F038–F039 | Lifetime solar generation (kWh) |
| `srne_load_lifetime_kwh` | F03A–F03B | Lifetime load consumption (kWh) |
| `srne_charge_lifetime_kwh` | F050–F051 | Lifetime battery charge (kWh) |
| `srne_discharge_lifetime_kwh` | F052–F053 | Lifetime battery discharge (kWh) |

Solar supplied directly to loads, solar-only charging and potential unused solar require additional assumptions. This exporter leaves those estimates to downstream dashboards.

### Exporter health

| Metric | Source | Meaning |
|---|---|---|
| `srne_read_success` | Exporter | 1 for a fresh, valid sample, otherwise 0 |
| `srne_last_success_timestamp_seconds` | Exporter | Unix time of the last successful read, or 0 before the first |

## Tests

After building the image, run the synthetic register tests without network access.

```sh
docker run --rm --network none -v "$PWD:/tests:ro" -w /tests \
  srne-exporter python -B -m unittest -v
```

## References

- [SRNE Modbus register reference, V2.08, community mirror](https://github.com/phinix-org/SRNE-inverters-by-modbus-rs485/tree/main/docs)
- [PySolarmanV5](https://pysolarmanv5.readthedocs.io/)
