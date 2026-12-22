# Home Assistant solar dashboard

Rotate the house, follow power from the roof to the inverter, and see when the battery reaches 99%. Compare power and battery level over time, then check **Today** and **Month to date**. The previews use a generic house and simulated readings.

[Phone preview](mobile.png) · [Full-size desktop preview](preview.png)

![Solar power flow, daily battery history and energy summaries with sample data](preview.png)

## Connect the exporter

The included [REST sensors](https://www.home-assistant.io/integrations/rest/) share one request every 30 seconds. The card uses your signed-in Home Assistant session. It works without Grafana, Prometheus or a browser API key.

1. [Start the exporter](../README.md#run-with-docker). Home Assistant must be able to reach its private `/metrics` endpoint. The default loopback binding only works from the same host network namespace. For containers on a shared private Docker network, use the exporter container name as shown below. Keep the unauthenticated endpoint off the public internet.
2. Add the exporter URL to Home Assistant's `secrets.yaml`. Replace the example host if needed.

   ```yaml
   srne_metrics_url: "http://srne-exporter:9786/metrics"
   ```

3. Copy [srne.yaml](srne.yaml) beside `configuration.yaml`. Merge this [package](https://www.home-assistant.io/docs/configuration/packages/) into your existing configuration. If you already use `packages: !include_dir_named packages`, put the file in `packages/` instead and skip this snippet.

   ```yaml
   homeassistant:
     packages:
       srne: !include srne.yaml
   ```

4. Copy the whole [www/srne-energy](www/srne-energy/) folder into your Home Assistant configuration directory under `www/`. Only put static assets there. Keep `secrets.yaml` and the sensor package outside `www/`.
5. Check the configuration and restart Home Assistant. Under **Developer tools → States**, verify that `sensor.srne_logger_status` reads 1 and `sensor.srne_solar_power` matches your inverter. Keep History and Recorder enabled for the SRNE sensors so charts and monthly statistics can build up.

## Add the dashboard

1. Under **Settings → Dashboards → ⋮ → Resources**, [register](https://developers.home-assistant.io/docs/frontend/custom-ui/registering-resources/) `/local/srne-energy/card.js?v=1` as a **JavaScript module**. Enable Advanced Mode in your profile if Resources is hidden.
2. Create a new empty dashboard. Open its raw configuration editor, paste [dashboard.yaml](dashboard.yaml) and save. Refresh the browser. Devices without WebGL 2 show a static house with live readings.

If your entity IDs differ, override them on the card. Keys match the default sensor names after `sensor.srne_`. Keep power in watts, charging negative, grid import positive, battery level in percent, sample time in Unix seconds and the logger status at 1 for a valid reading. Energy counters use kWh.

```yaml
type: custom:srne-energy-card
entities:
  solar_power: sensor.my_pv_watts
  battery_level: sensor.my_battery_percent
```

## Reading the numbers

- **Solar to home** subtracts grid supply and battery discharge from usage. **Solar to battery** uses remaining solar after loads and exports, capped at total charging. Both are estimates. Conversion losses and grid charging can affect them.
- **Unused solar** is optional. Set `input_number.srne_sunny_peak` to your observed clear-day peak in watts. Zero disables the estimate. The model assumes daylight from 06:00 to 18:00 with a noon peak. It counts potential shortfalls only when solar is producing, the battery is at least 99% full and both battery and grid power are within 50 W of idle. Clouds and shading can inflate this estimate.
- **Month to date** uses recorded hourly statistics and today's readings. Missing days can reduce totals. Match the Home Assistant time zone to the inverter clock.
- **Android** users can select `sensor.srne_battery_status` in an Entity State widget to see battery percentage and charging status on the home screen.

The house is defined in [model.js](www/srne-energy/model.js). [Three.js and OrbitControls](www/srne-energy/lib/LICENSE.txt) are bundled locally under the MIT license.
