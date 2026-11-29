// Approximate local sunset and sunrise for the evening theme (Addendum F),
// from the date and the device's time zone only: no geolocation, no network,
// no permission. The zone gives a representative city (table below); unknown
// zones fall back to the UTC offset × 15° for longitude and ±40° latitude, the
// hemisphere taken from the zone name. Sun times use the NOAA approximation.
// Polar day or night, or an implausible result, falls back to 19:00–06:00.

export const FALLBACK = Object.freeze({ set: 19 * 60, rise: 6 * 60 });
// Sane bounds for the evening window (minutes after local midnight).
const SET_MIN = 15 * 60, SET_MAX = 22 * 60 + 30, RISE_MIN = 3 * 60 + 30, RISE_MAX = 9 * 60 + 30;

// IANA zone -> representative city "lat,lon" (degrees, north and east positive).
const ZONES_SRC =
  "Europe/London 51.5,-0.1|Europe/Dublin 53.3,-6.3|Europe/Lisbon 38.7,-9.1|Europe/Madrid 40.4,-3.7|Europe/Paris 48.9,2.4|" +
  "Europe/Brussels 50.8,4.4|Europe/Amsterdam 52.4,4.9|Europe/Berlin 52.5,13.4|Europe/Rome 41.9,12.5|Europe/Zurich 47.4,8.5|" +
  "Europe/Vienna 48.2,16.4|Europe/Prague 50.1,14.4|Europe/Warsaw 52.2,21|Europe/Budapest 47.5,19|Europe/Stockholm 59.3,18.1|" +
  "Europe/Oslo 59.9,10.8|Europe/Copenhagen 55.7,12.6|Europe/Helsinki 60.2,24.9|Europe/Tallinn 59.4,24.8|Europe/Riga 56.9,24.1|" +
  "Europe/Vilnius 54.7,25.3|Europe/Athens 38,23.7|Europe/Bucharest 44.4,26.1|Europe/Sofia 42.7,23.3|Europe/Belgrade 44.8,20.5|" +
  "Europe/Zagreb 45.8,16|Europe/Kiev 50.5,30.5|Europe/Kyiv 50.5,30.5|Europe/Minsk 53.9,27.6|Europe/Moscow 55.8,37.6|" +
  "Europe/Istanbul 41,29|Europe/Chisinau 47,28.9|Europe/Samara 53.2,50.1|Europe/Volgograd 48.7,44.5|Atlantic/Reykjavik 64.1,-21.9|" +
  "Atlantic/Azores 37.7,-25.7|Atlantic/Canary 28.1,-15.4|Asia/Tbilisi 41.7,44.8|Asia/Yerevan 40.2,44.5|Asia/Baku 40.4,49.9|" +
  "Asia/Jerusalem 31.8,35.2|Asia/Tel_Aviv 32.1,34.8|Asia/Beirut 33.9,35.5|Asia/Amman 32,35.9|Asia/Damascus 33.5,36.3|" +
  "Asia/Baghdad 33.3,44.4|Asia/Riyadh 24.7,46.7|Asia/Kuwait 29.4,48|Asia/Qatar 25.3,51.5|Asia/Dubai 25.2,55.3|Asia/Muscat 23.6,58.4|" +
  "Asia/Tehran 35.7,51.4|Asia/Kabul 34.5,69.2|Asia/Karachi 24.9,67|Asia/Tashkent 41.3,69.3|Asia/Almaty 43.2,76.9|" +
  "Asia/Kolkata 22.6,88.4|Asia/Calcutta 22.6,88.4|Asia/Kathmandu 27.7,85.3|Asia/Dhaka 23.8,90.4|Asia/Colombo 6.9,79.9|" +
  "Asia/Yangon 16.8,96.2|Asia/Bangkok 13.8,100.5|Asia/Ho_Chi_Minh 10.8,106.7|Asia/Saigon 10.8,106.7|Asia/Phnom_Penh 11.6,104.9|" +
  "Asia/Jakarta -6.2,106.8|Asia/Kuala_Lumpur 3.1,101.7|Asia/Singapore 1.3,103.8|Asia/Manila 14.6,121|Asia/Hong_Kong 22.3,114.2|" +
  "Asia/Shanghai 31.2,121.5|Asia/Taipei 25,121.6|Asia/Seoul 37.6,127|Asia/Tokyo 35.7,139.7|Asia/Ulaanbaatar 47.9,106.9|" +
  "Asia/Novosibirsk 55,82.9|Asia/Yekaterinburg 56.8,60.6|Asia/Omsk 55,73.4|Asia/Krasnoyarsk 56,92.9|Asia/Irkutsk 52.3,104.3|" +
  "Asia/Vladivostok 43.1,131.9|Asia/Makassar -5.1,119.4|Asia/Jayapura -2.5,140.7|Asia/Nicosia 35.2,33.4|Asia/Bahrain 26.2,50.6|" +
  "Africa/Cairo 30,31.2|Africa/Addis_Ababa 9,38.7|Africa/Asmara 15.3,38.9|Africa/Khartoum 15.6,32.5|Africa/Nairobi -1.3,36.8|" +
  "Africa/Kampala 0.3,32.6|Africa/Dar_es_Salaam -6.8,39.3|Africa/Kigali -1.9,30.1|Africa/Djibouti 11.6,43.1|Africa/Mogadishu 2,45.3|" +
  "Africa/Lagos 6.5,3.4|Africa/Accra 5.6,-0.2|Africa/Abidjan 5.3,-4|Africa/Dakar 14.7,-17.5|Africa/Casablanca 33.6,-7.6|" +
  "Africa/Algiers 36.8,3.1|Africa/Tunis 36.8,10.2|Africa/Tripoli 32.9,13.2|Africa/Kinshasa -4.3,15.3|Africa/Luanda -8.8,13.2|" +
  "Africa/Johannesburg -26.2,28|Africa/Maputo -26,32.6|Africa/Harare -17.8,31|Africa/Lusaka -15.4,28.3|Africa/Douala 4.1,9.7|" +
  "America/New_York 40.7,-74|America/Toronto 43.7,-79.4|America/Montreal 45.5,-73.6|America/Detroit 42.3,-83|" +
  "America/Chicago 41.9,-87.6|America/Winnipeg 49.9,-97.1|America/Denver 39.7,-105|America/Edmonton 53.5,-113.5|" +
  "America/Phoenix 33.4,-112.1|America/Los_Angeles 34.1,-118.2|America/Vancouver 49.3,-123.1|America/Anchorage 61.2,-149.9|" +
  "America/Halifax 44.6,-63.6|America/St_Johns 47.6,-52.7|America/Mexico_City 19.4,-99.1|America/Guatemala 14.6,-90.5|" +
  "America/Havana 23.1,-82.4|America/Panama 9,-79.5|America/Bogota 4.7,-74.1|America/Caracas 10.5,-66.9|America/Lima -12,-77|" +
  "America/Guayaquil -2.2,-79.9|America/La_Paz -16.5,-68.1|America/Santiago -33.4,-70.7|America/Sao_Paulo -23.6,-46.6|" +
  "America/Argentina/Buenos_Aires -34.6,-58.4|America/Buenos_Aires -34.6,-58.4|America/Montevideo -34.9,-56.2|" +
  "America/Asuncion -25.3,-57.6|America/Puerto_Rico 18.5,-66.1|America/Santo_Domingo 18.5,-69.9|America/Jamaica 18,-76.8|" +
  "America/Adak 51.9,-176.6|Pacific/Honolulu 21.3,-157.9|Pacific/Auckland -36.8,174.8|Pacific/Fiji -18.1,178.4|" +
  "Pacific/Guam 13.5,144.8|Pacific/Port_Moresby -9.4,147.2|Pacific/Kiritimati 1.9,-157.4|Pacific/Tongatapu -21.1,-175.2|" +
  "Australia/Sydney -33.9,151.2|Australia/Melbourne -37.8,145|Australia/Brisbane -27.5,153|Australia/Adelaide -34.9,138.6|" +
  "Australia/Perth -32,115.9|Australia/Hobart -42.9,147.3|Australia/Darwin -12.5,130.8|Indian/Mauritius -20.2,57.5|" +
  "Indian/Maldives 4.2,73.5|Arctic/Longyearbyen 78.2,15.6|America/Nuuk 64.2,-51.7|UTC 51.5,0|Etc/UTC 51.5,0";

