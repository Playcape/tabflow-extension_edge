import test from 'node:test';
import assert from 'node:assert/strict';

const sky = await import('../src/newtab/scene/sky.js');
const weather = await import('../src/newtab/scene/weather.js');
const { LANDSCAPE } = await import('../src/newtab/scenes/landscape.js');

const BERLIN = { lat: 52.52, lon: 13.41 };
const SYDNEY = { lat: -33.87, lon: 151.21 };
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} not within ${tolerance} of ${expected}`);

test('sun position and day length follow real astronomy', () => {
  // Berlin, summer solstice, solar noon ≈ 11:08 UTC, sun ≈ 61° due south.
  const noon = sky.solarPosition(new Date('2026-06-21T11:08:00Z'), BERLIN.lat, BERLIN.lon);
  near(noon.elevation, 60.9, .6, 'solstice noon elevation');
  near(noon.azimuth, 180, 2, 'solstice noon azimuth');
  // Midwinter noon is low.
  near(sky.solarPosition(new Date('2026-12-21T11:08:00Z'), BERLIN.lat, BERLIN.lon).elevation, 14.1, .6, 'midwinter noon');
  // Night is below the horizon.
  assert.ok(sky.solarPosition(new Date('2026-06-21T23:00:00Z'), BERLIN.lat, BERLIN.lon).elevation < 0);
});

test('sunrise and sunset match published times and handle polar days', () => {
  const day = sky.sunTimes(new Date('2026-06-21T12:00:00Z'), BERLIN.lat, BERLIN.lon);
  // Published: 04:43 and 21:33 CEST → 02:43 and 19:33 UTC.
  near(day.sunrise.getTime(), Date.parse('2026-06-21T02:43:00Z'), 4 * 60_000, 'sunrise');
  near(day.sunset.getTime(), Date.parse('2026-06-21T19:33:00Z'), 4 * 60_000, 'sunset');
  const polarNight = sky.sunTimes(new Date('2026-12-21T12:00:00Z'), 78.2, 15.6); // Svalbard
  assert.equal(polarNight.sunrise, null);
  assert.equal(polarNight.sunset, null);
});

test('moon phase tracks the lunar cycle', () => {
  const full = sky.moonPhase(new Date('2026-11-24T14:53:00Z'));
  near(full.phase, .5, .02, 'full moon phase');
  assert.ok(full.illumination > .99);
  const fresh = sky.moonPhase(new Date('2026-11-09T07:02:00Z'));
  assert.ok(fresh.illumination < .02, 'new moon is dark');
});

test('seasons flip between hemispheres and foliage follows the year', () => {
  const nov = new Date(2026, 10, 26, 12);
  assert.equal(sky.seasonOf(nov, BERLIN.lat), 'autumn');
  assert.equal(sky.seasonOf(nov, SYDNEY.lat), 'spring');
  assert.equal(sky.seasonOf(new Date(2026, 0, 15), BERLIN.lat), 'winter');
  assert.equal(sky.seasonOf(new Date(2026, 6, 15), BERLIN.lat), 'summer');
  const january = sky.foliageAt(new Date(2026, 0, 15), BERLIN.lat);
  const july = sky.foliageAt(new Date(2026, 6, 15), BERLIN.lat);
  const october = sky.foliageAt(new Date(2026, 9, 18), BERLIN.lat);
  const april = sky.foliageAt(new Date(2026, 3, 18), BERLIN.lat);
  assert.ok(january.canopy < .05 && january.snow > .8, 'bare, snowy January');
  assert.ok(july.canopy > .95 && july.snow === 0, 'full summer canopy');
  assert.ok(october.falling > .7, 'October leaves fall');
  assert.ok(april.blossom > .8, 'April blossom');
  // Tropics stay green and snow-free all year.
  const tropical = sky.foliageAt(new Date(2026, 0, 15), 1.35);
  assert.ok(tropical.canopy > .95 && tropical.snow === 0);
  // A previewed season overrides the date.
  assert.ok(sky.foliageAt(new Date(2026, 6, 15), BERLIN.lat, 'winter').snow > .8);
});

test('scene state reacts to time of day, weather and season', () => {
  const day = sky.sceneState(new Date('2026-06-21T11:00:00Z'), BERLIN, null);
  const night = sky.sceneState(new Date('2026-12-21T22:00:00Z'), BERLIN, null);
  assert.ok(day.light > .9 && day.stars === 0, 'bright day, no stars');
  assert.ok(night.light < .2 && night.stars > .9, 'dark night, stars out');
  assert.ok(day.sun.alpha > .9 && night.sun.alpha === 0);
  assert.equal(day.season, 'summer');
  assert.equal(night.season, 'winter');
  // Berlin's midsummer night never gets fully dark (sun ≈ -14°), but fireflies are out.
  const june = sky.sceneState(new Date('2026-06-21T23:30:00Z'), BERLIN, null);
  assert.ok(june.stars > .5 && june.particles.fireflies > 0);
  assert.equal(night.particles.fireflies, 0, 'no fireflies in winter');

  const rain = sky.sceneState(new Date('2026-06-21T11:00:00Z'), BERLIN, { kind: 'rain', intensity: .75 });
  assert.equal(rain.particles.rain, .75);
  assert.ok(rain.light < day.light, 'rain dims the day');
  assert.ok(rain.sun.alpha < .2, 'clouds hide the sun');
  const snow = sky.sceneState(new Date('2026-06-21T11:00:00Z'), BERLIN, { kind: 'snow', intensity: 1 });
  assert.ok(snow.foliage.snow >= .99 && snow.particles.snow === 1);
  const storm = sky.sceneState(new Date('2026-06-21T11:00:00Z'), BERLIN, { kind: 'storm' });
  assert.equal(storm.particles.lightning, true);
  assert.equal(sky.sceneState(new Date('2026-06-21T11:00:00Z'), BERLIN, { kind: 'volcano' }).kind, 'clear');
  const previewWinter = sky.sceneState(new Date('2026-06-21T11:00:00Z'), BERLIN, null, { season: 'winter' });
  assert.equal(previewWinter.season, 'winter');
  for (const value of Object.values(day.colors)) assert.match(value, /^#[0-9a-f]{6}$/);
});

test('the sun climbs left to right in the north and right to left in the south', () => {
  const morningNorth = sky.skyPosition(10, 120, false);
  const eveningNorth = sky.skyPosition(10, 240, false);
  assert.ok(morningNorth.x < eveningNorth.x);
  const morningSouth = sky.skyPosition(10, 60, true);
  const eveningSouth = sky.skyPosition(10, 300, true);
  assert.ok(morningSouth.x > eveningSouth.x);
  assert.ok(sky.skyPosition(60, 180).y < sky.skyPosition(5, 180).y, 'higher sun sits higher on screen');
});

test('time-zone estimate places solar noon near clock noon', () => {
  const place = sky.estimateLocation(new Date(2026, 5, 1), 'Australia/Sydney');
  assert.ok(place.lat < 0 && place.estimated);
  assert.ok(sky.estimateLocation(new Date(2026, 5, 1), 'Europe/Berlin').lat > 0);
});

test('WMO codes map onto scene weather', () => {
  assert.deepEqual(weather.describeWeather(0).kind, 'clear');
  assert.equal(weather.describeWeather(3).kind, 'cloudy');
  assert.equal(weather.describeWeather(45).kind, 'fog');
  assert.equal(weather.describeWeather(53).kind, 'drizzle');
  assert.equal(weather.describeWeather(65).intensity, 1);
  assert.equal(weather.describeWeather(75).kind, 'snow');
  assert.equal(weather.describeWeather(82).kind, 'rain');
  assert.equal(weather.describeWeather(95).kind, 'storm');
  assert.equal(weather.describeWeather(2, 80).cloud, .8, 'measured cloud cover wins');
  assert.equal(weather.describeWeather(1234).kind, 'clear');
});

test('temperature units and formatting', () => {
  assert.equal(weather.preferredUnit('auto', 'en-US'), 'f');
  assert.equal(weather.preferredUnit('auto', 'de-DE'), 'c');
  assert.equal(weather.preferredUnit('auto', 'en'), 'c');
  assert.equal(weather.preferredUnit('c', 'en-US'), 'c');
  assert.equal(weather.formatTemp(-1.4, 'c'), '-1°');
  assert.equal(weather.formatTemp(-1.4, 'f'), '29°');
  assert.equal(weather.formatTemp(NaN), '–');
});

const forecast = {
  current: { temperature_2m: 4.2, apparent_temperature: 1.1, weather_code: 61, cloud_cover: 90, wind_speed_10m: 12 },
  daily: { time: ['2026-11-26', '2026-11-27'], weather_code: [61, 0], temperature_2m_max: [6, 8], temperature_2m_min: [1, 2], precipitation_probability_max: [80, 5] },
};
const memoryStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('forecast requests send only rounded coordinates and are cached per place', async () => {
  const storage = memoryStorage();
  const urls = [];
  const fetchImpl = async (url, init) => { urls.push({ url, init }); return { ok: true, json: async () => forecast }; };
  const data = await weather.fetchWeather({ lat: 52.524371, lon: 13.410533 }, { fetchImpl, storage, now: 1000 });
  assert.equal(urls.length, 1);
  const url = new URL(urls[0].url);
  assert.equal(url.origin + url.pathname, weather.FORECAST_URL);
  assert.equal(url.searchParams.get('latitude'), '52.52');
  assert.equal(url.searchParams.get('longitude'), '13.41');
  assert.equal(urls[0].init.credentials, 'omit');
  assert.equal(data.temp, 4.2);
  assert.equal(data.days.length, 2);
  assert.deepEqual(weather.readCache({ lat: 52.52, lon: 13.41 }, storage), data);
  assert.equal(weather.readCache({ lat: 48.85, lon: 2.35 }, storage), null, 'another place misses the cache');
  assert.equal(weather.usableWeather(data, 1000 + weather.EXPIRE_MS + 1), null, 'stale data expires');
  weather.clearWeatherCache(storage);
  assert.equal(weather.readCache({ lat: 52.52, lon: 13.41 }, storage), null);
});

test('bad weather responses are rejected without touching the cache', async () => {
  const storage = memoryStorage();
  await assert.rejects(weather.fetchWeather({ lat: 1, lon: 2 }, { storage, fetchImpl: async () => ({ ok: false, status: 500 }) }));
  await assert.rejects(weather.fetchWeather({ lat: 1, lon: 2 }, { storage, fetchImpl: async () => ({ ok: true, json: async () => ({ error: true }) }) }));
  assert.equal(weather.readCache({ lat: 1, lon: 2 }, storage), null);
});

test('city search returns clean, rounded results', async () => {
  const fetchImpl = async () => ({ ok: true, json: async () => ({ results: [
    { name: 'Berlin', latitude: 52.52437, longitude: 13.41053, country: 'Germany', admin1: 'Land Berlin' },
    { name: 'Broken', latitude: 'x', longitude: 1 },
  ] }) });
  assert.deepEqual(await weather.searchPlaces('Berlin', { fetchImpl, language: 'de-DE' }),
    [{ name: 'Berlin', detail: 'Land Berlin, Germany', lat: 52.52, lon: 13.41 }]);
  let called = false;
  assert.deepEqual(await weather.searchPlaces(' a ', { fetchImpl: async () => { called = true; } }), []);
  assert.equal(called, false, 'too-short queries never hit the network');
});

test('generated landscape geometry is complete', () => {
  assert.equal(LANDSCAPE.ridges.length, 4);
  assert.equal(LANDSCAPE.reflections.length, 2);
  assert.equal(LANDSCAPE.pines.length, 36);
  assert.ok(LANDSCAPE.pines.every((p) => p.d.startsWith('M') && p.snow.startsWith('M')));
  assert.ok(LANDSCAPE.broadleaves.length >= 8);
  assert.equal(LANDSCAPE.banks.length, 2);
  assert.ok(LANDSCAPE.broadleaves.every((t) => t.canopy.length === 5));
});

test('stained glass reads a brand colour from a site icon', async () => {
  const { dominantTone, rgbToOklch } = await import('../src/newtab/ui/iconTone.js');
  const icon = (pixels) => { const d = new Uint8ClampedArray(pixels.length * 4); pixels.forEach(([r, g, b, a = 255], i) => d.set([r, g, b, a], i * 4)); return d; };
  const fill = (n, px) => Array.from({ length: n }, () => px);
  const spotify = dominantTone(icon([...fill(300, [29, 185, 84]), ...fill(200, [0, 0, 0])]));
  near(spotify.h, rgbToOklch(29, 185, 84).h, 12, 'green brand hue');
  assert.ok(spotify.c >= .07 && spotify.c <= .16);
  const youtube = dominantTone(icon([...fill(400, [255, 0, 0]), ...fill(100, [255, 255, 255])]));
  near(youtube.h, rgbToOklch(255, 0, 0).h, 12, 'red brand hue');
  assert.deepEqual(dominantTone(icon([...fill(300, [20, 20, 20]), ...fill(200, [250, 250, 250])])), { h: 0, c: 0 }, 'black/white icon is mono');
  assert.equal(dominantTone(icon(fill(50, [255, 0, 0, 0]))), null, 'fully transparent icon');
  // Google's G: four strong, distinct hues → the pane takes the dominant colour (red here),
  // and all hues are kept for a shiny card.
  const google = dominantTone(icon([...fill(160, [234, 67, 53]), ...fill(110, [66, 133, 244]), ...fill(80, [251, 188, 5]), ...fill(90, [52, 168, 83]), ...fill(100, [255, 255, 255])]));
  assert.ok(google.c > 0, 'multi-colour logo still gets a colour');
  near(google.h, rgbToOklch(234, 67, 53).h, 15, 'dominant colour of the logo');
  assert.ok(google.multi.length >= 3 && google.multi.length <= 4, `multi hues: ${google.multi}`);
  // Two-colour logos keep their dominant colour.
  assert.ok(dominantTone(icon([...fill(300, [255, 85, 0]), ...fill(150, [255, 255, 255])])).c > 0);
  // A logo on a baked-in white square: the frame goes, white inside the logo stays.
  const { knockOutWhite } = await import('../src/newtab/ui/iconTone.js');
  const w = 8, px = new Uint8ClampedArray(w * w * 4);
  for (let i = 0; i < w * w; i++) {
    const x = i % w, y = (i / w) | 0;
    const logo = x >= 2 && x <= 5 && y >= 2 && y <= 5, hole = x >= 3 && x <= 4 && y >= 3 && y <= 4;
    px.set(logo && !hole ? [88, 101, 242, 255] : [255, 255, 255, 255], i * 4);
  }
  assert.equal(knockOutWhite(px, w, w), true);
  assert.equal(px[3], 0, 'corner made transparent');
  assert.equal(px[(3 * w + 3) * 4 + 3], 255, 'white inside the logo kept');
  assert.equal(px[(2 * w + 2) * 4 + 3], 255, 'logo kept');
  const solid = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let i = 0; i < w * w; i++) solid.set([200, 30, 30, 255], i * 4);
  assert.equal(knockOutWhite(solid, w, w), false, 'no white background, nothing removed');
  // A small coloured accent on a mostly grey icon still counts as mono.
  assert.equal(dominantTone(icon([...fill(480, [120, 120, 120]), ...fill(20, [0, 120, 255])])).c, 0);
});

test('stained glass keeps colours from the previous cache format', async () => {
  const { upgradeTone } = await import('../src/newtab/ui/iconTone.js');
  // v2 single-colour entries carry over unchanged.
  assert.deepEqual(upgradeTone({ h: 252, c: 0.12 }), { h: 252, c: 0.12 });
  assert.deepEqual(upgradeTone({ h: 0, c: 0 }), { h: 0, c: 0 });
  // v2 multi-colour logos (grey) take their dominant hue, keeping all hues for the shine.
  assert.deepEqual(upgradeTone({ h: 0, c: 0, multi: [25, 140, 220, 85] }), { h: 25, c: 0.12, multi: [25, 140, 220, 85] });
  // v3 entries pass through.
  assert.deepEqual(upgradeTone({ h: 30, c: 0.14, multi: [30, 140, 220] }), { h: 30, c: 0.14, multi: [30, 140, 220] });
  for (const junk of [null, {}, { h: 'x', c: 1 }, 5]) assert.equal(upgradeTone(junk), null);
});
