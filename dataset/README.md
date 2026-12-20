# Chennai rainfall & weather

Daily weather for Chennai from 2010, and hourly weather from 2023, both up to Nov 2025.

## Source and licence

**Real.** [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) (ERA5 / ERA5-Land reanalysis by ECMWF / Copernicus). Licence: CC BY 4.0, credit "Weather data by Open-Meteo.com". Values are modelled reanalysis for a ~10-25 km grid cell centred on Chennai (13.08 N, 80.27 E), not readings from one rain gauge, so local downpours can differ.

## Files

### `chennai_daily.csv` (5,813 rows, 612 KB)

One row per day.

| Column | Meaning | Values in this file | Missing |
|---|---|---|---|
| `date` | Day (IST) | 2010-01-01 to 2025-11-30 |  |
| `weather_code` | WMO weather code (0 clear, 1-3 cloud, 51-55 drizzle, 61-65 rain, 80-82 showers, 95-99 thunderstorm) | 0 to 65 |  |
| `temperature_2m_max` | Max air temperature, deg C | 23.1 to 42 |  |
| `temperature_2m_min` | Min air temperature, deg C | 15.1 to 31.5 |  |
| `temperature_2m_mean` | Mean air temperature, deg C | 21.3 to 35.6 |  |
| `apparent_temperature_max` | Max 'feels like' temperature, deg C | 22 to 47.2 |  |
| `precipitation_sum` | Total precipitation, mm | 0 to 255.8 |  |
| `rain_sum` | Rain only, mm | 0 to 255.8 |  |
| `precipitation_hours` | Hours with precipitation | 0 to 24 |  |
| `relative_humidity_2m_mean` | Mean relative humidity, % | 36 to 94 |  |
| `cloud_cover_mean` | Mean cloud cover, % | 0 to 100 |  |
| `wind_speed_10m_max` | Max wind speed at 10 m, km/h | 7.3 to 65.2 |  |
| `wind_gusts_10m_max` | Max wind gust, km/h | 14.8 to 114.8 |  |
| `wind_direction_10m_dominant` | Dominant wind direction, degrees (0 = from north, 90 = from east) | 0 to 360 |  |
| `sunrise` | Sunrise, local time | 5,813 distinct, e.g. 2010-01-01T06:31 |  |
| `sunset` | Sunset, local time | 5,813 distinct, e.g. 2010-01-01T17:53 |  |
| `sunshine_hours` | Hours of sunshine | 0 to 12.68 |  |

### `chennai_hourly.csv` (25,560 rows, 1.7 MB)

One row per hour (IST).

| Column | Meaning | Values in this file | Missing |
|---|---|---|---|
| `datetime` | Hour (IST) | 2023-01-01T00:00 to 2025-11-30T23:00 |  |
| `temperature_2m` | Air temperature, deg C | 18.2 to 41 |  |
| `relative_humidity_2m` | Relative humidity, % | 22 to 100 |  |
| `apparent_temperature` | 'Feels like' temperature, deg C | 20 to 47.2 |  |
| `precipitation` | Precipitation in the hour, mm | 0 to 29.5 |  |
| `rain` | Rain in the hour, mm | 0 to 29.5 |  |
| `weather_code` | WMO weather code (see daily file) | 0 to 65 |  |
| `cloud_cover` | Total cloud cover, % | 0 to 100 |  |
| `cloud_cover_low` | Low cloud cover, % | 0 to 100 |  |
| `wind_speed_10m` | Wind speed at 10 m, km/h | 0 to 50.1 |  |
| `wind_direction_10m` | Wind direction, degrees | 1 to 360 |  |
| `wind_gusts_10m` | Wind gust, km/h | 1.4 to 95.8 |  |
| `shortwave_radiation` | Sunlight energy reaching the ground, W/m2 | 0 to 1013 |  |
| `is_day` | 1 = daylight, 0 = night | 0 to 1 |  |

## Notes

- Like real data, it may have gaps, duplicate rows and outliers. Check before you trust a number.
- All times are Indian Standard Time (IST).
- Files are UTF-8 CSV with a header row. Open them in Python/pandas, R, Excel or Google Sheets (large files may be too big for Sheets).