let ZONES = null;
function zones() {
  if (!ZONES) {
    ZONES = new Map();
    for (const row of ZONES_SRC.split("|")) {
      const [name, ll] = row.split(" ");
      const [lat, lon] = ll.split(",").map(Number);
      ZONES.set(name, { lat, lon });
    }
  }
  return ZONES;
}
export function zoneCount() { return zones().size; }

const SOUTH = /^(?:Australia|Antarctica)\/|^Pacific\/(?:Auckland|Chatham|Fiji|Tongatapu|Apia|Noumea|Efate|Port_Moresby)|^America\/(?:Argentina|Sao_Paulo|Santiago|Montevideo|Asuncion|Lima|La_Paz|Bahia|Recife|Belem|Fortaleza|Cuiaba|Campo_Grande)|^Africa\/(?:Johannesburg|Maputo|Harare|Lusaka|Windhoek|Gaborone|Maseru|Mbabane|Luanda|Kinshasa|Lubumbashi|Blantyre|Dar_es_Salaam|Nairobi)|^Indian\/(?:Mauritius|Reunion|Antananarivo)/;

/** {lat, lon} for an IANA zone, or from the UTC offset (minutes east of UTC). */
export function locate(zone, offsetMinutes = 0) {
  const hit = zone && zones().get(zone);
  if (hit) return { ...hit, approx: false };
  const lon = Math.max(-180, Math.min(180, (offsetMinutes / 60) * 15));
  return { lat: SOUTH.test(zone || "") ? -40 : 40, lon, approx: true };
}

const RAD = Math.PI / 180;

function dayOfYear(y, m, d) {
  return Math.round((Date.UTC(y, m, d) - Date.UTC(y, 0, 0)) / 86400000);
}

/**
 * NOAA approximation: {rise, set} in minutes after local midnight, for a
 * calendar date (y, m 0-based, d) at lat/lon, with the zone's UTC offset in
 * minutes east. null on polar day or night.
 */
export function sunTimes(y, m, d, lat, lon, offsetMinutes) {
  const g = (2 * Math.PI / 365) * (dayOfYear(y, m, d) - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
  if (!(cosH >= -1 && cosH <= 1)) return null;
  const h = Math.acos(cosH) / RAD;
  const wrap = (x) => ((Math.round(x) % 1440) + 1440) % 1440;
  return { rise: wrap(720 - 4 * (lon + h) - eq + offsetMinutes), set: wrap(720 - 4 * (lon - h) - eq + offsetMinutes) };
}

/**
 * The evening window for a date: {set, rise} in minutes (evening from `set`
 * until `rise` the next morning), clamped to sane bounds; polar day or night
 * and unlocatable cases fall back to 19:00–06:00. `fallback` tells which.
 */
export function eveningWindow(y, m, d, zone, offsetMinutes) {
  const { lat, lon } = locate(zone, offsetMinutes);
  const t = sunTimes(y, m, d, lat, lon, offsetMinutes);
  if (!t || t.set <= t.rise) return { ...FALLBACK, fallback: true };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return { set: clamp(t.set, SET_MIN, SET_MAX), rise: clamp(t.rise, RISE_MIN, RISE_MAX), fallback: false };
}

/** The device's zone and its UTC offset (minutes east) on a date. */
export function deviceZone(date = new Date()) {
  let zone = null;
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { zone = null; }
  const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  return { zone, offset: -noon.getTimezoneOffset() };
}
